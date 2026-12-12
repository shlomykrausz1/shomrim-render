// Cloud render worker (runs on GitHub Actions): take waiting orders one by one, render, upload, report.
// env: SZ_API (…/functions/v1/cloud), SZ_RENDER_KEY
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = process.env.SZ_API, KEY = process.env.SZ_RENDER_KEY;
if (!API || !KEY) { console.error("SZ_API / SZ_RENDER_KEY missing"); process.exit(1); }

async function call(body) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-render-key": KEY }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "bad response " + r.status }));
  if (!r.ok || j.error) throw new Error(JSON.stringify(j));
  return j;
}

let serveUrl = null;
const started = Date.now();
for (let n = 0; n < 50 && Date.now() - started < 50 * 60 * 1000; n++) {
  const c = await call({ action: "claim" });
  if (!c.order) { console.log("queue empty"); break; }
  const { id, version, job } = c.order;
  console.log(`order ${id} v${version}`);
  try {
    if (!serveUrl) serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
    const inputProps = { job, assets: { base: c.assets, fonts: c.fonts } };
    const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
    const out = path.join(os.tmpdir(), `${id}-v${version}.mp4`);
    let last = -1;
    await renderMedia({
      composition: comp, serveUrl, inputProps, codec: "h264", outputLocation: out,
      videoBitrate: "5M", audioBitrate: "192k", pixelFormat: "yuv420p", x264Preset: "medium",
      timeoutInMilliseconds: 120000, concurrency: null,
      onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; console.log(`  ${p * 10}%`); } },
    });
    const { upload_url, path: vpath } = await call({ action: "video_upload_url", id, version });
    const up = await fetch(upload_url, { method: "PUT", headers: { "content-type": "video/mp4" }, body: fs.readFileSync(out) });
    if (!up.ok) throw new Error("upload " + up.status + " " + (await up.text()));
    await call({ action: "done", id, version, path: vpath });
    fs.unlinkSync(out);
    console.log(`  done ${vpath}`);
  } catch (e) {
    console.error(e);
    await call({ action: "done", id, version, error: String(e?.message || e).slice(0, 1500) }).catch(() => {});
  }
}
