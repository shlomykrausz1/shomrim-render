// Shared by the cloud worker and local scripts: render customer layers and combine them with the pre-rendered base + music.
import { openBrowser, renderFrames, selectComposition } from "@remotion/renderer";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

// the timing rules live in src/timeline.ts; compile them once for plain Node
let TLmod = null;
export async function timeline() {
  if (TLmod) return TLmod;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outfile = path.join(root, "out", "timeline-node.mjs");
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  buildSync({ entryPoints: [path.join(root, "src", "timeline.ts")], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
  TLmod = await import(pathToFileURL(outfile).href + "?" + Date.now());
  return TLmod;
}

export async function renderOrder({ serveUrl, job, assets, base, out, ffmpeg = "ffmpeg", tmp, concurrency = null, threads = 0, onProgress, log = () => {} }) {
  const { buildTimeline, overlayRange, holdKey } = await timeline();
  const TL = buildTimeline(job);
  const [f0, f1] = overlayRange(TL);
  const T = TL.total;
  const t0 = Date.now();

  // 1. which frames to draw: a frame whose customer layer looks exactly like the one before it (logo/ad sitting still)
  //    is not drawn again; the earlier picture is reused (checked pixel-identical in out/hold_check.mjs)
  const rep = new Map(); // frame -> frame whose picture it uses
  let prevKey = null, prevDrawn = f0;
  for (let f = f0; f <= f1; f++) {
    const k = holdKey(TL, f);
    if (k !== null && k === prevKey) rep.set(f, prevDrawn); else { rep.set(f, f); prevDrawn = f; }
    prevKey = k;
  }
  const draw = [...new Set(rep.values())];
  const runs = []; // contiguous ranges of frames that are drawn
  for (const f of draw) { const r = runs[runs.length - 1]; if (r && r[1] === f - 1) r[1] = f; else runs.push([f, f]); }
  const lastUse = new Map(); for (let f = f0; f <= f1; f++) lastUse.set(rep.get(f), f);

  // 2. music, then start ffmpeg right away: it builds the video while the frames are still being drawn (frames come in on stdin)
  const args = ["-nostdin", "-v", "error", "-y", "-i", base, "-f", "image2pipe", "-c:v", "png", "-framerate", "25", "-itsoffset", (f0 / 25).toFixed(3), "-i", "-"];
  const song = job.song && job.song.url ? job.song : null;
  let songFile = null;
  if (song) {
    songFile = song.url;
    if (/^https?:/.test(song.url)) { // fetch it here: static ffmpeg builds cannot look up web addresses
      const r = await fetch(song.url); if (!r.ok) throw new Error("song download " + r.status);
      songFile = path.join(tmp, "song" + (path.extname(new URL(song.url).pathname) || ".mp3"));
      fs.writeFileSync(songFile, Buffer.from(await r.arrayBuffer()));
    }
    args.push("-ss", String(song.start || 0), "-i", songFile);
  }
  const vol = (song?.volume ?? 1).toFixed(3);
  // music always fades in from silence (2 s) and fades out to silence at the very end (2.5 s); same as the preview
  const FI = 2, FO = 2.5;
  const env = `volume=${vol},afade=t=in:st=0:d=${FI},afade=t=out:st=${(T - FO).toFixed(3)}:d=${FO}`;
  const fc = `[0:v][1:v]overlay=eof_action=pass:format=yuv420,format=yuv420p[v]` + (song ? `;[2:a]atrim=0:${T.toFixed(3)},asetpts=N/SR/TB,${env}[a]` : "");
  args.push("-filter_complex", fc, "-map", "[v]");
  if (song) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  args.push("-c:v", "libx264", "-preset", "superfast", "-threads", String(threads), "-b:v", "5M", "-maxrate", "7M", "-bufsize", "10M", "-r", "25", "-t", T.toFixed(3), "-movflags", "+faststart", out);
  const ff = spawn(ffmpeg, args, { stdio: ["pipe", "inherit", "inherit"] });
  const ffDone = new Promise((res, rej) => { ff.on("error", rej); ff.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c)))); });
  ff.stdin.on("error", () => {}); // a crash shows up in ffDone

  // 3. draw the frames; hand them to ffmpeg strictly in order, repeating reused pictures
  const got = new Map(); let next = f0, chain = Promise.resolve();
  const pump = async () => {
    while (next <= f1 && got.has(rep.get(next))) {
      const r = rep.get(next), buf = got.get(r);
      if (lastUse.get(r) === next) got.delete(r);
      next++;
      if (!ff.stdin.write(buf)) await new Promise((res) => ff.stdin.once("drain", res));
    }
  };
  const inputProps = { job, assets, layers: "overlay" };
  const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
  const browser = await openBrowser("chrome", { shouldDumpIo: false });
  let done = 0;
  try {
    for (const [a, b] of runs) {
      await renderFrames({
        composition: comp, serveUrl, inputProps, outputDir: null, frameRange: [a, b], concurrency, puppeteerInstance: browser,
        imageFormat: "png", timeoutInMilliseconds: 120000, // plain PNG frames with transparency
        onStart: () => {}, onFrameUpdate: () => {},
        onFrameBuffer: (buf, f) => { got.set(f, buf); done++; onProgress?.({ progress: done / draw.length }); chain = chain.then(pump); },
      });
    }
  } finally { await browser.close({ silent: true }).catch(() => {}); }
  await chain; await pump();
  if (next <= f1) throw new Error(`frames missing from ${next}`);
  ff.stdin.end();
  const tDraw = Date.now();
  await ffDone;
  log(`  drew ${draw.length} of ${f1 - f0 + 1} frames; video finished ${((Date.now() - tDraw) / 1000).toFixed(1)}s after the last frame (total ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  if (songFile && songFile !== song.url) fs.rmSync(songFile, { force: true });
}
