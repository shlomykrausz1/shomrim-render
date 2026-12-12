// The order ("job") that drives one video. Filled in by the customer's form.
export type Simcha = { line1?: string; big_line?: string; line2?: string };
export type NameBlock = {
  title?: string;      // e.g. הרה"ח ר'
  name?: string;       // the name (may contain line breaks)
  suffix?: string;     // e.g. הי"ו  (shown right under the name)
  byline?: string;     // used instead of title+suffix (e.g. לע"נ style lines)
  intro_line?: string; // replaces "די שומרים פאטראל ..." if set
  simcha?: Simcha;     // לרגל שמחת ...
  wish?: string;
};
export type Job = {
  type?: "shabbos" | "yomtov";
  parsha?: string;
  parsha_label?: string; // first line above the parsha; default "פרשת" (Shabbos) or nothing (Yom Tov)
  special_shabbos?: string;
  candle_lighting?: string;
  end_time?: string;
  end_label?: string;
  sponsor?: NameBlock | null;
  dedication?: NameBlock | null;
  logo?: { url: string; bg?: "light" | "dark" | "ready" } | null; // "ready" = already white with background removed
  ads?: string[];
  song?: { url: string; start?: number; volume?: number } | null;
};

export const has = (s?: string | null) => !!s && /\S/.test(s);
export const blockOn = (b?: NameBlock | null) => !!b && has(b.name);
export const simchaOn = (b?: NameBlock | null) => !!b?.simcha && (has(b.simcha.line1) || has(b.simcha.big_line) || has(b.simcha.line2));

export const SAMPLE_JOB: Job = {
  type: "shabbos",
  parsha: "וישלח",
  special_shabbos: "",
  candle_lighting: "4:15",
  end_time: "5:42",
  sponsor: { title: "הרה”ח ר’", name: "חיים ברוך\nומנדל\nבלומענבערג", suffix: "הי”ו" },
  dedication: null,
  logo: null,
  ads: [],
  song: null,
};
