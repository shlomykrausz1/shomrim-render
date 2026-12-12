// The Shomrim BP zmanim video, rebuilt from "Shomrim Master.aep" (Main comp, 1080x1920, 25 fps).
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, useCurrentFrame, getRemotionEnvironment } from "remotion";
import { AeText, CHARS, GOLD, GOLD2, LINES, TextStyle, WORDS } from "./AeText";
import { NameCard } from "./NameCard";
import { aeEase, kf, kfs } from "./anim";
import { AssetConfig, asset, setAssetConfig, useFontsReady } from "./assets";
import { Job, has } from "./job";
const url = (u: string) => (/^(https?:|data:|blob:)/.test(u) ? u : asset(u));
import { FPS, buildTimeline } from "./timeline";

// ---------- shapes exported from the AE comp (Automation/cloud/assets/plates/shapes.json) ----------
type Sh = { v: number[][]; i: number[][]; o: number[][]; closed: boolean };
function svgPath(s: Sh, dx = 0, dy = 0) {
  const p = (a: number[], b: number[] = [0, 0]) => `${(a[0] + b[0] + dx).toFixed(3)} ${(a[1] + b[1] + dy).toFixed(3)}`;
  let d = `M ${p(s.v[0])}`;
  const n = s.v.length, segs = s.closed ? n : n - 1;
  for (let k = 0; k < segs; k++) { const a = k, b = (k + 1) % n; d += ` C ${p(s.v[a], s.o[a])} ${p(s.v[b], s.i[b])} ${p(s.v[b])}`; }
  return d + (s.closed ? " Z" : "");
}
const CARD: Sh = { closed: true, v: [[412.464, 925.527], [-412.464, 925.527], [-489.773, 848.219], [-489.773, -925.527], [489.773, -925.527], [489.773, 848.219]], i: [[42.696, 0], [0, 0], [0, 42.696], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [-42.696, 0], [0, 0], [0, 0], [0, 0], [0, 42.696]] };
const FRAME: Sh = { closed: false, v: [[205.617, 69.413], [288.677, 69.413], [308.677, 89.413], [308.677, 345.403], [288.677, 365.403], [-255.443, 365.403], [-275.443, 345.403], [-275.443, 89.413], [-255.443, 69.413], [-176.383, 69.413]], i: [[0, 0], [0, 0], [0, -11.046], [0, 0], [11.046, 0], [0, 0], [0, 11.046], [0, 0], [-11.046, 0], [0, 0]], o: [[0, 0], [11.046, 0], [0, 0], [0, 11.046], [0, 0], [-11.046, 0], [0, 0], [0, -11.046], [0, 0], [0, 0]] };
const CARD_CLIP = `path("${svgPath(CARD, 540, 926)}")`;

const S = {
  title: { font: "conBlack", size: 258.1, color: "#fff", leading: 164.5 } as TextStyle,
  parshaLabel: { font: "conLight", size: 115.345, color: GOLD2, leading: 85.7 } as TextStyle,
  special: { font: "conExLight", size: 69.1, color: "#fff", leading: 57 } as TextStyle,
  brooklyn: { font: "conBold", size: 85.1, color: "#fff", leading: 164.5 } as TextStyle,
  label: { font: "conLight", size: 77.078, color: GOLD2, leading: 67 } as TextStyle,
  time: { font: "sansMedium", size: 243.1, color: "#fff", tracking: -59, leading: 164.5 } as TextStyle,
  intro: { font: "conLight", size: 90, color: "#fff", leading: 70 } as TextStyle,
  hot: { font: "conLight", size: 122.4, color: GOLD, tracking: -26, leading: 90.9 } as TextStyle,
  phone: { font: "conBlack", size: 245.2, color: "#fff", leading: 174.4 } as TextStyle,
};
const E_POP = aeEase(0.01, 100);

const Abs: React.FC<{ x: number; y: number; w: number; h: number; scale?: number; children?: React.ReactNode; style?: React.CSSProperties }> = ({ x, y, w, h, scale = 1, children, style }) => (
  <div style={{ position: "absolute", left: x - w / 2, top: y - h / 2, width: w, height: h, transform: scale !== 1 ? `scale(${scale})` : undefined, ...style }}>{children}</div>
);
const ShomrimLogo: React.FC<{ x: number; y: number; scale: number; dark?: boolean }> = ({ x, y, scale, dark }) =>
  scale <= 0 ? null : <Abs x={x} y={y} w={447} h={558} scale={scale}><Img src={asset(dark ? "shomrim_logo_dark.png" : "shomrim_logo.png")} style={{ width: "100%", height: "100%" }} /></Abs>;

