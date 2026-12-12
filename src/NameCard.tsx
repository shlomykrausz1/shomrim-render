// Sponsor / dedication card: title, name, הי"ו (or byline), optional לרגל lines and wish.
// Layout = port of SZ.stackBlock (wrap inside side padding, every line right under the one above).
import React, { useMemo } from "react";
import { AeText, CHARS, GOLD, TextStyle, WORDS, fitText, measureBlock } from "./AeText";
import { NameBlock, has, simchaOn } from "./job";

const NB = { PAD: 90, GAP_TITLE: 33, GAP_SUFFIX: 18, GAP_SIMCHA: 40, GAP_WISH: 40, BOTTOM: 1790, TOP_MIN: 940, BIG_FROM_L1: 45, L2_FROM_L1: 102, WISH_FROM_L1: 187 };
const TITLE_Y = 1157.01; // design baseline of the title line

export const ST: Record<string, TextStyle> = {
  title: { font: "conLight", size: 75, color: "#fff", leading: 84.758 },
  name: { font: "conBold", size: 217, color: GOLD, tracking: -37, leading: 139.4 },
  suffix: { font: "conLight", size: 75, color: "#fff", leading: 84.758 },
  byline: { font: "conLight", size: 60, color: "#fff", leading: 84.758 },
  line1: { font: "conLight", size: 39, color: "#fff", leading: 43 },
  bigline: { font: "conBold", size: 75, color: GOLD, leading: 63 },
  line2: { font: "conLight", size: 39, color: "#fff", leading: 43 },
  wish: { font: "conLight", size: 36, color: "#fff", leading: 84.758 },
};

type Placed = { text: string; size: number; y: number };
export type CardLayout = Partial<Record<keyof typeof ST, Placed>> & { warn?: string };

export function layoutCard(b: NameBlock): CardLayout {
  const maxW = 1080 - 2 * NB.PAD;
  const nt = has(b.title) || has(b.suffix) || !has(b.byline) ? 1 : 2;
  const sim = simchaOn(b);
  const src: Record<string, string> = {
    title: nt === 1 ? b.title || "" : "", name: b.name || "", suffix: nt === 1 ? b.suffix || "" : "", byline: nt === 2 ? b.byline || "" : "",
    line1: sim ? b.simcha?.line1 || "" : "", bigline: sim ? b.simcha?.big_line || "" : "", line2: sim ? b.simcha?.line2 || "" : "", wish: b.wish || "",
  };
  const fit: Record<string, { text: string; size: number }> = {};
  for (const k of Object.keys(ST)) fit[k] = fitText(src[k], ST[k], maxW);
  const rect = (k: string) => measureBlock(fit[k].text, ST[k], fit[k].size);
  const out: CardLayout = {};
  const place = (k: string, top: number) => { const r = rect(k); out[k as keyof typeof ST] = { text: fit[k].text, size: fit[k].size, y: top - r.top }; return top + r.height; };
  let startTop = TITLE_Y + rect("title").top;
  let y = startTop;
  for (let pass = 0; pass < 10; pass++) {
    y = startTop;
    if (nt === 1 && has(fit.title.text)) y = place("title", y) + NB.GAP_TITLE;
    const nameTop = nt === 1 ? y : startTop + rect("title").height + NB.GAP_TITLE;
    y = place("name", nameTop);
    const under = nt === 1 ? "suffix" : "byline";
    if (has(fit[under].text)) y = place(under, y + NB.GAP_SUFFIX);
    if (sim) {
      const l1 = y + NB.GAP_SIMCHA;
      place("line1", l1); place("bigline", l1 + NB.BIG_FROM_L1); y = place("line2", l1 + NB.L2_FROM_L1);
      if (has(fit.wish.text)) y = place("wish", l1 + NB.WISH_FROM_L1);
    } else if (has(fit.wish.text)) y = place("wish", y + NB.GAP_WISH);
    const over = y - NB.BOTTOM;
    if (over <= 0) return out;
    if (startTop - over >= NB.TOP_MIN) { startTop -= over; continue; }
    startTop = Math.max(NB.TOP_MIN, startTop - over);
    fit.name = { text: fit.name.text, size: Math.floor(fit.name.size * 0.93) };
  }
  out.warn = "did not fit";
  return out;
}

export const NameCard: React.FC<{ block: NameBlock; start: number; out: number }> = ({ block, start: A, out }) => {
  const L = useMemo(() => layoutCard(block), [block]);
  const T = (k: keyof typeof ST, inOff: number, anim: (a: number, b: number) => any, dur: number) => {
    const p = L[k]; if (!p || !has(p.text)) return null;
    return <AeText key={k} text={p.text} style={{ ...ST[k], size: p.size }} x={540} y={p.y} inT={A + inOff} outT={out} anim={anim(A + inOff, A + inOff + dur)} />;
  };
  // stacking order as in the AE comp (lower in the list = drawn later = on top)
  return (
    <>
      {T("title", 0, WORDS, 1.44)}
      {T("name", 0.28, CHARS, 0.8)}
      {T("suffix", 0.72, WORDS, 0.68)}
      {T("byline", 0.72, WORDS, 0.68)}
      {T("line1", 1.0, WORDS, 1.44)}
      {T("bigline", 1.0, WORDS, 1.44)}
      {T("line2", 1.0, WORDS, 1.44)}
      {T("wish", 1.4, WORDS, 1.16)}
    </>
  );
};
