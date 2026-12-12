import { Easing } from "remotion";

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// After Effects keyframe ease between two keys (both speed 0): out-influence of key 1, in-influence of key 2 (percent).
export const aeEase = (outInfluence: number, inInfluence: number) =>
  Easing.bezier(Math.max(0.0001, outInfluence / 100), 0, Math.min(0.9999, 1 - inInfluence / 100), 1);

export const LINEAR = (x: number) => x;

// value of an animated property at time t, keyed v0@t0 -> v1@t1
export function kf(t: number, t0: number, t1: number, v0: number, v1: number, ease: (x: number) => number = LINEAR) {
  if (t <= t0) return v0;
  if (t >= t1) return v1;
  return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0));
}

// chain of segments: [[t0, v0], [t1, v1, ease], [t2, v2, ease], ...]
export function kfs(t: number, keys: [number, number, ((x: number) => number)?][]) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [ta, va] = keys[i - 1], [tb, vb, e] = keys[i];
    if (t <= tb) return kf(t, ta, tb, va, vb, e || LINEAR);
  }
  return keys[keys.length - 1][1];
}

// AE text range selector, shape "Ramp Up", units percent, smoothness 100%, Start 0 End 100.
// unit = index of the character/word/line, n = number of units, offset in -100..100.
// Returns the selection amount 0..1 (1 = fully selected = scaled to 0).
export function rampUp(unit: number, n: number, offset: number, easeHigh: number, easeLow: number) {
  if (n <= 0) return 0;
  const S = (offset / 100) * n;
  const f = clamp01((unit + 0.5 - S) / n);
  if (f <= 0 || f >= 1) return f;
  return Easing.bezier(Math.max(0.0001, easeLow / 100), 0, Math.min(0.9999, 1 - easeHigh / 100), 1)(f);
}
