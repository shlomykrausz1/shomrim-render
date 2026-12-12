// first page of a PDF -> PNG (local tests only; the order form converts PDFs in the browser)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const LIB = "C:/Program Files/Shutter Encoder/app/Library/";
export async function pdf2png(src, dst) {
  const base = dst.replace(/\.png$/i, "");
  execFileSync(LIB + "pdftoppm.exe", ["-q", "-f", "1", "-l", "1", "-r", "150", src, base]);
  const ppm = fs.readdirSync(fs.realpathSync(base + "/..")).map((f) => base.replace(/.*[\\/]/, "") && f).find((f) => f.startsWith(base.replace(/.*[\\/]/, "") + "-") && f.endsWith(".ppm"));
  if (!ppm) throw new Error("pdf conversion failed");
  const ppmPath = base.replace(/[^\\/]*$/, "") + ppm;
  execFileSync(LIB + "ffmpeg.exe", ["-nostdin", "-v", "error", "-y", "-i", ppmPath, dst]);
  fs.unlinkSync(ppmPath);
}
