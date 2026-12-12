// Side-by-side check: AE render (left) vs code render (right) at chosen times.
// usage: node scripts/compare.mjs <test-name> [t1,t2,...]
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pdf2png } from "./pdf2png.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const auto = path.resolve(root, "..");
const FF = "C:/Program Files/Shutter Encoder/app/Library/ffmpeg.exe";
const name = process.argv[2] || "b_name_only";
const outDir = path.join(root, "out", "compare", name);
fs.mkdirSync(outDir, { recursive: true });

// convert the old test job (local files) into a cloud job (files copied into public/test)
const src = JSON.parse(fs.readFileSync(path.join(auto, "tests", name + ".json"), "utf8"));
const pub = path.join(root, "public", "test");
fs.mkdirSync(pub, { recursive: true });
async function stage(rel, i) {
  const abs = path.resolve(auto, rel);
  let ext = path.extname(abs).toLowerCase();
  const dst = path.join(pub, `${name}_${i}`);
  if (ext === ".pdf") {
    await pdf2png(abs, dst + ".png");
    return "test/" + path.basename(dst) + ".png";
  }
  fs.copyFileSync(abs, dst + ext);
  return "test/" + path.basename(dst) + ext;
}
const job = { ...src };
delete job.logo_file; delete job.ad_files; delete job.song_file;
// light or dark logo background: average of the 4 corners (same rule as the AE build)
function cornerLuma(file) {
  const raw = execFileSync(FF, ["-nostdin", "-v", "error", "-i", file, "-vf", "format=rgba,scale=64:64:flags=area", "-f", "rawvideo", "-"]);
  let sum = 0, n = 0;
  for (const [x, y] of [[0, 0], [63, 0], [0, 63], [63, 63]]) {
    const o = (y * 64 + x) * 4, a = raw[o + 3] / 255;
    sum += a * (0.2126 * raw[o] + 0.7152 * raw[o + 1] + 0.0722 * raw[o + 2]) + (1 - a) * 255; n++;
  }
  return sum / n;
}
if (src.logo_file) { const u = await stage(src.logo_file, "logo"); job.logo = { url: u, bg: cornerLuma(path.join(root, "public", u)) < 128 ? "dark" : "light" }; console.log("logo bg", job.logo.bg); }
job.ads = [];
for (const [i, f] of (src.ad_files || []).entries()) job.ads.push(await stage(f, "ad" + i));
if (src.yomtov || src.type === "yomtov" || /יו"ט|יו''ט/.test(src.end_label || "")) job.type = "yomtov";

const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps: { job } });
const dur = comp.durationInFrames / comp.fps;
const times = (process.argv[3] || "").split(",").filter(Boolean).map(Number);
const T = times.length ? times : [0.3, 1.2, 2.2, 4.4, 5.5, 8, 10.3, 11.8, 13.2, dur - 6, dur - 4, dur - 1.6, dur - 0.3];
console.log("duration", dur.toFixed(2), "s");
const aeVid = path.join(auto, "output", "tests", name + ".mp4");
const pairs = [];
for (const t of T) {
  const f = Math.min(comp.durationInFrames - 1, Math.round(t * comp.fps));
  const code = path.join(outDir, `code_${f}.png`), ae = path.join(outDir, `ae_${f}.png`), sbs = path.join(outDir, `sbs_${String(f).padStart(4, "0")}.png`);
  await renderStill({ composition: comp, serveUrl, output: code, frame: f, inputProps: { job } });
  execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-i", aeVid, "-vf", `select=eq(n\\,${f})`, "-frames:v", "1", "-fps_mode", "passthrough", ae]);
  execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-i", ae, "-i", code, "-filter_complex",
    `[0]scale=540:-1[a];[1]scale=540:-1[b];[a][b]hstack`, sbs]);
  pairs.push(sbs);
  console.log("frame", f);
}
console.log("done", outDir);
