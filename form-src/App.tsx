import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import { Zmanim } from "../src/Zmanim";
import { Job, NameBlock } from "../src/job";
import { FPS, buildTimeline } from "../src/timeline";
import { api, uploadAd, uploadAudio, uploadLogo } from "./files";

type Song = { name: string; url: string; duration: number };
type Cfg = { assets: string; fonts: Record<string, string>; songs: Song[] };
type Order = { token: string; status: string; job: any; version: number; rendered_version: number | null; video_url: string | null; error: string | null; updated_at: string };

const q = new URLSearchParams(location.search);
const K = q.get("k") || "";
const STATUS: Record<string, string> = { queued: "ווארט אין ליין…", rendering: "ווערט געמאכט…", done: "גרייט ✓", error: "א פראבלעם" };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const cleanName = (n: string) => n.replace(/\s[A-Za-z0-9-]{11}(\s\d+)*$/, "").replace(/\s+/g, " ").trim();

// ---------------- form state ----------------
type F = {
  yt: boolean; parsha: string; special: string; candle: string; endt: string;
  wName: boolean; nTitle: string; nName: string; nSuffix: string; nSim: boolean; s1: string; s2: string; s3: string; wish: string;
  wDed: boolean; dTitle: string; dName: string; dSuffix: string;
  logo: { url: string; bg: "light" | "dark" } | null; ads: string[];
  song: { name: string; url: string; duration: number; start: number; own?: boolean } | null;
  contact: string;
};
const EMPTY: F = {
  yt: false, parsha: "", special: "", candle: "", endt: "",
  wName: false, nTitle: "הרה”ח ר’", nName: "", nSuffix: "הי”ו", nSim: false, s1: "לרגל שמחת", s2: "", s3: "למזל טוב", wish: "",
  wDed: false, dTitle: "לע”נ", dName: "", dSuffix: "תנצב”ה",
  logo: null, ads: [], song: null, contact: "",
};
function toJob(f: F): Job & { song?: any } {
  const sp: NameBlock | null = f.wName && f.nName.trim() ? {
    title: f.nTitle, name: f.nName, suffix: f.nSuffix,
    ...(f.nSim ? { simcha: { line1: f.s1, big_line: f.s2, line2: f.s3 }, wish: f.wish } : {}),
  } : null;
  const de: NameBlock | null = f.wDed && f.dName.trim() ? { title: f.dTitle, name: f.dName, suffix: f.dSuffix } : null;
  return {
    type: f.yt ? "yomtov" : "shabbos", parsha: f.parsha, special_shabbos: f.special, candle_lighting: f.candle, end_time: f.endt,
    sponsor: sp, dedication: de, logo: f.logo, ads: f.ads,
    song: f.song ? { url: f.song.url, start: f.song.start, volume: 1, name: f.song.name } : null,
  };
}
function fromJob(j: any, contact = ""): F {
  const f: F = { ...EMPTY, contact };
  f.yt = j.type === "yomtov"; f.parsha = j.parsha || ""; f.special = j.special_shabbos || ""; f.candle = j.candle_lighting || ""; f.endt = j.end_time || "";
  if (j.sponsor) {
    f.wName = true; f.nTitle = j.sponsor.title || ""; f.nName = j.sponsor.name || ""; f.nSuffix = j.sponsor.suffix || "";
    if (j.sponsor.simcha) { f.nSim = true; f.s1 = j.sponsor.simcha.line1 || ""; f.s2 = j.sponsor.simcha.big_line || ""; f.s3 = j.sponsor.simcha.line2 || ""; f.wish = j.sponsor.wish || ""; }
  }
  if (j.dedication) { f.wDed = true; f.dTitle = j.dedication.title || ""; f.dName = j.dedication.name || ""; f.dSuffix = j.dedication.suffix || ""; }
  f.logo = j.logo || null; f.ads = j.ads || [];
  if (j.song) f.song = { name: j.song.name || "", url: j.song.url, duration: 0, start: j.song.start || 0, own: j.song.url.includes("/cloud-uploads/") };
  return f;
}

// ---------------- small pieces ----------------
const Field: React.FC<{ label: React.ReactNode; children: React.ReactNode }> = ({ label, children }) => <label className="fld"><span>{label}</span>{children}</label>;

