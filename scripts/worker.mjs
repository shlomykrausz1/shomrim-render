// Cloud render worker (runs on GitHub Actions): take waiting orders one by one, render, upload, report.
// Only the customer's layers are drawn; the fixed parts come from a pre-rendered base video (cloud-assets/bases).
// env: SZ_API (…/functions/v1/cloud), SZ_RENDER_KEY, FFMPEG (optional path)
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderOrder, timeline } from "./compose.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = process.env.SZ_API, KEY = process.env.SZ_RENDER_KEY, FFMPEG = process.env.FFMPEG || "ffmpeg";
if (!API || !KEY) { console.error("SZ_API / SZ_RENDER_KEY missing"); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sz-"));

async function call(body) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-render-key": KEY }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "bad response " + r.status }));
  if (!r.ok || j.error) throw new Error(JSON.stringify(j));
  return j;
}
const secs = (t) => ((Date.now() - t) / 1000).toFixed(1) + "s";

const { buildTimeline, baseKey } = await timeline();
let serveUrl = null;
const started = Date.now();
for (let n = 0; n < 50 && Date.now() - started < 50 * 60 * 1000; n++) {
  const c = await call({ action: "claim" });
  if (!c.order) { console.log("queue empty"); break; }
  const { id, version, job } = c.order;
  const assets = { base: c.assets, fonts: c.fonts };
  console.log(`order ${id} v${version}`);
  // tell the order page how far along we are (fire and forget; the page shows it as a bar)
  let sent = 0; const report = (pct) => { pct = Math.round(pct); if (pct < sent + 4 && pct < 100) return; sent = pct; call({ action: "progress", id, version, pct }).catch(() => {}); };
  try {
    let t = Date.now();
    if (!serveUrl) { serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") }); console.log("  bundled", secs(t)); }
    report(12);
    // the fixed parts for this length
    const key = baseKey(buildTimeline(job));
    const base = path.join(tmp, `base-${key}.mp4`);
    if (!fs.existsSync(base)) {
      t = Date.now();
      const r = await fetch(c.assets + `bases/${key}.mp4`);
      if (r.ok) fs.writeFileSync(base, Buffer.from(await r.arrayBuffer()));
      else { // new structure: draw the base once here
        const inputProps = { job, assets, layers: "base" };
        const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
        await renderMedia({ composition: comp, serveUrl, inputProps, codec: "h264", crf: 16, muted: true, outputLocation: base });
      }
      console.log(`  base ${key}`, secs(t));
    }
    report(18);
    t = Date.now();
    const out = path.join(tmp, `${id}-v${version}.mp4`);
    let last = -1;
    await renderOrder({
      serveUrl, job, assets, base, out, ffmpeg: FFMPEG, tmp, concurrency: os.cpus().length, log: console.log,
      onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; console.log(`  ${p * 10}%`); } report(18 + progress * 72); },
    });
    console.log("  rendered", secs(t)); report(94);
    const { upload_url, path: vpath } = await call({ action: "video_upload_url", id, version });
    const up = await fetch(upload_url, { method: "PUT", headers: { "content-type": "video/mp4" }, body: fs.readFileSync(out) });
    if (!up.ok) throw new Error("upload " + up.status + " " + (await up.text()));
    await call({ action: "done", id, version, path: vpath });
    fs.rmSync(out, { force: true });
    console.log(`  done ${vpath}`);
  } catch (e) {
    console.error(e);
    await call({ action: "done", id, version, error: String(e?.message || e).slice(0, 1500) }).catch(() => {});
  }
}
