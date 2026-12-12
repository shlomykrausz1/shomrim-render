// Timing model - a straight port of SZ.layout in Automation/scripts/lib.jsx (learned from the hand-made AE files).
import { Job, blockOn, has } from "./job";

export const FPS = 25;
export const T = {
  ZMANIM_END: 10.52, CARD0: 11.36, CARD_STEP: 4.44,
  CARD_OUT_NEXT: 4.28, CARD_OUT_AD: 4.24, CARD_OUT_END: 3.88,
  CARD_TO_AD: 3.56, CARD_TO_HOT: 3.76, AD_ONLY_IN: 10.48, AD_DUR: 4.96,
  AD_NEXT: 0.12, AD_TO_HOT: 0.32, SINGLE_EXTRA: 4.44, HOT_TO_END: 3.96,
  END_LEN: 2.08, END_LEN_NONE: 4.92,
};

export type Card = { kind: "name" | "ded" | "logo"; start: number; out: number };
export type Ad = { index: number; url: string; start: number; out: number };
export type Timeline = {
  cards: Card[]; ads: Ad[];
  introOut: number | null;   // intro line ("di shomrim patrol ...") visible until
  hotline: number; ending: number; total: number; frames: number;
  anySponsor: boolean;
};

export function buildTimeline(job: Job): Timeline {
  const kinds: Card["kind"][] = [];
  if (blockOn(job.sponsor)) kinds.push("name");
  if (blockOn(job.dedication)) kinds.push("ded");
  if (job.logo && has(job.logo.url)) kinds.push("logo");
  const adUrls = (job.ads || []).filter((u) => has(u)).slice(0, 2);
  const N = kinds.length + adUrls.length;
  const cards: Card[] = [], ads: Ad[] = [];
  let H = 0, lastCardOut: number | null = null, t = T.CARD0;
  kinds.forEach((kind, i) => {
    const s = t, isLast = i === kinds.length - 1;
    let out: number;
    if (!isLast) out = s + T.CARD_OUT_NEXT;
    else if (adUrls.length) out = s + T.CARD_OUT_AD;
    else { H = s + T.CARD_TO_HOT; out = s + T.CARD_OUT_END; }
    if (N === 1) { H = s + T.CARD_TO_HOT + T.SINGLE_EXTRA; out = H + 0.36; }
    cards.push({ kind, start: s, out });
    lastCardOut = out;
    t = isLast && adUrls.length ? s + T.CARD_TO_AD : s + T.CARD_STEP;
  });
  let a = kinds.length ? t : T.AD_ONLY_IN;
  const adExtra = kinds.length ? 0 : T.SINGLE_EXTRA;
  adUrls.forEach((url, k) => {
    const dur = T.AD_DUR + adExtra, aout = a + dur;
    ads.push({ index: k, url, start: a, out: aout });
    if (k === adUrls.length - 1) H = aout - T.AD_TO_HOT;
    a = aout - T.AD_NEXT;
  });
  if (N === 0) H = T.ZMANIM_END;
  const E = H + T.HOT_TO_END;
  let total = E + (N === 0 ? T.END_LEN_NONE : T.END_LEN);
  const frames = Math.round(total * FPS);
  total = frames / FPS;
  return { cards, ads, introOut: lastCardOut, hotline: H, ending: E, total, frames, anySponsor: N > 0 };
}

// The fixed parts (background, candles, logo, hotline, ending) depend only on these numbers,
// so one pre-rendered "base" video serves every order with the same key.
export function baseKey(TL: Timeline) {
  return `v2-${TL.frames}-${Math.round(TL.hotline * FPS)}-${TL.anySponsor ? 1 : 0}`; // v2 = no statusvids credit
}
// first/last frame where customer layers can be on screen (title starts 0.56 s; cards/ads end before the hotline)
export function overlayRange(TL: Timeline): [number, number] {
  const ends = [T.ZMANIM_END, ...(TL.introOut !== null ? [TL.introOut] : []), ...TL.cards.map((c) => c.out), ...TL.ads.map((a) => a.out)];
  return [Math.floor(0.56 * FPS), Math.min(TL.frames - 1, Math.ceil(Math.max(...ends) * FPS) + 1)];
}
// one fake job per possible structure (0-3 cards x 0-2 ads), used to pre-render the bases
export function structureJobs() {
  const out: { cards: number; ads: number; job: import("./job").Job }[] = [];
  for (let c = 0; c <= 3; c++) for (let a = 0; a <= 2; a++) {
    out.push({ cards: c, ads: a, job: {
      parsha: "x", candle_lighting: "1:00", end_time: "2:00",
      sponsor: c >= 1 ? { name: "x" } : null, dedication: c >= 2 ? { name: "x" } : null,
      logo: c >= 3 ? { url: "x" } : null, ads: Array(a).fill("x"),
    } });
  }
  return out;
}

// Frames where nothing in the customer layer moves: the logo and ad cards sitting still, the intro text already in place,
// and no name card on screen. Returns the same key for frames that look exactly alike, or null if the frame must be drawn.
// The time tests mirror the ones in Zmanim.tsx (LogoCard, AdCard, intro AeText) so a held frame is pixel-identical.
export function holdKey(TL: Timeline, frame: number): string | null {
  const t = frame / FPS;
  if (t < T.ZMANIM_END || t < 11.68) return null; // zmanim card leaving, intro words still animating in
  const parts: string[] = [];
  if (TL.introOut !== null && t < TL.introOut - 1e-6) parts.push("intro");
  for (const c of TL.cards) {
    if (c.kind === "logo") {
      if (t < c.start + 0.28 || t >= c.out) continue;
      if (t < c.start + 1.28) return null; // growing in
      parts.push("logo");
    } else if (t >= c.start && t < c.out) return null; // name cards have their own text animation
  }
  for (const a of TL.ads) {
    if (t < a.start || t >= a.out) continue;
    if (t < a.start + 0.64 || t >= a.out - 0.36) return null; // growing in / shrinking out
    parts.push("ad" + a.index);
  }
  return parts.length ? parts.join("|") : null;
}