function useAudio() {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const stopAt = useRef(0);
  useEffect(() => {
    const a = new Audio(); ref.current = a;
    const tick = () => { if (stopAt.current && a.currentTime >= stopAt.current) { a.pause(); } };
    a.addEventListener("timeupdate", tick);
    a.addEventListener("pause", () => setPlaying(null));
    return () => { a.pause(); };
  }, []);
  const play = (id: string, url: string, from: number, len = 20) => {
    const a = ref.current!;
    if (playing === id) { a.pause(); return; }
    a.pause();
    if (a.src !== url) a.src = url;
    const go = () => { a.currentTime = from; stopAt.current = from + len; a.play().then(() => setPlaying(id)).catch(() => {}); };
    if (a.readyState >= 1 && a.src === url) go(); else a.addEventListener("loadedmetadata", go, { once: true }), a.load();
  };
  const stop = () => ref.current?.pause();
  return { play, stop, playing };
}

const Upload: React.FC<{ label: string; accept: string; busy: number | null; onFile: (f: File) => void; done?: React.ReactNode }> = ({ label, accept, busy, onFile, done }) => (
  <div className="upl">
    <label className="btn2">{label}<input type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} /></label>
    {busy !== null && <div className="bar"><i style={{ width: `${Math.round(busy * 100)}%` }} /></div>}
    {done}
  </div>
);

// ---------------- song picker with start point ----------------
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
    catch (e: any) { setErr("עס איז נישט אדורך: " + e.message); }
    setBusy(null);
  };
  // after editing an old order the duration is unknown - read it
  useEffect(() => {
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
            <button type="button" className={"play" + (audio.playing === "sel" ? " on" : "")} onClick={() => audio.play("sel", sel.url, sel.start)} aria-label="הערן">{audio.playing === "sel" ? "❚❚" : "▶"}</button>
            <b>{cleanName(sel.name)}</b>{sel.own && <span className="tag">אייגענער</span>}
          </div>
          <Field label={<>אנהייבן פון: <b dir="ltr">{mmss(sel.start)}</b></>}>
            <input type="range" min={0} max={max || 0} step={0.5} value={Math.min(sel.start, max)} disabled={!max}
              onChange={(e) => set({ song: { ...sel, start: Number(e.target.value) } })}
              onPointerUp={() => audio.play("sel", sel.url, sel.start)} />
          </Field>
          <div className="nudge">
            {[-5, -1, 1, 5].map((d) => <button key={d} type="button" className="btn3" onClick={() => { const s = Math.max(0, Math.min(max, sel.start + d)); set({ song: { ...sel, start: s } }); audio.play("sel", sel.url, s); }}>{d > 0 ? "+" + d : d} סעק</button>)}
          </div>
          <p className="hint">שלעפט צו וואו דער ניגון זאל אנהייבן, און הערט זיך צו. דער וידעא הייבט אן פון דארט.</p>
        </div>
      )}
      <Upload label="⬆ ארויפלייגן אייגענעם ניגון" accept="audio/*,.mp3,.m4a,.wav" busy={busy} onFile={own} />
      {err && <p className="err">{err}</p>}
      <input type="search" placeholder="זוכן א ניגון…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="songs">
        {list.map((s) => {
          const on = sel?.url === s.url;
          return (
            <div key={s.url} className={"song" + (on ? " sel" : "")}>
              <button type="button" className={"play" + (audio.playing === s.url ? " on" : "")} onClick={() => audio.play(s.url, s.url, on ? sel!.start : 0)} aria-label={"הערן " + s.name}>{audio.playing === s.url ? "❚❚" : "▶"}</button>
              <span className="nm">{cleanName(s.name)} <small dir="ltr">{mmss(s.duration)}</small></span>
              <button type="button" className="pick" onClick={() => set({ song: { name: s.name, url: s.url, duration: s.duration, start: 0 } })}>{on ? "✓ אויסגעקליבן" : "אויסקלייבן"}</button>
            </div>
          );
        })}
      </div>
    </>
  );
};

// ---------------- live preview ----------------
const Preview: React.FC<{ job: Job; cfg: Cfg; onPlay?: () => void }> = ({ job, cfg, onPlay }) => {
  const ref = useRef<PlayerRef>(null);
  const frames = useMemo(() => buildTimeline(job).frames, [job]);
  const props = useMemo(() => ({ job, assets: { base: cfg.assets, fonts: cfg.fonts } }), [job, cfg]);
  useEffect(() => { const p = ref.current; if (!p || !onPlay) return; p.addEventListener("play", onPlay); return () => p.removeEventListener("play", onPlay); }, [onPlay]);
  return (
    <div className="preview" dir="ltr">
      <Player ref={ref} component={Zmanim as any} inputProps={props} durationInFrames={frames} fps={FPS} compositionWidth={1080} compositionHeight={1920}
        style={{ width: "100%", aspectRatio: "9 / 16", borderRadius: 12, overflow: "hidden", background: "#fff" }} controls clickToPlay acknowledgeRemotionLicense />
      <p className="hint" dir="rtl" style={{ textAlign: "center" }}>{mmss(frames / FPS)} · אזוי וועט דער וידעא אויסזען</p>
    </div>
  );
};

