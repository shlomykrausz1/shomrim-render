import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import { Zmanim } from "../src/Zmanim";
import { Job, NameBlock } from "../src/job";
import { FPS, buildTimeline } from "../src/timeline";
import { api, uploadAd, uploadAudio, uploadLogo } from "./files";
import { Week, WEEKS, niceDate, upcoming } from "./zmanim";

type Song = { name: string; url: string; duration: number };
type Cfg = { assets: string; fonts: Record<string, string>; songs: Song[] };
type Order = { token: string; status: string; job: any; version: number; rendered_version: number | null; video_url: string | null; error: string | null; updated_at: string; progress?: number };

// Live render progress. The server reports steps (3, 12, 18 ... 94); between reports the bar keeps
// creeping forward slowly so it never looks stuck, but never runs more than a little ahead of the truth.
function RenderBar({ target, queued }: { target: number; queued: boolean }) {
  const [shown, setShown] = useState(0);
  const goal = useRef(target); goal.current = target;
  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      setShown((v) => {
        const g = goal.current;
        if (v < g) return Math.min(g, v + Math.max(0.4, (g - v) * 4 * dt * 2) ); // catch up quickly
        return Math.min(Math.min(97, g + 7), v + 0.9 * dt); // creep slowly past the last report
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, []);
  const pct = Math.floor(shown);
  const stage = queued && target < 3 ? "Getting in line…" : pct < 15 ? "Warming up…" : pct < 90 ? "Drawing your video…" : "Finishing touches…";
  return (
    <div className="rbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Video progress">
      <div className="rbar-top"><b>{stage}</b><span className="rbar-pct">{pct}<i>%</i></span></div>
      <div className="rbar-track"><div className="rbar-fill" style={{ width: `${Math.max(2, shown)}%` }}><span className="rbar-glow" /></div></div>
      <small>Usually ready in under a minute. This page updates by itself.</small>
    </div>
  );
}

const q = new URLSearchParams(location.search);
const K = q.get("k") || "7ba2929537a6820173"; // the form key (same one that was in the shared link)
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
  logo: { url: string; bg: "light" | "dark" | "ready" } | null; ad: string;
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

const Card: React.FC<{ title: string; onFocus?: () => void; children: React.ReactNode }> = ({ title, onFocus, children }) => (
  <section className="card" onFocusCapture={onFocus} onPointerDownCapture={onFocus}><h2>{title}</h2>{children}</section>
);

const Upload: React.FC<{ label: string; busy: number | null; url?: string; dark?: boolean; onFile: (f: File) => void; onRemove: () => void }> = ({ label, busy, url, dark, onFile, onRemove }) => (
  <div className="up">
    <label className={"up-btn" + (url ? " has" : "")}>
      <input type="file" accept="image/*,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      {url ? <span className={"thumb" + (dark ? " dark" : "")}><img src={url} alt="" /></span> : <span className="plus">+</span>}
      <span>{busy !== null ? `Uploading ${Math.round(busy * 100)}%` : url ? `Change ${label}` : `Upload ${label}`}</span>
    </label>
    {url && <button type="button" className="x" aria-label={"Remove " + label} onClick={onRemove}>✕</button>}
  </div>
);

const Select: React.FC<{ label: string; value: string; options: { he: string; en: string }[]; onChange: (v: string) => void }> = ({ label, value, options, onChange }) => (
  <label className="sel"><small>{label}</small>
    <select dir="rtl" value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o.en} value={o.he}>{o.he || o.en}</option>)}</select>
  </label>
);