const Candle: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <Abs x={x} y={y} w={318} h={1152}>
    <Img src={asset("candle_stick.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    {getRemotionEnvironment().isRendering
      ? <Img src={asset("candle_fire.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", mixBlendMode: "lighten" }} />
      : /* live preview: iPhone Safari can't blend over video, so use a see-through flame */
        <Img src={asset("candle_flame.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />}
  </Abs>
);

const Frame: React.FC<{ dx: number; dy: number; trim: number }> = ({ dx, dy, trim }) => trim <= 0 ? null : (
  <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
    <path d={svgPath(FRAME, dx, dy)} fill="none" stroke="#fff" strokeWidth={4} pathLength={100} strokeDasharray={`${trim} ${100 - trim + 0.001}`} />
  </svg>
);

// Customer logo: background keyed out (AE Extract on luminance) and filled solid white
export const FADE_IN = 2, FADE_OUT = 2.5; // seconds
const KeyFilters: React.FC = () => (
  <svg width={0} height={0} style={{ position: "absolute" }}>
    <defs>
      {([["light", -10.2, 8.6], ["dark", 10.2, -2.8]] as const).map(([id, k, b]) => (
        <filter key={id} id={`sz-key-${id}`} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix type="matrix" values={`0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  ${k * 0.2126} ${k * 0.7152} ${k * 0.0722} 0 ${b}`} result="key" />
          <feComposite in="key" in2="SourceGraphic" operator="in" />
        </filter>
      ))}
    </defs>
  </svg>
);

const LogoCard: React.FC<{ url: string; bg: "light" | "dark" | "ready"; start: number; out: number }> = ({ url, bg, start, out }) => {
  const t = useCurrentFrame() / FPS;
  if (t < start + 0.28 || t >= out) return null;
  const s = kf(t, start + 0.28, start + 1.28, 0, 0.54667, aeEase(0.1, 100));
  return (
    <Abs x={540} y={1248.679} w={1800} h={1800} scale={s}>
      <Img src={url} style={{ width: "100%", height: "100%", objectFit: "contain", ...(bg === "ready" ? {} : { filter: `url(#sz-key-${bg})` }) }} />
    </Abs>
  );
};

const AdCard: React.FC<{ url: string; start: number; out: number }> = ({ url, start, out }) => {
  const t = useCurrentFrame() / FPS;
  if (t < start || t >= out) return null;
  const s = kfs(t, [[start, 0], [start + 0.64, 1.57, aeEase(7.677, 100)], [out - 0.36, 1.57], [out - 0.04, 0, aeEase(100, 0.01)]]);
  if (s <= 0) return null;
  return (
    <Abs x={540} y={1222.186} w={594} h={774} scale={s}>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#fff", clipPath: "inset(0px 2.74px 0px 1.46px round 33.12px)" }}>
        {/* blurred backdrop drawn at 1/8 size and scaled up: looks the same, ~60x less blur work per frame */}
        <div style={{ position: "absolute", width: 594 / 8, height: 774 / 8, left: (594 - 594 / 8) / 2, top: (774 - 774 / 8) / 2, transform: "scale(9.6)" }}>
          <Img src={url} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(6.25px)" }} />
        </div>
        <Img src={url} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
    </Abs>
  );
};

// layers: "all" = the whole video; "base" = only the parts that are the same in every video of this length
// (background, candles, Shomrim logo, hotline, ending); "overlay" = only the customer's parts, on a clear background.
export type Layers = "all" | "base" | "overlay";
export const Zmanim: React.FC<{ job: Job; assets?: AssetConfig; layers?: Layers }> = ({ job, assets, layers = "all" }) => {
  const B = layers !== "overlay", O = layers !== "base";
  setAssetConfig(assets);
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const ready = useFontsReady();
  const TL = useMemo(() => buildTimeline(job), [job]);
  const yt = job.type === "yomtov";
  const E = TL.ending, H = TL.hotline;
  const plateRate = TL.total > 28.3 ? 28.3 / TL.total : 1;
  const nullX = kf(t, 9.96, 10.52, 540, 1327, aeEase(100, 8.434));
  const parshaY = kf(t, 4.24, 4.88, 66.667, -713.58, aeEase(33.333, 100));
  const titleScale = kf(t, 4.24, 4.88, 1, 0, aeEase(33.333, 100));
  const endEase = aeEase(33.333, 75.339);
  const endLabel = has(job.end_label) ? job.end_label! : yt ? "מוצאי יו''ט" : "מוצאי שבת";
  const intro = job.sponsor?.intro_line || job.dedication?.intro_line || `די שומרים פאטראל\nדעם ${yt ? "יום טוב" : "שבת"} איז נתנדב\nגעווארן דורך`;
  const song = job.song && has(job.song.url) ? job.song : null;
  const songVol = (f: number) => {
    const s = f / FPS;
    // music always fades in from silence and fades out to silence (same numbers as compose.mjs)
    const g = Math.min(1, s / FADE_IN, Math.max(0, (TL.total - s) / FADE_OUT));
    return g * (song?.volume ?? 1);
  };

  return (
    <AbsoluteFill style={{ background: B ? "#fff" : "transparent", overflow: "hidden" }}>
      <KeyFilters />
      {B && <OffthreadVideo src={asset("bg_plate.mp4")} muted playbackRate={plateRate} style={{ position: "absolute", inset: 0, width: 1080, height: 1920 }} />}
      {layers === "all" && song && <Audio src={url(song.url)} startFrom={Math.round((song.start || 0) * FPS)} volume={songVol} />}
      {ready && (
        <>
          {B && t < 0.04 && <ShomrimLogo x={540} y={960} scale={1} />}
          {B && t < 0.8 && <ShomrimLogo x={540} y={336} scale={kf(t, 0, 0.52, 0, 1, E_POP)} dark />}
          {B && t >= 0.08 && t < E && <ShomrimLogo x={540} y={336} scale={kf(t, 0.08, 0.6, 0, 1, E_POP)} />}
          {B && t >= 0.32 && t < 11.36 && <Candle x={kfs(t, [[0.32, 1233], [1.08, 901, aeEase(0.01, 100)], [9.88, 901], [10.4, 1319, aeEase(90.587, 4.216)]])} y={1244} />}
          {B && t >= 0.4 && t < 11.36 && <Candle x={kfs(t, [[0.4, 1315], [1.16, 983, aeEase(0.01, 100)], [9.72, 983], [10.24, 1401, aeEase(90.587, 4.216)]])} y={1284} />}
          {O && titleScale > 0 && (
            <div style={{ position: "absolute", inset: 0, transformOrigin: "540px 665.77px", transform: `scale(${titleScale})` }}>
              <AeText text={yt ? "זמנים\nליום\nטוב" : "זמנים\nלשבת\nקודש"} style={S.title} x={540.315} y={818.135} inT={0.56} outT={5} anim={WORDS(0.56, 2)} />
            </div>
          )}
          {O && t < 10.52 && (
            <div style={{ position: "absolute", inset: 0, clipPath: CARD_CLIP }}>
              <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `translate(${nullX}px, 1308px) scale(0.81)` }}>
                <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `translate(2.677px, ${parshaY}px) scale(1.23457)` }}>
                  <AeText text={job.parsha_label ?? (yt ? "" : "פרשת")} style={S.parshaLabel} x={0} y={0} inT={1.56} outT={10.52} anim={WORDS(1.56, 2.48)} />
                  <AeText text={job.parsha || ""} style={S.parshaLabel} x={0} y={80} inT={1.72} outT={10.52} anim={WORDS(1.72, 2.64)} />
                  <AeText text={job.special_shabbos || ""} style={S.special} x={-2.771} y={154} inT={2.4} outT={4.52} anim={LINES(2.4, 3.04)} />
                  <AeText text="זמנים לברוקלין" style={S.brooklyn} x={-2.771} y={164} inT={4.24} outT={10.52} anim={LINES(4.24, 4.88)} />
                </div>
                {t >= 4.64 && <AeText text={job.candle_lighting || ""} style={S.time} x={5.867} y={-102} inT={4.64} outT={10.52} anim={CHARS(4.64, 5.24)} />}
                {t >= 4.64 && <Frame dx={-16.617} dy={-402} trim={kf(t, 4.64, 5.36, 0, 100, aeEase(7.272, 100))} />}
                <AeText text="הדלקת הנרות" style={S.label} x={0} y={-312} inT={4.64} outT={10.52} anim={CHARS(4.64, 5.24)} />
                <AeText text={job.end_time || ""} style={S.time} x={5.867} y={300.568} inT={5.16} outT={10.52} anim={CHARS(5.16, 5.76)} />
                {t >= 5.16 && <Frame dx={-16.617} dy={-7.432} trim={kf(t, 5.16, 5.88, 0, 100, aeEase(7.272, 100))} />}
                <AeText text={endLabel} style={S.label} x={0} y={90.568} inT={5.16} outT={10.52} anim={CHARS(5.16, 5.76)} />
              </div>
            </div>
          )}
          {O && TL.introOut !== null && <AeText text={intro} style={S.intro} x={539.976} y={743.537} inT={10.24} outT={TL.introOut} anim={WORDS(10.24, 11.68)} />}
          {O && TL.cards.map((c) =>
            c.kind === "logo" ? <LogoCard key={c.kind} url={url(job.logo!.url)} bg={job.logo!.bg || "light"} start={c.start} out={c.out} />
              : <NameCard key={c.kind} block={(c.kind === "name" ? job.sponsor : job.dedication)!} start={c.start} out={c.out} />)}
          {O && TL.ads.map((a) => <AdCard key={a.index} url={url(a.url)} start={a.start} out={a.out} />)}
          {B && <AeText text={"24 שעה\nהאטליין"} style={S.hot} x={540} y={838} inT={H} outT={H + 4.8} anim={LINES(H - 0.08, H + 1.36)} />}
          {B && <AeText text={"718\n871\n6666"} style={S.phone} x={540.339} y={1180} inT={H + 0.96} outT={H + 4.8} anim={CHARS(H + 0.96, H + 1.76)} />}
          {B && t >= E && <AbsoluteFill style={{ background: "#fff", opacity: kf(t, E, E + 0.76, 0, 1, endEase) }} />}
          {B && t >= E && <ShomrimLogo x={540} y={kf(t, E, E + 0.76, 336, 960, endEase)} scale={1} />}
          {/* statusvids.com credit removed at the user's request (2026-12-12) */}
        </>
      )}
    </AbsoluteFill>
  );
};
