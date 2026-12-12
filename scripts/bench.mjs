import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const job = { type: "shabbos", parsha: "וישלח", candle_lighting: "4:15", end_time: "5:42", sponsor: { title: "הרה”ח ר’", name: "צבי חיים\nשפירא", suffix: "הי”ו" }, ads: [] };
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
for (const [layers, opts] of [["all", { codec: "h264" }], ["overlay", { codec: "prores", proResProfile: "4444", imageFormat: "png", pixelFormat: "yuva444p10le" }]]) {
  const inputProps = { job, layers };
  const comp = await selectComposition({ serveUrl, id: "Zmanim", inputProps });
  const t = Date.now();
  await renderMedia({ composition: comp, serveUrl, inputProps, outputLocation: path.join(root, "out", `bench_${layers}.mov`), frameRange: [0, 249], concurrency: 2, ...opts });
  console.log(layers, ((Date.now() - t) / 1000).toFixed(1), "s for 250 frames");
}
