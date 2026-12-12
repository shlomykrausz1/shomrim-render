import React from "react";
import { useCurrentFrame } from "remotion";
import { FPS } from "./timeline";
import { ASCENT, FONTS, FontKey } from "./assets";
import { kf, rampUp } from "./anim";

export type TextStyle = { font: FontKey; size: number; color: string; tracking?: number; leading: number };
export type BasedOn = "chars" | "words" | "lines";
export type TextAnim = { from: number; to: number; basedOn: BasedOn; easeHigh: number; easeLow: number };

// AE presets used by every text layer of the template
export const WORDS = (from: number, to: number): TextAnim => ({ from, to, basedOn: "words", easeHigh: 22, easeLow: 52 });
export const LINES = (from: number, to: number): TextAnim => ({ from, to, basedOn: "lines", easeHigh: 22, easeLow: 52 });
export const CHARS = (from: number, to: number): TextAnim => ({ from, to, basedOn: "chars", easeHigh: 0, easeLow: 55 });

export const GOLD = "#F8B446";   // names, hotline (0.973,0.706,0.275)
export const GOLD2 = "#FEB63E";  // zmanim labels (0.996,0.714,0.243)

type Props = {
  text: string; style: TextStyle; x: number; y: number; // (x,y) = centre of the baseline of the first line
  inT: number; outT: number; anim: TextAnim; opacity?: number;
};

// Point text, centre justified, every character scaled from 0 by a Ramp-Up range selector (AE "Animator 1: Scale 0%").
export const AeText: React.FC<Props> = ({ text, style, x, y, inT, outT, anim, opacity = 1 }) => {
  const t = useCurrentFrame() / FPS;
  if (t < inT - 1e-6 || t >= outT - 1e-6 || !text || opacity <= 0) return null;
  const offset = kf(t, anim.from, anim.to, -100, 100);
  const lines = text.split("\n");
  // unit index for every character (logical order)
  let charI = 0, wordI = -1;
  const units: number[][] = [];
  let inWord = false;
  lines.forEach((ln, li) => {
    const u: number[] = [];
    for (const ch of Array.from(ln)) {
      const space = /\s/.test(ch);
      if (!space && !inWord) wordI++;
      inWord = !space;
      u.push(anim.basedOn === "chars" ? charI : anim.basedOn === "lines" ? li : space ? -1 : wordI);
      charI++;
    }
    charI++; inWord = false; // the line break counts as a character
    units.push(u);
  });
  const n = anim.basedOn === "chars" ? charI - 1 : anim.basedOn === "lines" ? lines.length : wordI + 1;
  const f = FONTS[style.font].family, fs = style.size;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 0, height: 0, opacity }}>
      {lines.map((ln, li) => (
        <div key={li} dir="rtl" style={{
          position: "absolute", left: 0, top: li * style.leading - ASCENT * fs, transform: "translateX(-50%)",
          whiteSpace: "pre", fontFamily: `"${f}"`, fontSize: fs, lineHeight: `${fs}px`, color: style.color,
          letterSpacing: style.tracking ? `${(style.tracking / 1000) * fs}px` : undefined,
        }}>
          {runs(ln).map((r, ri) => {
            const spans = r.chars.map(([ch, ci]) => {
              const u = units[li][ci];
              const s = 1 - (u < 0 ? 0 : rampUp(u, n, offset, anim.easeHigh, anim.easeLow));
              return (
                <span key={ci} style={{ display: "inline-block", transformOrigin: `50% ${ASCENT * 100}%`, transform: s < 1 ? `scale(${s})` : undefined }}>
                  {ch}
                </span>
              );
            });
            // numbers / latin keep left-to-right order inside the right-to-left line
            return r.ltr ? <span key={"r" + ri} dir="ltr" style={{ display: "inline-block", unicodeBidi: "isolate" }}>{spans}</span> : spans;
          })}
        </div>
      ))}
    </div>
  );
};

// split a line into right-to-left and left-to-right (digits / latin) runs; chars keep their logical index
function runs(line: string) {
  const out: { ltr: boolean; chars: [string, number][] }[] = [];
  const chars = Array.from(line);
  const isL = (c: string) => /[0-9A-Za-z]/.test(c);
  let i = 0;
  while (i < chars.length) {
    if (isL(chars[i])) {
      let j = i;
      while (j + 1 < chars.length && (isL(chars[j + 1]) || (/[:.\/\-]/.test(chars[j + 1]) && j + 2 < chars.length && isL(chars[j + 2])))) j++;
      out.push({ ltr: true, chars: chars.slice(i, j + 1).map((c, k) => [c, i + k]) });
      i = j + 1;
    } else {
      const last = out[out.length - 1];
      if (last && !last.ltr) last.chars.push([chars[i], i]); else out.push({ ltr: false, chars: [[chars[i], i]] });
      i++;
    }
  }
  return out;
}

// ---------- measuring (ink bounds, like AE sourceRectAtTime) ----------
let ctx: CanvasRenderingContext2D | null = null;
function c2d() {
  if (!ctx) { const c = document.createElement("canvas"); ctx = c.getContext("2d")!; }
  return ctx;
}
export function measureLine(line: string, st: TextStyle, size = st.size) {
  const g = c2d();
  g.font = `${size}px "${FONTS[st.font].family}"`;
  (g as any).letterSpacing = st.tracking ? `${(st.tracking / 1000) * size}px` : "0px";
  g.direction = "rtl";
  const m = g.measureText(line || " ");
  return { width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, ascent: m.actualBoundingBoxAscent, descent: m.actualBoundingBoxDescent };
}
// rect relative to the first baseline: top (negative = above), height
export function measureBlock(text: string, st: TextStyle, size = st.size) {
  if (!text || !/\S/.test(text)) return { top: 0, height: 0, width: 0 };
  const lines = text.split("\n");
  const lead = st.leading; // AE keeps the leading when the font size changes (auto-leading is off)
  const first = measureLine(lines[0], st, size), last = measureLine(lines[lines.length - 1], st, size);
  let width = 0; for (const l of lines) width = Math.max(width, measureLine(l, st, size).width);
  const top = -first.ascent, bottom = (lines.length - 1) * lead + last.descent;
  return { top, height: bottom - top, width };
}
// greedy word wrap of every typed line; a single word that is still too wide shrinks the font (SZ.fitText)
export function fitText(text: string, st: TextStyle, maxW: number): { text: string; size: number } {
  if (!text || !/\S/.test(text)) return { text: "", size: st.size };
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const words = line.split(/ +/).filter(Boolean); let cur = "";
    for (const w of words) {
      const test = cur ? cur + " " + w : w;
      if (cur && measureLine(test, st).width > maxW) { out.push(cur); cur = w; } else cur = test;
    }
    out.push(cur);
  }
  let widest = 0; for (const l of out) widest = Math.max(widest, measureLine(l, st).width);
  return { text: out.join("\n"), size: widest > maxW ? Math.floor((st.size * maxW) / widest) : st.size };
}
