import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import { Zmanim } from "../src/Zmanim";
import { Job, NameBlock } from "../src/job";
import { FPS, buildTimeline } from "../src/timeline";
import { api, uploadAd, uploadAudio, uploadLogo } from "./files";
import { Week, WEEKS, niceDate, upcoming } from "./zmanim";

type Song = { name: string; url: string; duration: number };
type Cfg = { assets: string; fonts: Record<string, string>; songs: Song[] };
type Order = { token: string; status: string; job: any; version: number; rendered_version: number | null; video_url: string | null; error: string | null; updated_at: string };

const q = new URLSearchParams(location.search);
const K = q.get("k") || "";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const cleanName = (n: string) => n.replace(/\s[A-Za-z0-9_-]{11}(\s\d+)*$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
const useWide = () => {
  const m = useMemo(() => matchMedia("(min-width: 900px)"), []);
  const [w, setW] = useState(m.matches);
  useEffect(() => { const f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, [m]);
  return w;
};

// ---------------- packages ----------------
type Part = "name" | "simcha" | "logo" | "ad";
type PkgId = "none" | "logo_ad" | "name_logo" | "name_simcha_ad" | "name_ad" | "name_simcha";
const PKGS: { id: PkgId; title: string; parts: Part[] }[] = [
  { id: "none", title: "No sponsor", parts: [] },
  { id: "logo_ad", title: "Logo + Ad", parts: ["logo", "ad"] },
  { id: "name_logo", title: "Name + Logo", parts: ["name", "logo"] },
  { id: "name_simcha_ad", title: "Name + Simcha + Ad", parts: ["name", "simcha", "ad"] },
  { id: "name_ad", title: "Name + Ad", parts: ["name", "ad"] },
  { id: "name_simcha", title: "Name + Simcha", parts: ["name", "simcha"] },
];
const pkgOf = (id: PkgId) => PKGS.find((p) => p.id === id)!;

const TITLES = [{ he: "הרה”ח ר’", en: "HaRav HaChassid R'" }, { he: "ר’", en: "R'" }, { he: "הרב", en: "HaRav" }, { he: "", en: "None" }];
const SUFFIXES = [{ he: "הי”ו", en: "Hy\"v" }, { he: "שליט”א", en: "Shlita" }, { he: "", en: "None" }];
const SIMCHAS = [
  { he: "הולדת בנו", en: "Birth of a son" }, { he: "הולדת בתו", en: "Birth of a daughter" },
  { he: "בר מצוה בנו", en: "Bar Mitzvah" }, { he: "אירוסי בנו", en: "Engagement (son)" },
  { he: "אירוסי בתו", en: "Engagement (daughter)" }, { he: "נישואי בנו", en: "Wedding (son)" },
  { he: "נישואי בתו", en: "Wedding (daughter)" }, { he: "", en: "Other…" },
];

// ---------------- form state ----------------
type F = {
  weekId: string; pkg: PkgId;
  title: string; name: string; suffix: string; simcha: string; simchaOther: string;
  logo: { url: string; bg: "light" | "dark" } | null; ad: string;
  song: { name: string; url: string; duration: number; start: number; own?: boolean } | null;
  contact: string;
};
const EMPTY = (weekId: string): F => ({
  weekId, pkg: "none", title: TITLES[0].he, name: "", suffix: SUFFIXES[0].he, simcha: SIMCHAS[0].he, simchaOther: "",
  logo: null, ad: "", song: null, contact: "",
});
const simchaText = (f: F) => (f.simcha || f.simchaOther).trim();

function toJob(f: F, week: Week, preview = false): Job & { song?: any } {
  const parts = pkgOf(f.pkg).parts;
  const name = f.name.trim() || (preview ? "שם הנדבן" : "");
  const sp: NameBlock | null = parts.includes("name") && name ? {
    title: f.title, name, suffix: f.suffix,
    ...(parts.includes("simcha") && (simchaText(f) || preview) ? { simcha: { line1: "לרגל שמחת", big_line: simchaText(f) || "…", line2: "למזל טוב" } } : {}),
  } : null;
  return {
    type: week.type, parsha: week.parsha, ...(week.label !== undefined ? { parsha_label: week.label } : {}), special_shabbos: week.special || "", candle_lighting: week.candle, end_time: week.end, end_label: week.endLabel || "",
    sponsor: sp, dedication: null,
    logo: parts.includes("logo") ? f.logo : null,
    ads: parts.includes("ad") && f.ad ? [f.ad] : [],
    song: f.song ? { url: f.song.url, start: f.song.start, volume: 1, name: f.song.name } : null,
  };
}
// an existing order back into the form
function fromJob(j: any): { f: F; week: Week } {
  const known = WEEKS.find((w) => w.parsha === j.parsha && w.candle === j.candle_lighting);
  const week: Week = known || { id: "order", date: "", type: j.type === "yomtov" ? "yomtov" : "shabbos", parsha: j.parsha || "", ...(typeof j.parsha_label === "string" ? { label: j.parsha_label } : {}), en: j.parsha || "", special: j.special_shabbos || "", candle: j.candle_lighting || "", end: j.end_time || "", endLabel: j.end_label || "" };
  const f = EMPTY(week.id);
  const s = j.sponsor, sim = s?.simcha?.big_line || "", logo = !!j.logo, ad = !!(j.ads && j.ads.length);
  f.pkg = s ? (sim ? (ad ? "name_simcha_ad" : "name_simcha") : logo ? "name_logo" : ad ? "name_ad" : "name_ad") : logo && ad ? "logo_ad" : "none";
  if (s) { f.title = s.title || ""; f.name = s.name || ""; f.suffix = s.suffix || ""; }
  if (sim) { if (SIMCHAS.some((x) => x.he === sim)) f.simcha = sim; else { f.simcha = ""; f.simchaOther = sim; } }
  f.logo = j.logo || null; f.ad = (j.ads && j.ads[0]) || "";
  if (j.song) f.song = { name: j.song.name || "", url: j.song.url, duration: 0, start: j.song.start || 0, own: j.song.url.includes("/cloud-uploads/") };
  f.contact = "";
  return { f, week };
}

// ---------------- small pieces ----------------
const Ic: Record<string, React.ReactNode> = {
  name: <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>,
  logo: <svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z" /></svg>,
  ad: <svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>,
  simcha: <svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></svg>,
  up: <svg viewBox="0 0 24 24"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>,
  none: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
};

function useAudio() {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const stopAt = useRef(0);
  useEffect(() => {
    const a = new Audio(); ref.current = a;
    a.addEventListener("timeupdate", () => { if (stopAt.current && a.currentTime >= stopAt.current) a.pause(); });
    a.addEventListener("pause", () => setPlaying(null));
    return () => { a.pause(); };
  }, []);
  const play = (id: string, url: string, from: number, len = 20) => {
    const a = ref.current!;
    if (playing === id) { a.pause(); return; }
    a.pause();
    if (a.src !== url) a.src = url;
    const go = () => { a.currentTime = from; stopAt.current = from + len; a.play().then(() => setPlaying(id)).catch(() => {}); };
    if (a.readyState >= 1 && a.src === url) go(); else { a.addEventListener("loadedmetadata", go, { once: true }); a.load(); }
  };
  return { play, stop: () => ref.current?.pause(), playing };
}

const Drop: React.FC<{ label: string; hint: string; busy: number | null; url?: string; onFile: (f: File) => void; onRemove: () => void; dark?: boolean; children?: React.ReactNode }> =
  ({ label, hint, busy, url, onFile, onRemove, dark, children }) => (
    <div className="drop-wrap">
      <label className={"drop" + (url ? " has" : "")}>
        <input type="file" accept="image/*,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
        {url ? <span className={"thumb" + (dark ? " dark" : "")}><img src={url} alt="" /></span> : <span className="drop-ic">{Ic.up}</span>}
        <span className="drop-txt"><b>{url ? "Replace " + label.toLowerCase() : "Upload " + label.toLowerCase()}</b><small>{busy !== null ? `Uploading… ${Math.round(busy * 100)}%` : url ? "Tap to choose a different file" : hint}</small></span>
        {busy !== null && <span className="bar"><i style={{ width: `${Math.round(busy * 100)}%` }} /></span>}
      </label>
      {url && <div className="drop-foot">{children}<button type="button" className="link" onClick={onRemove}>Remove</button></div>}
    </div>
  );

const Chips: React.FC<{ value: string; options: { he: string; en: string }[]; onChange: (v: string) => void; showHe?: boolean }> = ({ value, options, onChange, showHe }) => (
  <div className="chips">
    {options.map((o) => (
      <button key={o.en} type="button" className={"chip" + (value === o.he ? " on" : "")} aria-pressed={value === o.he} onClick={() => onChange(o.he)}>
        {showHe && o.he ? <span className="he" dir="rtl">{o.he}</span> : o.en}
      </button>
    ))}
  </div>
);

// ---------------- song picker ----------------
const SongPicker: React.FC<{ cfg: Cfg; f: F; set: (p: Partial<F>) => void; audio: ReturnType<typeof useAudio> }> = ({ cfg, f, set, audio }) => {
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const list = cfg.songs.filter((s) => !search || s.name.toLowerCase().includes(search.toLowerCase()));
  const sel = f.song;
  const max = Math.max(0, (sel?.duration || 0) - 10);
  const own = async (file: File) => {
    setErr(""); setBusy(0);
    try { const r = await uploadAudio(file, K, setBusy); set({ song: { name: file.name.replace(/\.[^.]+$/, ""), url: r.url, duration: r.duration, start: 0, own: true } }); }
    catch (e: any) { setErr("Upload failed: " + e.message); }
    setBusy(null);
  };
  useEffect(() => { // editing an old order: find the song length
    if (sel && !sel.duration) {
      const lib = cfg.songs.find((s) => s.url === sel.url);
      if (lib) set({ song: { ...sel, duration: lib.duration } });
      else { const a = new Audio(); a.preload = "metadata"; a.onloadedmetadata = () => set({ song: { ...sel, duration: a.duration || 0 } }); a.src = sel.url; }
    }
  }, [sel?.url]);
  return (
    <>
      {sel && (
        <div className="chosen">
          <div className="chosen-top">
            <button type="button" className={"play" + (audio.playing === "sel" ? " on" : "")} onClick={() => audio.play("sel", sel.url, sel.start)} aria-label="Play">{audio.playing === "sel" ? "❚❚" : "▶"}</button>
            <div className="chosen-nm"><small>{sel.own ? "Your song" : "Selected song"}</small><b>{cleanName(sel.name)}</b></div>
          </div>
          <div className="start">
            <div className="start-top"><span>Start from</span><b>{mmss(sel.start)}</b></div>
            <input type="range" min={0} max={max || 0} step={0.5} value={Math.min(sel.start, max)} disabled={!max} aria-label="Song start point"
              onChange={(e) => set({ song: { ...sel, start: Number(e.target.value) } })} onPointerUp={() => audio.play("sel", sel.url, sel.start)} />
            <div className="nudge">
              {[-5, -1, 1, 5].map((d) => <button key={d} type="button" onClick={() => { const s = Math.max(0, Math.min(max, sel.start + d)); set({ song: { ...sel, start: s } }); audio.play("sel", sel.url, s); }}>{d > 0 ? "+" + d : "−" + -d}s</button>)}
            </div>
          </div>
        </div>
      )}
      <div className="song-tools">
        <input type="search" placeholder="Search songs…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="btn ghost sm">Upload your own<input type="file" accept="audio/*,.mp3,.m4a,.wav" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) own(x); }} /></label>
      </div>
      {busy !== null && <div className="bar line"><i style={{ width: `${Math.round(busy * 100)}%` }} /></div>}
      {err && <p className="err">{err}</p>}
      <div className="songs">
        {list.map((s) => {
          const on = sel?.url === s.url;
          return (
            <div key={s.url} className={"song" + (on ? " sel" : "")}>
              <button type="button" className={"play sm" + (audio.playing === s.url ? " on" : "")} onClick={() => audio.play(s.url, s.url, on ? sel!.start : 0)} aria-label={"Play " + s.name}>{audio.playing === s.url ? "❚❚" : "▶"}</button>
              <button type="button" className="song-nm" onClick={() => set({ song: { name: s.name, url: s.url, duration: s.duration, start: 0 } })}>
                <span>{cleanName(s.name)}</span><small>{mmss(s.duration)}</small>
              </button>
              <span className={"tick" + (on ? " on" : "")} aria-hidden>✓</span>
            </div>
          );
        })}
        {!list.length && <p className="hint pad">No songs match “{search}”.</p>}
      </div>
    </>
  );
};

// ---------------- live preview (one player: big at the top, small floating one while scrolling on phones) ----------------
type Focus = "week" | "name" | "simcha" | "logo" | "ad" | "music";
const Preview: React.FC<{ job: Job; cfg: Cfg; focus: Focus; onPlay?: () => void }> = ({ job, cfg, focus, onPlay }) => {
  const ref = useRef<PlayerRef>(null);
  const slot = useRef<HTMLDivElement>(null);
  const wide = useWide();
  const [pip, setPip] = useState(false);
  const [big, setBig] = useState(false);
  const TL = useMemo(() => buildTimeline(job), [job]);
  const props = useMemo(() => ({ job, assets: { base: cfg.assets, fonts: cfg.fonts } }), [job, cfg]);
  useEffect(() => {
    if (wide || !slot.current) { setPip(false); return; }
    const io = new IntersectionObserver(([e]) => setPip(e.intersectionRatio < 0.25), { threshold: [0, 0.25, 0.5] });
    io.observe(slot.current); return () => io.disconnect();
  }, [wide]);
  useEffect(() => { const p = ref.current; if (!p || !onPlay) return; p.addEventListener("play", onPlay); return () => p.removeEventListener("play", onPlay); }, [onPlay]);
  // jump to the part of the video that matches what is being filled in
  useEffect(() => {
    const p = ref.current; if (!p || p.isPlaying()) return;
    const card = (k: string) => TL.cards.find((c) => c.kind === k);
    const t = focus === "name" ? (card("name")?.start ?? 6) + 1.4 : focus === "simcha" ? (card("name")?.start ?? 6) + 2.6
      : focus === "logo" ? (card("logo")?.start ?? 6) + 1.2 : focus === "ad" ? (TL.ads[0]?.start ?? 6) + 1.4 : focus === "music" ? 2.6 : 6.4;
    p.seekTo(Math.min(TL.frames - 1, Math.round(t * FPS)));
  }, [focus, TL]);
  useEffect(() => { document.body.style.overflow = big ? "hidden" : ""; }, [big]);
  const mode = big ? "big" : pip ? "pip" : "inline";
  return (
    <div className="pv-slot">
      {big && <div className="scrim" onClick={() => { setBig(false); ref.current?.pause(); }} />}
      <div className="pv-hold" ref={slot}><div className={"pv " + mode}>
        <div className="pv-frame" dir="ltr">
          <Player ref={ref} component={Zmanim as any} inputProps={props} durationInFrames={TL.frames} fps={FPS} compositionWidth={1080} compositionHeight={1920}
            style={{ width: "100%", height: "100%" }} controls={mode !== "pip"} clickToPlay={mode !== "pip"} acknowledgeRemotionLicense />
          {mode === "pip" && <button type="button" className="pv-tap" aria-label="Open preview" onClick={() => { setBig(true); setTimeout(() => ref.current?.play(), 50); }}><span>▶</span></button>}
          {big && <button type="button" className="pv-close" aria-label="Close preview" onClick={() => { setBig(false); ref.current?.pause(); }}>✕</button>}
        </div>
      </div></div>
      <p className="pv-cap"><span className="live" />Live preview · {mmss(TL.frames / FPS)}</p>
    </div>
  );
};

// ---------------- the order form ----------------
const Step: React.FC<{ n: number; title: string; sub?: string; done?: boolean; onFocus: () => void; children: React.ReactNode }> = ({ n, title, sub, done, onFocus, children }) => (
  <section className="step" onFocusCapture={onFocus} onPointerDownCapture={onFocus}>
    <header className="step-h"><span className={"num" + (done ? " done" : "")}>{done ? "✓" : n}</span><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div></header>
    {children}
  </section>
);

const OrderForm: React.FC<{ cfg: Cfg; initial: F; extraWeek?: Week; token?: string; onSaved: (o: Order) => void; onCancel?: () => void }> = ({ cfg, initial, extraWeek, token, onSaved, onCancel }) => {
  const weeks = useMemo(() => { const u = upcoming(3); return extraWeek && !u.some((w) => w.id === extraWeek.id) ? [extraWeek, ...u] : u; }, [extraWeek]);
  const [f, setF] = useState<F>(() => ({ ...initial, weekId: initial.weekId || weeks[0]?.id || "" }));
  const set = (p: Partial<F>) => setF((o) => ({ ...o, ...p }));
  const week = weeks.find((w) => w.id === f.weekId) || weeks[0];
  const parts = pkgOf(f.pkg).parts;
  const [job, setJob] = useState(() => toJob(f, week, true));
  useEffect(() => { const t = setTimeout(() => setJob(toJob(f, week, true)), 350); return () => clearTimeout(t); }, [f, week]);
  const [busy, setBusy] = useState<Record<string, number | null>>({});
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [focus, setFocus] = useState<Focus>("week");
  const audio = useAudio();

  const upImage = async (slot: "logo" | "ad", file: File) => {
    setErr(""); setBusy((b) => ({ ...b, [slot]: 0 }));
    const onP = (p: number) => setBusy((b) => ({ ...b, [slot]: p }));
    try {
      if (slot === "logo") set({ logo: await uploadLogo(file, K, onP) });
      else set({ ad: (await uploadAd(file, K, onP)).url });
    } catch (e: any) { setErr("That file didn't upload: " + e.message); }
    setBusy((b) => ({ ...b, [slot]: null }));
  };
  const detailsDone = (!parts.includes("name") || !!f.name.trim()) && (!parts.includes("simcha") || !!simchaText(f))
    && (!parts.includes("logo") || !!f.logo) && (!parts.includes("ad") || !!f.ad);
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault(); setErr("");
    if (!week) return setErr("Please choose a Shabbos.");
    if (parts.includes("name") && !f.name.trim()) return setErr("Please type the sponsor's name.");
    if (parts.includes("simcha") && !simchaText(f)) return setErr("Please choose or type the simcha.");
    if (parts.includes("logo") && !f.logo) return setErr("Please upload the logo.");
    if (parts.includes("ad") && !f.ad) return setErr("Please upload the ad.");
    if (!f.song) return setErr("Please choose a song.");
    if (Object.values(busy).some((v) => v !== null && v !== undefined)) return setErr("Please wait for the upload to finish.");
    setSending(true); audio.stop();
    try { const r = await api({ action: "order_save", k: K, token, job: toJob(f, week), contact: f.contact }); onSaved(r.order); }
    catch (e: any) { setErr("Couldn't send: " + e.message); }
    setSending(false);
  };

  return (
    <form className="layout" onSubmit={submit} noValidate>
      <aside className="side"><Preview job={job} cfg={cfg} focus={focus} onPlay={audio.stop} /></aside>
      <div className="col">
        {token && <div className="note">You're editing an order. When you save, a new video is made.</div>}

        <Step n={1} title="Which Shabbos?" sub="Times are filled in for you from the Boro Park luach." done={!!week} onFocus={() => setFocus("week")}>
          <div className="weeks" role="radiogroup">
            {weeks.map((w) => (
              <button key={w.id} type="button" role="radio" aria-checked={w.id === week?.id} className={"week" + (w.id === week?.id ? " on" : "")} onClick={() => set({ weekId: w.id })}>
                <span className="wk-top"><span className="wk-when">{w.id === "order" ? "Your order" : w.id === upcoming(1)[0]?.id ? "Coming up" : ""}</span>{w.type === "yomtov" && <span className="tag">Yom Tov</span>}</span>
                <span className="wk-he">{w.label ?? (w.type === "shabbos" ? "פרשת" : "")} {w.parsha}</span>
                <span className="wk-en">{w.en}{w.date ? " · " + niceDate(w.date) : ""}</span>
                {w.specialEn && <span className="wk-sp">{w.specialEn}</span>}
                <span className="wk-times"><span><small>Candles</small>{w.candle}</span><span><small>{w.endLabel ? "Motzei Shabbos" : w.type === "yomtov" ? "Yom Tov ends" : "Shabbos ends"}</small>{w.end}</span></span>
              </button>
            ))}
          </div>
        </Step>

        <Step n={2} title="Choose a package" done onFocus={() => setFocus(parts.includes("name") ? "name" : parts.includes("logo") ? "logo" : parts.includes("ad") ? "ad" : "week")}>
          <div className="pkgs" role="radiogroup">
            {PKGS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={f.pkg === p.id} className={"pkg" + (f.pkg === p.id ? " on" : "")} onClick={() => set({ pkg: p.id })}>
                <span className="pkg-ics">{(p.parts.length ? p.parts : ["none"]).map((x) => <i key={x}>{Ic[x]}</i>)}</span>
                <b>{p.title}</b>
                <small>{p.parts.length ? p.parts.map((x) => ({ name: "Sponsor name", simcha: "simcha", logo: "logo", ad: "full-screen ad" } as any)[x]).join(" · ") : "Zmanim only"}</small>
              </button>
            ))}
          </div>
        </Step>

        {parts.length > 0 && (
          <Step n={3} title="Sponsor details" done={detailsDone} onFocus={() => {}}>
            {parts.includes("name") && (
              <div className="grp" onFocusCapture={() => setFocus("name")} onPointerDownCapture={() => setFocus("name")}>
                <label className="lbl">Title</label>
                <Chips value={f.title} options={TITLES} onChange={(v) => set({ title: v })} showHe />
                <label className="lbl" htmlFor="nm">Name <span className="opt">in Yiddish / Hebrew, as it should appear</span></label>
                <input id="nm" className="he-in" dir="rtl" type="text" value={f.name} placeholder="חיים ברוך בלומענבערג" onChange={(e) => set({ name: e.target.value })} />
                <label className="lbl">After the name</label>
                <Chips value={f.suffix} options={SUFFIXES} onChange={(v) => set({ suffix: v })} showHe />
              </div>
            )}
            {parts.includes("simcha") && (
              <div className="grp" onFocusCapture={() => setFocus("simcha")} onPointerDownCapture={() => setFocus("simcha")}>
                <label className="lbl">The simcha</label>
                <div className="chips">
                  {SIMCHAS.map((s) => <button key={s.en} type="button" className={"chip" + (f.simcha === s.he ? " on" : "")} aria-pressed={f.simcha === s.he} onClick={() => set({ simcha: s.he })}>{s.en}</button>)}
                </div>
                {!f.simcha && <input className="he-in" dir="rtl" type="text" value={f.simchaOther} placeholder="למשל: הכנסת ספר תורה" onChange={(e) => set({ simchaOther: e.target.value })} autoFocus />}
                <p className="hint">Shows as: <span className="he" dir="rtl">לרגל שמחת · {simchaText(f) || "…"} · למזל טוב</span></p>
              </div>
            )}
            {parts.includes("logo") && (
              <div className="grp" onFocusCapture={() => setFocus("logo")} onPointerDownCapture={() => setFocus("logo")}>
                <label className="lbl">Logo</label>
                <Drop label="Logo" hint="PNG, JPG or PDF · background is removed, logo turns white" busy={busy.logo ?? null} url={f.logo?.url} dark={f.logo?.bg === "dark"}
                  onFile={(x) => upImage("logo", x)} onRemove={() => set({ logo: null })}>
                  {f.logo && <label className="mini"><input type="checkbox" checked={f.logo.bg === "dark"} onChange={(e) => set({ logo: { ...f.logo!, bg: e.target.checked ? "dark" : "light" } })} /> Logo has a dark background</label>}
                </Drop>
              </div>
            )}
            {parts.includes("ad") && (
              <div className="grp" onFocusCapture={() => setFocus("ad")} onPointerDownCapture={() => setFocus("ad")}>
                <label className="lbl">Ad</label>
                <Drop label="Ad" hint="JPG, PNG or PDF · shows full screen for 5 seconds" busy={busy.ad ?? null} url={f.ad || undefined}
                  onFile={(x) => upImage("ad", x)} onRemove={() => set({ ad: "" })} />
              </div>
            )}
          </Step>
        )}

        <Step n={parts.length ? 4 : 3} title="Pick the music" sub="Tap ▶ to listen. Choose where the song starts." done={!!f.song} onFocus={() => setFocus("music")}>
          <SongPicker cfg={cfg} f={f} set={set} audio={audio} />
        </Step>

        <Step n={parts.length ? 5 : 4} title="Your details" sub="So we can reach you if needed (optional)." done={!!f.contact.trim()} onFocus={() => {}}>
          <input type="text" autoComplete="name" value={f.contact} placeholder="Name and phone number" onChange={(e) => set({ contact: e.target.value })} />
        </Step>

        <div className="submit-bar">
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={sending}>{sending ? "Sending…" : token ? "Save & make the new video" : "Create my video"}</button>
          {onCancel && <button type="button" className="link center" onClick={onCancel}>Cancel editing</button>}
        </div>
      </div>
    </form>
  );
};

// ---------------- order page ----------------
const STATUS: Record<string, [string, string]> = {
  queued: ["In line", "Your video is waiting to be made. You can close this page and come back to this link."],
  rendering: ["Making your video…", "This takes about a minute."],
  done: ["Ready", "Your video is ready to download and share."],
  error: ["Something went wrong", "Please tap Edit and send it again, or contact us."],
};
const OrderPage: React.FC<{ cfg: Cfg | null; token: string }> = ({ cfg, token }) => {
  const [o, setO] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = () => api({ action: "order_get", token }).then((r) => setO(r.order)).catch(() => setMissing(true));
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [token]);
  if (missing) return <div className="narrow"><div className="step"><h2>Order not found</h2><p className="hint">This link isn't valid.</p></div></div>;
  if (!o) return <div className="narrow"><div className="step"><p className="hint">Loading…</p></div></div>;
  if (editing && cfg) { const { f, week } = fromJob(o.job); return <OrderForm cfg={cfg} initial={f} extraWeek={week} token={token} onSaved={(n) => { setO(n); setEditing(false); scrollTo(0, 0); }} onCancel={() => setEditing(false)} />; }
  const working = o.status === "queued" || o.status === "rendering";
  const j = o.job || {};
  const [st, msg] = STATUS[o.status] || [o.status, ""];
  const share = async () => {
    try { if ((navigator as any).share) await (navigator as any).share({ url: location.href, title: "Shabbos Zmanim video" }); else { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } } catch { }
  };
  return (
    <div className="narrow">
      <div className="step order">
        <span className={"status st-" + o.status}>{working && <span className="spin" />}{st}</span>
        <h2 className="he big">{j.parsha_label ?? (j.type === "yomtov" ? "" : "פרשת")} {j.parsha}</h2>
        <p className="hint">{msg}</p>
        {o.video_url && (
          <>
            {working && o.rendered_version && <p className="hint">This is the previous video — the new one is being made.</p>}
            <video className="final" src={o.video_url} controls playsInline preload="metadata" />
            <a className="btn primary" href={o.video_url + "?download=shomrim-zmanim.mp4"} download>Download video</a>
          </>
        )}
        <div className="facts">
          <span><small>Candles</small>{j.candle_lighting}</span><span><small>Ends</small>{j.end_time}</span>
          {j.sponsor && <span className="wide"><small>Sponsor</small><b className="he" dir="rtl">{j.sponsor.name}</b></span>}
          {j.song && <span className="wide"><small>Song</small>{cleanName(j.song.name || "")} · from {mmss(j.song.start || 0)}</span>}
        </div>
        <div className="row2">
          {cfg && <button type="button" className="btn ghost" onClick={() => setEditing(true)}>Edit order</button>}
          <button type="button" className="btn ghost" onClick={share}>{copied ? "Link copied ✓" : "Save / share link"}</button>
        </div>
        <p className="hint center">Keep this link to come back, download or make changes.</p>
        <a className="link center" href={"?k=" + encodeURIComponent(K)}>+ Start a new order</a>
      </div>
      {!o.video_url && cfg && <div className="step"><h2>Preview</h2><Preview job={o.job} cfg={cfg} focus="week" /></div>}
    </div>
  );
};

export const App: React.FC = () => {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [bad, setBad] = useState(false);
  const [token, setToken] = useState(q.get("o") || "");
  useEffect(() => { api({ action: "config", k: K }).then(setCfg).catch(() => setBad(true)); }, []);
  const saved = (o: Order) => {
    const u = new URL(location.href); u.searchParams.set("o", o.token); history.pushState(null, "", u); setToken(o.token); scrollTo(0, 0);
  };
  const first = upcoming(1)[0];
  return (
    <>
      <header className="top">
        {cfg && <img className="brand" src={cfg.assets + "shomrim_logo.png"} alt="" />}
        <div><p className="eyebrow">Boro Park Shomrim</p><h1>Shabbos Zmanim Video</h1></div>
      </header>
      <main>
        {token ? <OrderPage cfg={cfg} token={token} />
          : bad ? <div className="narrow"><div className="step"><h2>This link isn't valid</h2><p className="hint">Please ask for the correct link.</p></div></div>
            : !first ? <div className="narrow"><div className="step"><h2>No upcoming dates</h2><p className="hint">The zmanim calendar needs updating for the new year.</p></div></div>
              : !cfg ? <div className="narrow"><div className="step"><p className="hint">Loading…</p></div></div>
                : <OrderForm cfg={cfg} initial={EMPTY(first.id)} onSaved={saved} />}
      </main>
    </>
  );
};
