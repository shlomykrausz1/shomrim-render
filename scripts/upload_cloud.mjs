// One-time / occasional: upload design files, fonts (private) and the song library to Supabase.
// usage: node scripts/upload_cloud.mjs [assets] [fonts] [songs]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const auto = path.resolve(root, "..");
const conf = JSON.parse(fs.readFileSync(path.join(auto, "config", "helper.json"), "utf8").replace(/^\uFEFF/, ""));
const API = conf.api.replace(/\/api$/, "/cloud");
const FP = "C:/Program Files/Shutter Encoder/app/Library/ffprobe.exe";
const what = new Set(process.argv.slice(2).length ? process.argv.slice(2) : ["assets", "fonts", "songs"]);

async function call(body) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-pc-key": conf.pc_key }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok || j.error) throw new Error(JSON.stringify(j)); return j;
}
const TYPES = { ".mp4": "video/mp4", ".webm": "video/webm", ".png": "image/png", ".json": "application/json", ".otf": "font/otf", ".mp3": "audio/mpeg" };
async function put(bucket, p, file) {
  const { upload_url } = await call({ action: "pc_upload_url", bucket, path: p });
  const r = await fetch(upload_url, { method: "PUT", headers: { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "max-age=31536000" }, body: fs.readFileSync(file) });
  if (!r.ok) throw new Error(`${p}: ${r.status} ${await r.text()}`);
}

if (what.has("assets")) {
  for (const f of ["bg_plate.mp4", "candle_stick.png", "candle_fire.png", "candle_flame.png", "shomrim_logo.png", "shomrim_logo_dark.png", "statusvids.webm"]) {
    await put("cloud-assets", f, path.join(root, "public", f)); console.log("asset", f);
  }
}
if (what.has("fonts")) {
  for (const f of fs.readdirSync(path.join(root, "public", "fonts"))) { await put("cloud-fonts", f, path.join(root, "public", "fonts", f)); console.log("font", f); }
}
if (what.has("songs")) {
  const dir = path.join(auto, "Songs");
  const songs = [];
  for (const name of fs.readdirSync(dir).filter((n) => /\.mp3$/i.test(n)).sort((a, b) => a.localeCompare(b))) {
    const file = path.join(dir, name);
    const p = crypto.createHash("sha1").update(name).digest("hex").slice(0, 20) + ".mp3";
    const duration = Number(execFileSync(FP, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim());
    let src = file;
    if (fs.statSync(file).size > 45 * 1024 * 1024) { // over the upload limit: re-encode this one small enough to fit
      src = path.join(root, "out", "big_song.mp3");
      execFileSync(FP.replace("ffprobe", "ffmpeg"), ["-nostdin", "-v", "error", "-y", "-threads", "8", "-i", file, "-vn", "-c:a", "libmp3lame", "-b:a", Math.min(192, Math.floor((44 * 8 * 1024) / duration)) + "k", src]);
    }
    await put("songs", p, src);
    songs.push({ name: name.replace(/\.mp3$/i, "").replace(/_/g, " "), path: p, duration });
    console.log("song", songs.length, name);
  }
  console.log(await call({ action: "set_cloud_songs", songs }));
}
