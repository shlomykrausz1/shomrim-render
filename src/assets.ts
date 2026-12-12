import { staticFile, continueRender, delayRender } from "remotion";
import { useEffect, useState } from "react";

// Local studio/tests: files come from /public via staticFile().
// Online (renderer + order form): the job props carry { base, fonts } pointing at Supabase storage.
export type AssetConfig = { base: string; fonts: Record<string, string> } | null | undefined;
let CFG: AssetConfig = null;
export function setAssetConfig(c: AssetConfig) { CFG = c && c.base ? c : null; }
export function asset(p: string) {
  if (CFG) {
    const m = p.match(/^fonts\/(.+)\.otf$/);
    if (m && CFG.fonts[m[1]]) return CFG.fonts[m[1]];
    return CFG.base.replace(/\/?$/, "/") + p;
  }
  return staticFile(p);
}

export type FontKey = "conBlack" | "conBold" | "conLight" | "conExLight" | "sansMedium";
export const FONTS: Record<FontKey, { family: string; file: string }> = {
  conBlack: { family: "SZ Con Black", file: "fonts/con-black.otf" },
  conBold: { family: "SZ Con Bold", file: "fonts/con-bold.otf" },
  conLight: { family: "SZ Con Light", file: "fonts/con-light.otf" },
  conExLight: { family: "SZ Con ExLight", file: "fonts/con-exlight.otf" },
  sansMedium: { family: "SZ Sans Medium", file: "fonts/sans-medium.otf" },
};
// Fixed line metrics so the baseline sits exactly 80% down a 1em line box on every platform.
export const ASCENT = 0.8;

let fontsPromise: Promise<void> | null = null;
let fontsFor = "";
export function loadFonts(): Promise<void> {
  const key = CFG ? CFG.base : "local";
  if (fontsPromise && fontsFor === key) return fontsPromise;
  fontsFor = key;
  fontsPromise = (async () => {
    const faces = (Object.keys(FONTS) as FontKey[]).map((k) => {
      const f = FONTS[k];
      const ff = new FontFace(f.family, `url("${asset(f.file)}")`, {});
      (ff as any).ascentOverride = "80%"; (ff as any).descentOverride = "20%"; (ff as any).lineGapOverride = "0%";
      return ff.load().then((x) => { (document.fonts as any).add(x); });
    });
    await Promise.all(faces);
  })();
  return fontsPromise;
}

export function useFontsReady() {
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    loadFonts().then(() => { setReady(true); continueRender(handle); }).catch((e) => { console.error(e); continueRender(handle); });
  }, [handle]);
  return ready;
}
