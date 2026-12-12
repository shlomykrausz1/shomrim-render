// Shared by the cloud worker and local scripts: render customer layers and combine them with the pre-rendered base + music.
import { renderFrames, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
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
  const { buildTimeline, overlayRange } = await timeline();
  const TL = buildTimeline(job);
  const [f0, f1] = overlayRange(TL);
  const ov = path.join(tmp, "ov"); fs.rmSync(ov, { recursive: true, force: true }); fs.mkdirSync(ov);
  const inputProps = { job, assets, layers: "overlay" };
  const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
  const n = f1 - f0 + 1;
  await renderFrames({
    composition: comp, serveUrl, inputProps, outputDir: ov, frameRange: [f0, f1], concurrency,
    imageFormat: "png", timeoutInMilliseconds: 120000, // plain PNG frames with transparency
    onStart: () => {}, onFrameUpdate: (done) => onProgress?.({ progress: done / n }),
  });
  const pngs = fs.readdirSync(ov).filter((f) => f.endsWith(".png")).sort();
  const m = pngs[0].match(/^(.*?)(\d+)\.png$/);
  const pattern = path.join(ov, `${m[1]}%0${m[2].length}d.png`);
  const t0 = Date.now();
  const T = TL.total;
  const args = ["-nostdin", "-v", "error", "-y", "-i", base, "-framerate", "25", "-start_number", String(Number(m[2])), "-itsoffset", (f0 / 25).toFixed(3), "-i", pattern];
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
  // music level like the AE comp: -14 dB rising to 0 dB by 1.64 s, then down to -48 dB at the very end
  const env = `volume='${vol}*if(lt(t,1.64),pow(10,(-14+14*t/1.64)/20),if(lt(t,${(T - 1.8).toFixed(3)}),1,pow(10,(-48*min(1,(t-${(T - 1.8).toFixed(3)})/1.76))/20)))':eval=frame`;
  const fc = `[0:v][1:v]overlay=eof_action=pass:format=yuv420,format=yuv420p[v]` + (song ? `;[2:a]atrim=0:${T.toFixed(3)},asetpts=N/SR/TB,${env}[a]` : "");
  args.push("-filter_complex", fc, "-map", "[v]");
  if (song) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  args.push("-c:v", "libx264", "-preset", "faster", "-threads", String(threads), "-b:v", "5M", "-maxrate", "7M", "-bufsize", "10M", "-r", "25", "-t", T.toFixed(3), "-movflags", "+faststart", out);
  execFileSync(ffmpeg, args, { stdio: ["ignore", "inherit", "inherit"] });
  log(`  combined ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  fs.rmSync(ov, { recursive: true, force: true });
  if (songFile && songFile !== song.url) fs.rmSync(songFile, { force: true });
}