// ---------------- music ----------------
const Music: React.FC<{ cfg: Cfg; f: F; set: (p: Partial<F>) => void; audio: ReturnType<typeof useAudio> }> = ({ cfg, f, set, audio }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const sel = f.song;
  const max = Math.max(0, (sel?.duration || 0) - 10);
  const list = cfg.songs.filter((s) => !search || s.name.toLowerCase().includes(search.toLowerCase()));
  const own = async (file: File) => {
    setErr(""); setBusy(0);
    try { const r = await uploadAudio(file, K, setBusy); set({ song: { name: file.name.replace(/\.[^.]+$/, ""), url: r.url, duration: r.duration, start: 0, own: true } }); setOpen(false); }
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
        <div className="now">
          <button type="button" className={"play" + (audio.playing === "sel" ? " on" : "")} onClick={() => audio.play("sel", sel.url, sel.start)} aria-label="Play">{audio.playing === "sel" ? "❚❚" : "▶"}</button>
          <span className="now-nm">{cleanName(sel.name)}</span>
          <button type="button" className="txt" onClick={() => setOpen(!open)}>{open ? "Done" : "Change"}</button>
        </div>
      )}
      {sel && !open && max > 0 && (
        <label className="range"><span>Starts at <b>{mmss(sel.start)}</b></span>
          <input type="range" min={0} max={max} step={0.5} value={Math.min(sel.start, max)} onChange={(e) => set({ song: { ...sel, start: Number(e.target.value) } })} onPointerUp={() => audio.play("sel", sel.url, sel.start)} />
        </label>
      )}
      {(open || !sel) && (
        <div className="pick">
          <div className="pick-tools">
            <input type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="txt">Upload own<input type="file" accept="audio/*,.mp3,.m4a,.wav" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) own(x); }} /></label>
          </div>
          {busy !== null && <p className="hint">Uploading {Math.round(busy * 100)}%</p>}
          {err && <p className="err">{err}</p>}
          <div className="songs">
            {list.map((s) => (
              <div key={s.url} className={"song" + (sel?.url === s.url ? " on" : "")}>
                <button type="button" className={"play sm" + (audio.playing === s.url ? " on" : "")} onClick={() => audio.play(s.url, s.url, 0)} aria-label={"Play " + s.name}>{audio.playing === s.url ? "❚❚" : "▶"}</button>
                <button type="button" className="song-nm" onClick={() => { set({ song: { name: s.name, url: s.url, duration: s.duration, start: 0 } }); setOpen(false); audio.stop(); }}>{cleanName(s.name)}</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

// ---------------- live preview (big at the top; small floating one while scrolling on phones) ----------------
type Focus = "week" | "name" | "simcha" | "logo" | "ad" | "music";
const Preview: React.FC<{ job: Job; cfg: Cfg; focus: Focus; onPlay?: () => void }> = ({ job, cfg, focus, onPlay }) => {
  const ref = useRef<PlayerRef>(null);
  const wide = useWide();
  const [big, setBig] = useState(false);
  const TL = useMemo(() => buildTimeline(job), [job]);
  const props = useMemo(() => ({ job, assets: { base: cfg.assets, fonts: cfg.fonts } }), [job, cfg]);
  useEffect(() => { const p = ref.current; if (!p || !onPlay) return; p.addEventListener("play", onPlay); return () => p.removeEventListener("play", onPlay); }, [onPlay]);
  useEffect(() => { // show the part of the video that matches what is being filled in
    const p = ref.current; if (!p || p.isPlaying()) return;
    const card = (k: string) => TL.cards.find((c) => c.kind === k);
    const t = focus === "name" ? (card("name")?.start ?? 6) + 1.4 : focus === "simcha" ? (card("name")?.start ?? 6) + 2.6
      : focus === "logo" ? (card("logo")?.start ?? 6) + 1.2 : focus === "ad" ? (TL.ads[0]?.start ?? 6) + 1.4 : focus === "music" ? 2.6 : 6.4;
    p.seekTo(Math.min(TL.frames - 1, Math.round(t * FPS)));
  }, [focus, TL]);
  useEffect(() => { document.body.style.overflow = big ? "hidden" : ""; }, [big]);
  const close = () => { setBig(false); ref.current?.pause(); };
  const mode = big ? "big" : "inline";
  return (
    <div className="pv-slot">
      {big && <div className="scrim" onClick={close} />}
      <div className="pv-hold"><div className={"pv " + mode}>
        <div className="pv-frame" dir="ltr">
          <Player key={TL.frames} ref={ref} component={Zmanim as any} inputProps={props} durationInFrames={TL.frames} fps={FPS} compositionWidth={1080} compositionHeight={1920}
            style={{ width: "100%", height: "100%" }} controls clickToPlay acknowledgeRemotionLicense />
          {!wide && !big && <button type="button" className="pv-grow" aria-label="Bigger preview" onClick={() => setBig(true)}>⤢</button>}
          {big && <button type="button" className="pv-close" aria-label="Close preview" onClick={close}>✕</button>}
        </div>
      </div></div>
    </div>
  );
};

// ---------------- the order form ----------------
const OrderForm: React.FC<{ cfg: Cfg; initial: F; extraWeek?: Week; token?: string; onSaved: (o: Order) => void; onCancel?: () => void }> = ({ cfg, initial, extraWeek, token, onSaved, onCancel }) => {
  const weeks = useMemo(() => { const u = upcoming(3); return extraWeek && !u.some((w) => w.id === extraWeek.id) ? [extraWeek, ...u] : u; }, [extraWeek]);
  const [f, setF] = useState<F>(() => {
    const s = cfg.songs[0];
    return { ...initial, weekId: initial.weekId || weeks[0]?.id || "", song: initial.song || (s ? { name: s.name, url: s.url, duration: s.duration, start: 0 } : null) };
  });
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
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault(); setErr("");
    if (!week) return setErr("Please choose a Shabbos.");
    if (parts.includes("name") && !f.name.trim()) return setErr("Please type the name.");
    if (parts.includes("simcha") && !simchaText(f)) return setErr("Please type the simcha.");
    if (parts.includes("logo") && !f.logo) return setErr("Please upload the logo.");
    if (parts.includes("ad") && !f.ad) return setErr("Please upload the ad.");
    if (!f.song) return setErr("Please choose a song.");
    if (Object.values(busy).some((v) => v !== null && v !== undefined)) return setErr("Please wait for the upload to finish.");
    setSending(true); audio.stop();
    try { const r = await api({ action: "order_save", k: K, token, job: toJob(f, week), contact: f.contact }); onSaved(r.order); }
    catch (e: any) { setErr("Couldn't send: " + e.message); }
    setSending(false);
  };
  const on = (x: Focus) => () => setFocus(x);

  return (
    <form className="layout" onSubmit={submit} noValidate>
      <aside className="side"><Preview job={job} cfg={cfg} focus={focus} onPlay={audio.stop} /></aside>
      <div className="col">
        {token && <p className="note">Editing your order — saving makes a new video.</p>}

        <Card title="Shabbos" onFocus={on("week")}>
          <div className="list" role="radiogroup">
            {weeks.map((w) => (
              <button key={w.id} type="button" role="radio" aria-checked={w.id === week?.id} className={"opt" + (w.id === week?.id ? " on" : "")} onClick={() => set({ weekId: w.id })}>
                <span className="opt-main">
                  <b className="he" dir="rtl">{w.label ?? (w.type === "shabbos" ? "פרשת" : "")} {w.parsha}</b>
                  <small>{w.date ? niceDate(w.date) : "Your order"}{w.specialEn ? " · " + w.specialEn : ""}</small>
                </span>
                <span className="opt-times">{w.candle} <i>·</i> {w.end}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card title="Sponsor" onFocus={on(parts.includes("name") ? "name" : parts.includes("logo") ? "logo" : parts.includes("ad") ? "ad" : "week")}>
          <div className="pkgs" role="radiogroup">
            {PKGS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={f.pkg === p.id} className={"pkg" + (f.pkg === p.id ? " on" : "")} onClick={() => set({ pkg: p.id })}>{p.title}</button>
            ))}
          </div>

          {parts.includes("name") && (
            <div className="fields" onFocusCapture={on("name")} onPointerDownCapture={on("name")}>
              <input className="he-in" dir="rtl" type="text" value={f.name} placeholder="Name (in Yiddish)" aria-label="Sponsor name" onChange={(e) => set({ name: e.target.value })} />
              <div className="two">
                <Select label="Before name" value={f.title} options={TITLES} onChange={(v) => set({ title: v })} />
                <Select label="After name" value={f.suffix} options={SUFFIXES} onChange={(v) => set({ suffix: v })} />
              </div>
            </div>
          )}
          {parts.includes("simcha") && (
            <div className="fields" onFocusCapture={on("simcha")} onPointerDownCapture={on("simcha")}>
              <label className="sel wide"><small>Simcha</small>
                <select value={f.simcha} onChange={(e) => set({ simcha: e.target.value })}>{SIMCHAS.map((s) => <option key={s.en} value={s.he}>{s.en}</option>)}</select>
              </label>
              {!f.simcha && <input className="he-in" dir="rtl" type="text" value={f.simchaOther} placeholder="Type the simcha" onChange={(e) => set({ simchaOther: e.target.value })} />}
            </div>
          )}
          {(parts.includes("logo") || parts.includes("ad")) && (
            <div className="fields ups">
              {parts.includes("logo") && <div onFocusCapture={on("logo")} onPointerDownCapture={on("logo")}>
                <Upload label="logo" busy={busy.logo ?? null} url={f.logo?.url} dark onFile={(x) => upImage("logo", x)} onRemove={() => set({ logo: null })} />
              </div>}
              {parts.includes("ad") && <div onFocusCapture={on("ad")} onPointerDownCapture={on("ad")}>
                <Upload label="ad" busy={busy.ad ?? null} url={f.ad || undefined} onFile={(x) => upImage("ad", x)} onRemove={() => set({ ad: "" })} />
              </div>}
            </div>
          )}
        </Card>

        <Card title="Music" onFocus={on("music")}>
          <Music cfg={cfg} f={f} set={set} audio={audio} />
        </Card>

        <div className="bar-bottom">
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={sending}>{sending ? "Sending…" : token ? "Save changes" : "Create video"}</button>
          {onCancel && <button type="button" className="txt center" onClick={onCancel}>Cancel</button>}
        </div>
      </div>
    </form>
  );
};

// ---------------- order page ----------------
const OrderPage: React.FC<{ cfg: Cfg | null; token: string }> = ({ cfg, token }) => {
  const [o, setO] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const file = useRef<File | null>(null);
  const [fileReady, setFileReady] = useState(false);
  const [filePct, setFilePct] = useState(0);
  const vurl = o?.status === "done" ? o.video_url : null;
  useEffect(() => { // fetch the finished video ahead of time so sharing opens instantly
    file.current = null; if (!vurl) return;
    setFileReady(false); setFilePct(0);
    (async () => { // download the finished video once, showing progress on the button
      const r = await fetch(vurl); const total = Number(r.headers.get("content-length")) || 0;
      const rd = r.body!.getReader(); const parts: Uint8Array[] = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) setFilePct(Math.round((got / total) * 100)); }
      file.current = new File(parts as BlobPart[], "shabbos-zmanim.mp4", { type: "video/mp4" }); setFileReady(true);
    })().catch(() => setFileReady(true));
  }, [vurl]);
  const load = () => api({ action: "order_get", token }).then((r) => setO(r.order)).catch(() => setMissing(true));
  useEffect(() => { load(); const t = setInterval(load, 2000); return () => clearInterval(t); }, [token]); // check often: a video takes ~40 s
  if (missing) return <div className="narrow"><div className="card"><h2>Order not found</h2><p className="hint">This link isn't valid.</p></div></div>;
  if (!o) return <div className="narrow"><div className="card"><p className="hint">Loading…</p></div></div>;
  if (editing && cfg) { const { f, week } = fromJob(o.job); return <OrderForm cfg={cfg} initial={f} extraWeek={week} token={token} onSaved={(n) => { setO(n); setEditing(false); scrollTo(0, 0); }} onCancel={() => setEditing(false)} />; }
  const working = o.status === "queued" || o.status === "rendering";
  const waShare = async () => {
    const url = o.video_url!;
    try { // phones: share the video file itself -> pick WhatsApp -> pick the group or person
      if (file.current && (navigator as any).canShare?.({ files: [file.current] })) { await (navigator as any).share({ files: [file.current] }); return; }
    } catch (e: any) { if (e?.name === "AbortError") return; }
    // no file sharing here (computer browsers): save the video instead of sending a bare link
    const a = document.createElement("a"); a.href = url + "?download=shabbos-zmanim.mp4"; a.download = "shabbos-zmanim.mp4"; document.body.appendChild(a); a.click(); a.remove();
  };
  const share = async () => {
    try { if ((navigator as any).share) await (navigator as any).share({ url: location.href, title: "Shabbos Zmanim video" }); else { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } } catch { }
  };
  const ready = o.status === "done" && o.video_url;
  return (
    <div className="narrow">
      <div className="card order">
        {ready ? <button type="button" className="btn wa" onClick={waShare} disabled={!fileReady}><svg viewBox="0 0 24 24" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 1.9 1.1.9 2 1.2 2.3 1.4.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.7-.2 1.3z"/></svg>{fileReady ? "Share on WhatsApp" : `Getting the video ready… ${filePct}%`}</button>
          : working ? <RenderBar target={o.status === "rendering" ? Math.max(3, o.progress || 0) : 0} queued={o.status === "queued"} />
            : <div className="wait bad"><div><b>Something went wrong</b><small>Tap Edit and save again, or contact us.</small></div></div>}
        {o.video_url && <>
          {working && <p className="hint">Below is the previous video; the new one is on its way.</p>}
          {working && <a className="btn ghost" href={o.video_url + "?download=shomrim-zmanim.mp4"} download>Download previous video</a>}
          <video className="final" src={o.video_url} controls playsInline preload="metadata" />
        </>}
        <div className="links">
          {cfg && <button type="button" className="txt" onClick={() => setEditing(true)}>Edit</button>}
          <button type="button" className="txt" onClick={share}>{copied ? "Link copied" : "Share link"}</button>
          {ready && <a className="txt" href={o.video_url + "?download=shabbos-zmanim.mp4"} download>Download</a>}
          <a className="txt" href={location.pathname}>New order</a>
        </div>
      </div>
      {!o.video_url && cfg && <div className="card"><h2>Preview</h2><Preview job={o.job} cfg={cfg} focus="week" /></div>}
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
      <header className="top">{cfg && <img src={cfg.assets + "shomrim_logo.png"} alt="" />}<h1>Shabbos Zmanim Video</h1></header>
      <main>
        {token ? <OrderPage cfg={cfg} token={token} />
          : bad ? <div className="narrow"><div className="card"><h2>This link isn't valid</h2></div></div>
            : !first ? <div className="narrow"><div className="card"><h2>No upcoming dates</h2><p className="hint">The zmanim calendar needs updating.</p></div></div>
              : !cfg ? <div className="narrow"><div className="card"><p className="hint">Loading…</p></div></div>
                : <OrderForm cfg={cfg} initial={EMPTY(first.id)} onSaved={saved} />}
      </main>
    </>
  );
};
