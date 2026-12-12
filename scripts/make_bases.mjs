// Pre-render the fixed parts ("bases") for every possible structure and upload them to cloud-assets/bases/<key>.mp4.
// usage: node scripts/make_bases.mjs [--no-upload]
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { timeline } from "./compose.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const auto = path.resolve(root, "..");
const { buildTimeline, baseKey, structureJobs } = await timeline();
const outDir = path.join(root, "out", "bases"); fs.mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
const done = new Set();
for (const { cards, ads, job } of structureJobs()) {
  const key = baseKey(buildTimeline(job));
  if (done.has(key)) { console.log(`${cards} cards ${ads} ads -> ${key} (same as before)`); continue; }
  done.add(key);
  const file = path.join(outDir, key + ".mp4");
  const inputProps = { job, layers: "base" };
  const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
  await renderMedia({ composition: comp, serveUrl, inputProps, codec: "h264", crf: 16, x264Preset: "slow", muted: true, outputLocation: file });
  console.log(`${cards} cards ${ads} ads -> ${key}  ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
}
if (!process.argv.includes("--no-upload")) {
  const conf = JSON.parse(fs.readFileSync(path.join(auto, "config", "helper.json"), "utf8").replace(/^﻿/, ""));
  const API = conf.api.replace(/\/api$/, "/cloud");
  for (const key of done) {
    const r = await (await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-pc-key": conf.pc_key }, body: JSON.stringify({ action: "pc_upload_url", bucket: "cloud-assets", path: `bases/${key}.mp4` }) })).json();
    const up = await fetch(r.upload_url, { method: "PUT", headers: { "content-type": "video/mp4" }, body: fs.readFileSync(path.join(outDir, key + ".mp4")) });
    console.log("uploaded", key, up.status);
  }
}
