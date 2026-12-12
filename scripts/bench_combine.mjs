import { bundle } from "@remotion/bundler"; import { renderFrames, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."); const FF = "C:/Program Files/Shutter Encoder/app/Library/ffmpeg.exe";
const ov = path.join(root, "out", "ovb");
if (!fs.existsSync(ov)) {
  fs.mkdirSync(ov, { recursive: true });
  const job = { parsha: "וישלח", candle_lighting: "4:15", end_time: "5:42", sponsor: { title: "הרה”ח ר’", name: "צבי חיים\nשפירא", suffix: "הי”ו" }, dedication: { name: "ר’ אברהם\nמרדכי" }, ads: [] };
  const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
  const inputProps = { job, layers: "overlay" }; const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
  await renderFrames({ composition: comp, serveUrl, inputProps, outputDir: ov, frameRange: [14, 490], imageFormat: "png", onStart() {}, onFrameUpdate() {} });
}
const f = fs.readdirSync(ov).sort()[0]; const m = f.match(/^(.*?)(\d+)\.png$/); const pat = path.join(ov, `${m[1]}%0${m[2].length}d.png`);
const base = path.join(root, "out", "bases", "640-489-1.mp4");
const tests = {
  current: ["overlay=eof_action=pass:format=yuv420,format=yuv420p", "faster", []],
  veryfast: ["overlay=eof_action=pass:format=yuv420,format=yuv420p", "veryfast", []],
  "rgb-convert-first": ["[1:v]format=yuva420p[o];[0:v][o]overlay=eof_action=pass:format=yuv420", "veryfast", ["-filter_complex_threads", "4"]],
};
for (const [name, [flt, preset, extra]] of Object.entries(tests)) {
  const fc = flt.startsWith("[") ? flt + "[v]" : `[0:v][1:v]${flt}[v]`;
  const t = Date.now();
  execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-threads", "4", ...extra, "-i", base, "-framerate", "25", "-start_number", String(Number(m[2])), "-itsoffset", "0.56", "-i", pat,
    "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-preset", preset, "-threads", "4", "-b:v", "5M", "-maxrate", "7M", "-bufsize", "10M", path.join(root, "out", `cb_${name}.mp4`)]);
  console.log(name, ((Date.now() - t) / 1000).toFixed(1), "s");
}
const t = Date.now();
execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-threads", "4", "-framerate", "25", "-start_number", String(Number(m[2])), "-i", pat, "-f", "null", "-"]);
console.log("png decode only", ((Date.now() - t) / 1000).toFixed(1), "s");
