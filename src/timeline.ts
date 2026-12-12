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