// ---------------- the order form ----------------
const OrderForm: React.FC<{ cfg: Cfg; initial: F; token?: string; onSaved: (o: Order) => void; onCancel?: () => void }> = ({ cfg, initial, token, onSaved, onCancel }) => {
  const [f, setF] = useState<F>(initial);
  const set = (p: Partial<F>) => setF((o) => ({ ...o, ...p }));
  const [job, setJob] = useState(() => toJob(initial));
  useEffect(() => { const t = setTimeout(() => setJob(toJob(f)), 400); return () => clearTimeout(t); }, [f]); // let typing settle
  const [busy, setBusy] = useState<Record<string, number | null>>({});
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const audio = useAudio();
  const pv = useRef<HTMLDivElement>(null);

  const upImage = async (slot: string, file: File) => {
    setErr(""); setBusy((b) => ({ ...b, [slot]: 0 }));
    const onP = (p: number) => setBusy((b) => ({ ...b, [slot]: p }));
    try {
      if (slot === "logo") set({ logo: await uploadLogo(file, K, onP) });
      else { const r = await uploadAd(file, K, onP); setF((o) => { const ads = [...o.ads]; ads[slot === "ad1" ? 0 : 1] = r.url; return { ...o, ads: ads.filter(Boolean) }; }); }
    } catch (e: any) { setErr("די טעקע איז נישט אדורך: " + e.message); }
    setBusy((b) => ({ ...b, [slot]: null }));
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (!f.parsha.trim() || !f.candle.trim() || !f.endt.trim()) return setErr("ביטע פילט אויס פרשה און די צייטן.");
    const t = /^\d{1,2}:\d{2}$/; if (!t.test(f.candle.trim()) || !t.test(f.endt.trim())) return setErr("צייטן ווי 4:15.");
    if (f.wName && !f.nName.trim()) return setErr("ביטע שרייבט דעם נאמען.");
    if (f.wDed && !f.dName.trim()) return setErr("ביטע שרייבט דעם נאמען פון לעילוי נשמת.");
    if (!f.song) return setErr("ביטע קלייבט אויס א ניגון.");
    if (Object.values(busy).some((v) => v !== null && v !== undefined)) return setErr("ווארט ביז די טעקעס זענען ארויפגעלייגט.");
    setSending(true); audio.stop();
    try { const r = await api({ action: "order_save", k: K, token, job: toJob(f), contact: f.contact }); onSaved(r.order); }
    catch (e: any) { setErr("עס איז נישט אדורך: " + e.message); }
    setSending(false);
  };
  const chk = (key: keyof F, label: string) => (
    <label className="chk"><input type="checkbox" checked={!!f[key]} onChange={(e) => set({ [key]: e.target.checked } as any)} /> {label}</label>
  );
  const txt = (key: keyof F, label: React.ReactNode, ph = "", multi = false) => (
    <Field label={label}>{multi
      ? <textarea rows={3} value={f[key] as string} placeholder={ph} onChange={(e) => set({ [key]: e.target.value } as any)} />
      : <input type="text" value={f[key] as string} placeholder={ph} onChange={(e) => set({ [key]: e.target.value } as any)} />}</Field>
  );

  return (
    <form className="layout" onSubmit={submit} noValidate>
      <div className="col">
        {token && <div className="card note">איר ענדערט א באשטעלונג. נאכן שיקן ווערט א נייער וידעא געמאכט.</div>}
        <div className="card">
          <h2>שבת / יום טוב</h2>
          <div className="seg">
            <label className="chk"><input type="radio" checked={!f.yt} onChange={() => set({ yt: false })} /> שבת</label>
            <label className="chk"><input type="radio" checked={f.yt} onChange={() => set({ yt: true })} /> יום טוב</label>
          </div>
          {txt("parsha", f.yt ? "יום טוב" : "פרשה", f.yt ? "ראש השנה" : "וישלח")}
          {txt("special", <>ספעציעלער שבת <span className="hint">(אויב סיי)</span></>, "שבת מברכים")}
          <div className="row">
            <Field label="הדלקת נרות"><input type="text" inputMode="decimal" dir="ltr" value={f.candle} placeholder="4:15" onChange={(e) => set({ candle: e.target.value })} /></Field>
            <Field label={f.yt ? "מוצאי יום טוב" : "מוצאי שבת"}><input type="text" inputMode="decimal" dir="ltr" value={f.endt} placeholder="5:42" onChange={(e) => set({ endt: e.target.value })} /></Field>
          </div>
        </div>

        <div className="card">
          <h2>וואס זאל זיין אין וידעא?</h2>
          <p className="hint">צייכנט אן וואס עס פעלט; אויב גארנישט – בלויז זמנים.</p>
          <div className="checks">
            {chk("wName", "נאמען פון נדבן")}
            {chk("wDed", "לעילוי נשמת")}
            <label className="chk"><input type="checkbox" checked={!!f.logo || busy.logo !== undefined} readOnly onClick={() => f.logo && set({ logo: null })} /> לאגא</label>
            <label className="chk"><input type="checkbox" checked={f.ads.length > 0} readOnly onClick={() => f.ads.length && set({ ads: [] })} /> רעקלאמע</label>
          </div>
        </div>

        {f.wName && (
          <div className="card">
            <h2>נאמען פון נדבן</h2>
            {txt("nTitle", "טיטל")}
            {txt("nName", <>נאמען <span className="hint">(ענטער = נייע שורה)</span></>, "חיים ברוך\nבלומענבערג", true)}
            {txt("nSuffix", "נאכן נאמען")}
            {chk("nSim", "לרגל א שמחה")}
            {f.nSim && <div className="sub">{txt("s1", "שורה 1")}{txt("s2", "גרויסע שורה", "הולדת בנו")}{txt("s3", "שורה 3")}{txt("wish", <>ברכה <span className="hint">(אויב סיי)</span></>, "• יה\"ר שירווה רב נחת •")}</div>}
          </div>
        )}
        {f.wDed && (
          <div className="card">
            <h2>לעילוי נשמת</h2>
            {txt("dTitle", "טיטל")}
            {txt("dName", "נאמען", "ר’ אברהם\nמרדכי בן ר’\nשמואל אליהו", true)}
            {txt("dSuffix", "נאכן נאמען")}
          </div>
        )}

        <div className="card">
          <h2>לאגא און רעקלאמעס</h2>
          <Upload label={f.logo ? "🔄 טוישן לאגא" : "⬆ לאגא"} accept="image/*,.pdf" busy={busy.logo ?? null} onFile={(x) => upImage("logo", x)}
            done={f.logo && <span className="ok">✓ לאגא <button type="button" className="link" onClick={() => set({ logo: null })}>אראפנעמען</button>
              <label className="mini"><input type="checkbox" checked={f.logo.bg === "dark"} onChange={(e) => set({ logo: { ...f.logo!, bg: e.target.checked ? "dark" : "light" } })} /> טונקעלער הינטערגרונט</label></span>} />
          <p className="hint">בעסטע: PNG. דער הינטערגרונט ווערט אוועקגענומען און דער לאגא ווערט ווייס.</p>
          <Upload label={f.ads[0] ? "🔄 טוישן רעקלאמע 1" : "⬆ רעקלאמע"} accept="image/*,.pdf" busy={busy.ad1 ?? null} onFile={(x) => upImage("ad1", x)}
            done={f.ads[0] && <span className="ok">✓ רעקלאמע 1 <button type="button" className="link" onClick={() => set({ ads: f.ads.slice(1) })}>אראפנעמען</button></span>} />
          {f.ads[0] && <Upload label={f.ads[1] ? "🔄 טוישן רעקלאמע 2" : "⬆ נאך א רעקלאמע"} accept="image/*,.pdf" busy={busy.ad2 ?? null} onFile={(x) => upImage("ad2", x)}
            done={f.ads[1] && <span className="ok">✓ רעקלאמע 2 <button type="button" className="link" onClick={() => set({ ads: f.ads.slice(0, 1) })}>אראפנעמען</button></span>} />}
          <p className="hint">JPG, PNG אדער PDF. יעדע רעקלאמע ווייזט זיך 5 סעקונדעס.</p>
        </div>

        <div className="card">
          <h2>ניגון</h2>
          <SongPicker cfg={cfg} f={f} set={set} audio={audio} />
        </div>

        <div className="card mobile-only" ref={pv}>
          <h2>פארויסקוק</h2>
          <Preview job={job} cfg={cfg} onPlay={audio.stop} />
        </div>

        <div className="card">
          <h2>ווער שיקט?</h2>
          {txt("contact", "נאמען / טעלעפאן")}
          {err && <p className="err" role="alert">{err}</p>}
          <button className="primary" disabled={sending}>{sending ? "שיקט…" : token ? "היטן ענדערונגען און מאכן נייעם וידעא" : "שיקן און מאכן דעם וידעא"}</button>
          {onCancel && <button type="button" className="link" onClick={onCancel}>צוריק אן ענדערן</button>}
        </div>
      </div>
      <aside className="side desktop-only"><div className="card sticky"><h2>פארויסקוק</h2><Preview job={job} cfg={cfg} onPlay={audio.stop} /></div></aside>
      <button type="button" className="fab mobile-only" onClick={() => pv.current?.scrollIntoView({ behavior: "smooth" })}>👁 פארויסקוק</button>
    </form>
  );
};

