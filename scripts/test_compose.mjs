// local check: new pipeline (base + customer layers + ffmpeg) vs one full render, same frames side by side
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { renderOrder, timeline } from "./compose.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FF = "C:/Program Files/Shutter Encoder/app/Library/ffmpeg.exe";
const out = path.join(root, "out", "tc"); fs.mkdirSync(out, { recursive: true });
const job = {
  type: "shabbos", parsha: "וישלח", special_shabbos: "שבת מברכים", candle_lighting: "4:15", end_time: "5:42",
  sponsor: { title: "הרה”ח ר’", name: "חיים ברוך\nומנדל\nבלומענבערג", suffix: "הי”ו" },
  dedication: { title: "לע”נ", name: "ר’ אברהם\nמרדכי בן ר’\nשמואל אליהו", suffix: "תנצב”ה" },
  logo: { url: "test/e_everything_logo.PNG", bg: "light" }, ads: ["test/e_everything_ad0.png", "test/e_everything_ad1.jpeg"],
  song: { url: path.resolve(root, "..", "Songs", fs.readdirSync(path.resolve(root, "..", "Songs"))[0]), start: 30 },
};
const { buildTimeline, baseKey } = await timeline();
const TL = buildTimeline(job), key = baseKey(TL);
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
let t = Date.now();
await renderOrder({ serveUrl, job, assets: null, base: path.join(root, "out", "bases", key + ".mp4"), out: path.join(out, "new.mp4"), ffmpeg: FF, tmp: out, concurrency: 2, threads: 4, log: console.log });
console.log("new pipeline", ((Date.now() - t) / 1000).toFixed(1), "s");
if (process.argv.includes("--new-only")) process.exit(0);
t = Date.now();
const ip = { job: { ...job, song: null } };
const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps: ip });
await renderMedia({ composition: comp, serveUrl, inputProps: ip, codec: "h264", outputLocation: path.join(out, "old.mp4"), concurrency: 2, muted: true });
console.log("full render", ((Date.now() - t) / 1000).toFixed(1), "s");
const fr = [20, 120, 300, 420, 560, 680, 800, TL.frames - 40];
execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-i", path.join(out, "new.mp4"), "-i", path.join(out, "old.mp4"), "-filter_complex",
  `[0]select='${fr.map((f) => `eq(n\\,${f})`).join("+")}',scale=216:-1,tile=8x1[a];[1]select='${fr.map((f) => `eq(n\\,${f})`).join("+")}',scale=216:-1,tile=8x1[b];[a][b]vstack`,
  "-frames:v", "1", "-fps_mode", "passthrough", path.join(out, "sheet.png")]);
execFileSync(FF, ["-nostdin", "-v", "error", "-y", "-i", path.join(out, "new.mp4"), "-i", path.join(out, "old.mp4"), "-lavfi", "psnr", "-f", "null", "-"], { stdio: "inherit" });
