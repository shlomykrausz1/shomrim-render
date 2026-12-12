// Browser-side file handling: PDF -> image, downscale, logo background check, upload to storage.
export const API = "https://rakrsfgabxpyziputqbh.supabase.co/functions/v1/cloud";

export async function api(body: Record<string, unknown>) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "server " + r.status }));
  if (!r.ok || j.error) throw new Error(j.error || "server " + r.status);
  return j;
}

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
}
function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));

let pdfjs: any = null;
async function pdfToCanvas(file: File) {
  if (!pdfjs) {
    const url = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
    pdfjs = await import(/* @vite-ignore */ /* webpackIgnore: true */ url);
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const v0 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) });
  const c = canvas(Math.round(vp.width), Math.round(vp.height));
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return trimWhite(c);
}
// cut away plain white page margins (PDF ads usually have them)
function trimWhite(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!, { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data;
  const white = (x: number, y: number) => { const o = (y * w + x) * 4; return d[o] > 245 && d[o + 1] > 245 && d[o + 2] > 245; };
  const rowWhite = (y: number) => { for (let x = 0; x < w; x += 2) if (!white(x, y)) return false; return true; };
  const colWhite = (x: number, y0: number, y1: number) => { for (let y = y0; y < y1; y += 2) if (!white(x, y)) return false; return true; };
  let t = 0, b = h - 1, l = 0, r = w - 1;
  while (t < b && rowWhite(t)) t++;
  while (b > t && rowWhite(b)) b--;
  while (l < r && colWhite(l, t, b)) l++;
  while (r > l && colWhite(r, t, b)) r--;
  if (r - l < w * 0.3 || b - t < h * 0.3) return c;
  const o = canvas(r - l + 1, b - t + 1); o.getContext("2d")!.drawImage(c, l, t, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}
async function fileToCanvas(file: File) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) return pdfToCanvas(file);
  const u = URL.createObjectURL(file);
  try { const i = await loadImg(u); const c = canvas(i.naturalWidth, i.naturalHeight); c.getContext("2d")!.drawImage(i, 0, 0); return c; }
  finally { URL.revokeObjectURL(u); }
}
function fit(c: HTMLCanvasElement, max: number) {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c;
  const o = canvas(Math.round(c.width * s), Math.round(c.height * s));
  const g = o.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height);
  return o;
}
// (older orders) same rule as the After Effects build: 3+ solid corners that are dark => dark background
export function logoBg(c: HTMLCanvasElement): "light" | "dark" {
  const s = canvas(16, 16), g = s.getContext("2d")!; g.drawImage(c, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data; let lum = 0, n = 0;
  for (const i of [0, 15, 240, 255]) { const o = i * 4; if (d[o + 3] >= 128) { lum += 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]; n++; } }
  return n >= 3 && lum / n < 90 ? "dark" : "light";
}

async function upload(blob: Blob, kind: "image" | "audio", ext: string, k: string, onProgress?: (p: number) => void) {
  const { upload_url, public_url } = await api({ action: "upload_url", k, kind, ext });
  await new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest(); x.open("PUT", upload_url);
    x.setRequestHeader("content-type", blob.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? res() : rej(new Error("upload " + x.status)));
    x.onerror = () => rej(new Error("upload"));
    x.send(blob);
  });
  return public_url as string;
}

// Make the logo solid white and remove its background (any color), right here in the browser.
// Transparent PNGs keep their shape; otherwise the background color is read from the image's edges
// and everything close to it becomes see-through, with soft edges.
export function whiteLogo(src: HTMLCanvasElement) {
  const w = src.width, h = src.height, c = canvas(w, h), g = c.getContext("2d")!;
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const edge: number[] = []; const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) edge.push(y * w, y * w + w - 1);
  const solid = edge.filter((i) => d[i * 4 + 3] >= 128);
  const keyed = solid.length > edge.length * 0.5; // the edges are a solid color -> that's the background
  let br = 0, bgc = 0, bb = 0;
  if (keyed) {
    const med = (ch: number) => { const v = solid.map((i) => d[i * 4 + ch]).sort((a, b) => a - b); return v[v.length >> 1]; };
    br = med(0); bgc = med(1); bb = med(2);
  }
  for (let o = 0; o < d.length; o += 4) {
    let a = d[o + 3] / 255;
    if (keyed) { const dist = Math.hypot(d[o] - br, d[o + 1] - bgc, d[o + 2] - bb); a *= Math.min(1, Math.max(0, (dist - 30) / 60)); }
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  return c;
}
export async function uploadLogo(file: File, k: string, onP?: (p: number) => void) {
  const c = whiteLogo(fit(await fileToCanvas(file), 1800));
  return { url: await upload(await toBlob(c, "image/png"), "image", "png", k, onP), bg: "ready" as const };
}
export async function uploadAd(file: File, k: string, onP?: (p: number) => void) {
  const c = fit(await fileToCanvas(file), 1800);
  return { url: await upload(await toBlob(c, "image/jpeg", 0.92), "image", "jpg", k, onP) };
}
export async function uploadAudio(file: File, k: string, onP?: (p: number) => void) {
  const m = file.name.match(/\.([a-z0-9]{2,4})$/i); const ext = (m ? m[1] : "mp3").toLowerCase();
  const duration = await new Promise<number>((res) => {
    const a = new Audio(); const u = URL.createObjectURL(file);
    a.preload = "metadata"; a.onloadedmetadata = () => { res(isFinite(a.duration) ? a.duration : 0); URL.revokeObjectURL(u); };
    a.onerror = () => { res(0); URL.revokeObjectURL(u); }; a.src = u;
  });
  const url = await upload(file, "audio", ext, k, onP);
  return { url, duration };
}