// ---------------- order page ----------------
const OrderPage: React.FC<{ cfg: Cfg | null; token: string }> = ({ cfg, token }) => {
  const [o, setO] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const load = () => api({ action: "order_get", token }).then((r) => setO(r.order)).catch(() => setMissing(true));
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [token]);
  if (missing) return <div className="card"><h2>נישט געפונען</h2><p>דער לינק איז נישט גילטיג.</p></div>;
  if (!o) return <div className="card"><p>טוען…</p></div>;
  if (editing && cfg) return <OrderForm cfg={cfg} initial={fromJob(o.job)} token={token} onSaved={(n) => { setO(n); setEditing(false); scrollTo(0, 0); }} onCancel={() => setEditing(false)} />;
  const working = o.status === "queued" || o.status === "rendering";
  const j = o.job || {};
  return (
    <div className="narrow">
      <div className="card">
        <h2>אייער באשטעלונג</h2>
        <span className={"chip st-" + o.status}>{STATUS[o.status] || o.status}</span>
        {working && <p className="hint">דאס נעמט געווענליך 3–6 מינוט. איר קענט לאזן די זייט אפן אדער צוריקקומען שפעטער.</p>}
        {o.status === "error" && <p className="err">עפעס איז נישט געגאנגען. פרובירט נאכאמאל דורך "ענדערן" → שיקן, אדער רופט אונז.</p>}
        <ul className="sum">
          <li>{j.type === "yomtov" ? "" : "פרשת "}{j.parsha} · <span dir="ltr">{j.candle_lighting} / {j.end_time}</span></li>
          {j.sponsor && <li>נדבן: {j.sponsor.name.replace(/\n/g, " ")}</li>}
          {j.dedication && <li>לע״נ: {j.dedication.name.replace(/\n/g, " ")}</li>}
          {j.song && <li>ניגון: {cleanName(j.song.name || "")} · פון <span dir="ltr">{mmss(j.song.start || 0)}</span></li>}
        </ul>
        {o.video_url && (
          <>
            {working && o.rendered_version && <p className="hint">דאס איז דער פריערדיגער וידעא; דער נייער ווערט געמאכט.</p>}
            <video className="final" src={o.video_url} controls playsInline preload="metadata" />
            <a className="primary dl" href={o.video_url + "?download=shomrim-zmanim.mp4"} download>⬇ אראפנעמען דעם וידעא</a>
          </>
        )}
        {cfg && <button className="btn2 wide" onClick={() => setEditing(true)}>✏️ ענדערן</button>}
        <div className="save">היט אפ דעם לינק צו קענען צוריקקומען און ענדערן: <span dir="ltr">{location.href}</span></div>
        <a className="link" href={"?k=" + encodeURIComponent(K)}>+ נייע באשטעלונג</a>
      </div>
      {!o.video_url && cfg && <div className="card"><h2>פארויסקוק</h2><Preview job={o.job} cfg={cfg} /></div>}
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
  return (
    <>
      <header><h1>שומרים בארא פארק</h1><p>שבת זמנים וידעא – באשטעלונג</p></header>
      <main>
        {token ? <OrderPage cfg={cfg} token={token} />
          : bad ? <div className="card narrow"><h2>דער לינק איז נישט גילטיג</h2><p>ביטע פרעגט נאך א ריכטיגן לינק.</p></div>
          : !cfg ? <div className="card narrow"><p>טוען…</p></div>
          : <OrderForm cfg={cfg} initial={EMPTY} onSaved={saved} />}
      </main>
    </>
  );
};
