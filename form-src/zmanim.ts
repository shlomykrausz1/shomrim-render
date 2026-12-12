// Shabbos & Yom Tov times for Boro Park, 5787 (2026-27).
// Source: Tomche Shabbos of Boro Park-Flatbush "Shabbos Calendar '26-'27" (from the Hisachdus HaRabbonim luach).
// date = the day candles are lit (Friday, or Erev Yom Tov). Special Shabbos names follow the Jewish calendar.
// When the next year's calendar comes out, add its rows here (the list ends Sept 2027).
export type Week = {
  id: string; date: string; type: "shabbos" | "yomtov";
  parsha: string; label?: string; en: string; special?: string; specialEn?: string;
  candle: string; end: string; endLabel?: string;
};

const R = (date: string, parsha: string, en: string, candle: string, end: string, special = "", specialEn = ""): Week =>
  ({ id: date, date, type: "shabbos", parsha, en, candle, end, ...(special ? { special, specialEn } : {}) });
// Yom Tov: label = first line, parsha = second line (e.g. חג / הפסח)
const Y = (date: string, label: string, parsha: string, en: string, candle: string, end: string, endLabel?: string): Week =>
  ({ id: date, date, type: "yomtov", label, parsha, en, candle, end, ...(endLabel ? { endLabel } : {}) });

const MEV = ["שבת מברכים", "Shabbos Mevorchim"] as const;

export const WEEKS: Week[] = [
  R("2026-12-11", "מקץ", "Mikeitz", "4:13", "5:41", "שבת חנוכה", "Shabbos Chanukah"),
  R("2026-12-18", "ויגש", "Vayigash", "4:15", "5:43"),
  R("2026-12-25", "ויחי", "Vayechi", "4:19", "5:47"),
  R("2027-01-01", "שמות", "Shemos", "4:24", "5:52", ...MEV),
  R("2027-01-08", "וארא", "Va'eira", "4:30", "5:59", "שבת ראש חודש", "Shabbos Rosh Chodesh"),
  R("2027-01-15", "בא", "Bo", "4:38", "6:07"),
  R("2027-01-22", "בשלח", "Beshalach", "4:46", "6:15", "שבת שירה", "Shabbos Shira"),
  R("2027-01-29", "יתרו", "Yisro", "4:55", "6:23"),
  R("2027-02-05", "משפטים", "Mishpatim", "5:03", "6:32", ...MEV),
  R("2027-02-12", "תרומה", "Terumah", "5:12", "6:41"),
  R("2027-02-19", "תצוה", "Tetzaveh", "5:20", "6:49"),
  R("2027-02-26", "כי תשא", "Ki Sisa", "5:28", "6:57"),
  R("2027-03-05", "ויקהל", "Vayakhel", "5:36", "7:05", "שבת שקלים ומברכים", "Shabbos Shekalim & Mevorchim"),
  R("2027-03-12", "פקודי", "Pekudei", "5:44", "7:13"),
  R("2027-03-19", "ויקרא", "Vayikra", "6:52", "8:20", "שבת זכור", "Shabbos Zachor"),
  R("2027-03-26", "צו", "Tzav", "6:59", "8:28", "שבת פרה", "Shabbos Parah"),
  R("2027-04-02", "שמיני", "Shemini", "7:06", "8:35", "שבת החודש ומברכים", "Shabbos HaChodesh & Mevorchim"),
  R("2027-04-09", "תזריע", "Tazria", "7:14", "8:42"),
  R("2027-04-16", "מצורע", "Metzora", "7:21", "8:50", "שבת הגדול", "Shabbos HaGadol"),
  Y("2027-04-21", "חג", "הפסח", "Pesach (first days + Shabbos)", "7:26", "8:57", "מוצאי שבת"),
  { ...R("2027-04-23", "פסח", "Shabbos Chol Hamoed Pesach", "7:28", "8:57", "שבת חול המועד", "Shabbos Chol Hamoed"), label: "חול המועד" },
  Y("2027-04-27", "שביעי", "של פסח", "Shvi'i & Acharon shel Pesach", "7:33", "9:02"),
  R("2027-04-30", "אחרי מות", "Acharei Mos", "7:36", "9:04", ...MEV),
  R("2027-05-07", "קדושים", "Kedoshim", "7:43", "9:12", "שבת ראש חודש", "Shabbos Rosh Chodesh"),
  R("2027-05-14", "אמור", "Emor", "7:50", "9:19"),
  R("2027-05-21", "בהר", "Behar", "7:57", "9:25"),
  R("2027-05-28", "בחקותי", "Bechukosai", "8:03", "9:31"),
  R("2027-06-04", "במדבר", "Bamidbar", "8:08", "9:36", ...MEV),
  Y("2027-06-10", "חג", "השבועות", "Shavuos (+ Shabbos)", "8:11", "9:40", "מוצאי שבת"),
  R("2027-06-18", "נשא", "Nasso", "8:15", "9:43"),
  R("2027-06-25", "בהעלותך", "Beha'aloscha", "8:16", "9:44"),
  R("2027-07-02", "שלח", "Shelach", "8:16", "9:43", ...MEV),
  R("2027-07-09", "קרח", "Korach", "8:14", "9:41"),
  R("2027-07-16", "חקת - בלק", "Chukas-Balak", "8:10", "9:37"),
  R("2027-07-23", "פינחס", "Pinchas", "8:05", "9:32"),
  R("2027-07-30", "מטות - מסעי", "Matos-Masei", "7:59", "9:25", ...MEV),
  R("2027-08-06", "דברים", "Devarim", "7:51", "9:17", "שבת חזון", "Shabbos Chazon"),
  R("2027-08-13", "ואתחנן", "Va'eschanan", "7:42", "9:08", "שבת נחמו", "Shabbos Nachamu"),
  R("2027-08-20", "עקב", "Eikev", "7:32", "8:58"),
  R("2027-08-27", "ראה", "Re'eh", "7:21", "8:47", ...MEV),
  R("2027-09-03", "שופטים", "Shoftim", "7:10", "8:36"),
  R("2027-09-10", "כי תצא", "Ki Seitzei", "6:58", "8:24"),
  R("2027-09-17", "כי תבוא", "Ki Savo", "6:47", "8:12"),
  R("2027-09-24", "נצבים - וילך", "Nitzavim-Vayeilech", "6:35", "8:01"),
];

// today in New York, as YYYY-MM-DD
export const nyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
// the next upcoming Shabbos / Yom Tov first, then the following ones
export const upcoming = (n = 3, today = nyToday()) => WEEKS.filter((w) => w.date >= today).slice(0, n);
export const niceDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
