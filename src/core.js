// Pure calendar logic shared by the browser app and the /api functions. No DOM in here.

// Cambridge full-term dates. Weeks run Monday to Sunday, counted the way supervisions are arranged:
// the week full term starts in is week 0, and week 1 starts the following Monday (`wk1`).
// Check Lent/Easter 2027 against the University calendar and add new years as they're published.
export const TERMS = [
  { name: "Michaelmas", start: "2026-10-06", end: "2026-12-04", wk1: "2026-10-12" },
  { name: "Lent",       start: "2027-01-19", end: "2027-03-19", wk1: "2027-01-25" },
  { name: "Easter",     start: "2027-04-27", end: "2027-06-18", wk1: "2027-05-03" },
];

export const TYPES = {
  supervision: { label: "Supervision", tag: "Supervision", remind: 60 },
  lecture:     { label: "Lecture", tag: "Lecture", remind: 15 },
  deadline:    { label: "Deadline", tag: "Deadline", remind: 1440 },
  exam:        { label: "Exam", tag: "Exam", remind: 10080 },
  moot:        { label: "Moot", tag: "Moot", remind: 1440 },
  rowing:      { label: "Rowing social", tag: "Rowing", remind: 120 },
  outing:      { label: "Outing", tag: "Outing", remind: 60 },
  plan:        { label: "Planner block", tag: "Plan", remind: 0 },
  todo:        { label: "To-do", tag: "To-do", remind: 0 },
  other:       { label: "Other", tag: "Other", remind: 60 },
};

export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
export const DOWL = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

export const pad = (n) => String(n).padStart(2, "0");
export const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
export const daysBetween = (a, b) => Math.round((pd(ds(b)) - pd(ds(a))) / 864e5);
export const fmtDay = (d) => `${DOW[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
export const uid = () => "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isTime = (s) => typeof s === "string" && /^\d{2}:\d{2}$/.test(s);
export const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : null; } catch { return null; } };

export function evStart(e) {
  const d = pd(e.date);
  if (e.time) { const [H, M] = e.time.split(":").map(Number); d.setHours(H, M); }
  else if (e.type === "deadline") d.setHours(23, 59);
  return d;
}
export function evEnd(e) {
  if (e.time && e.endTime) {
    const d = pd(e.date); const [H, M] = e.endTime.split(":").map(Number); d.setHours(H, M);
    if (d < evStart(e)) d.setDate(d.getDate() + 1);   // e.g. 23:30–00:30 ends the next day
    if (d > evStart(e)) return d;
  }
  if (e.time) return new Date(+evStart(e) + (e.type === "deadline" ? 0 : 3600e3));
  return e.type === "deadline" ? evStart(e) : addDays(pd(e.date), 1);
}
// Minutes before the start that the reminder fires. Rowing outings always remind at 10:45pm the night before.
export function remindOf(e) {
  if (e.type === "outing") {
    const night = addDays(pd(e.date), -1); night.setHours(22, 45, 0, 0);
    return Math.max(0, Math.round((evStart(e) - night) / 6e4));
  }
  return Number.isFinite(+e.remind) && e.remind !== null && e.remind !== "" ? +e.remind : (TYPES[e.type] || TYPES.other).remind; }

export function termOf(d) {
  for (const t of TERMS) {
    const w1 = pd(t.wk1);
    if (d >= addDays(w1, -7) && d <= addDays(pd(t.end), 2)) {
      return { term: t.name, n: Math.floor(Math.floor((pd(ds(d)) - w1) / 864e5) / 7) + 1 };
    }
  }
  return null;
}
// Fortnight cycle: supervisions alternate, so each term week is "Week 1" or "Week 2".
// By default odd term weeks (1, 3, 5, 7) are Week 1; `flip` swaps that. Outside full term → null.
export function cycleOf(d, flip = false) {
  const tw = termOf(d);
  if (!tw || tw.n < 1) return null;   // week 0 is before supervisions start
  const odd = ((tw.n % 2) + 2) % 2 === 1;
  return odd !== !!flip ? 1 : 2;
}
// Default end for a repeating entry: the Sunday that ends week 8 of the term containing (or following) a date.
export function termEndFor(dateStr) {
  const d = pd(dateStr);
  const t = TERMS.find((t) => d <= pd(t.end));
  if (!t) return ds(addDays(d, 56));
  const endWk8 = addDays(pd(t.wk1), 55);
  return ds(endWk8 >= d ? endWk8 : pd(t.end));
}
// Dates for a repeating entry: every `step` days from start up to and including `untilStr` (max 40).
export function seriesDates(startStr, step, untilStr) {
  const out = [], end = pd(untilStr);
  for (let d = pd(startStr); d <= end && out.length < 40; d = addDays(d, step)) out.push(ds(d));
  return out;
}
export function currentOrNextTerm() {
  const t0 = today0();
  return TERMS.find((t) => addDays(pd(t.end), 2) >= t0) || TERMS[TERMS.length - 1];
}
export function until(ms) {
  const m = Math.max(1, Math.round(Math.abs(ms) / 6e4));
  if (m < 60) return `${m} min`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr} h` + (hr < 6 && m % 60 ? ` ${m % 60} min` : "");
  const d = Math.floor(hr / 24), rh = hr % 24;
  return `${d} day${d > 1 ? "s" : ""}` + (d < 3 && rh ? ` ${rh} h` : "");
}
export function linkKind(u) {
  try {
    const x = new URL(u), host = x.hostname.replace(/^www\./, ""), p = x.pathname;
    if (host === "docs.google.com") {
      if (p.startsWith("/spreadsheets")) return { kind: "Sheet", icon: "doc" };
      if (p.startsWith("/presentation")) return { kind: "Slides", icon: "doc" };
      if (p.startsWith("/forms")) return { kind: "Form", icon: "doc" };
      return { kind: "Doc", icon: "doc" };
    }
    if (host === "drive.google.com") return /folders/.test(p) ? { kind: "Folder", icon: "folder" } : { kind: "Drive file", icon: "doc" };
    if (host.endsWith("sharepoint.com") || host.includes("onedrive")) return { kind: "OneDrive", icon: "doc" };
    if (host.startsWith("moodle.") && host.endsWith("cam.ac.uk")) return { kind: "Moodle", icon: "link" };
    return { kind: host, icon: "link" };
  } catch { return { kind: "Link", icon: "link" }; }
}

/* ---------- quick-add parser ---------- */
const WD = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MONRE = "(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*";
const WDRE = "(monday|mon|tuesday|tues|tue|wednesday|weds|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)";
const TYPE_RULES = [
  ["deadline", /\b(due|deadline|submit|submission|hand[- ]?in)\b/i],
  ["exam", /\b(exams?|mocks?)\b/i],
  ["moot", /\bmoot(s|ing)?\b/i],
  ["supervision", /\b(supervisions?|supos?)\b/i],
  ["lecture", /\blectures?\b/i],
  ["lecture", /\b(seminars?|classes|class|reading group|workshop)\b/i],
  ["deadline", /\b(essay|problem question)\b/i],
  ["rowing", /\b(swaps?|boat club social|bc social|crew social)\b/i],
  ["outing", /\b(outings?|ergs?|water session)\b/i],
  ["social", /\b(formal|dinner|drinks|party|brunch|lunch|coffee|social|birthday)\b/i],
];
function hm(hs, ms, ap) {
  let H = +hs, M = +(ms || 0);
  if (ap) { ap = ap.toLowerCase(); if (ap === "pm" && H < 12) H += 12; if (ap === "am" && H === 12) H = 0; }
  else if (H >= 1 && H < 8) H += 12;
  if (H > 23 || M > 59) return "";
  return pad(H) + ":" + pad(M);
}
function weekTermDate(n, wd) {
  const t = currentOrNextTerm();
  const mon = addDays(pd(t.wk1), (n - 1) * 7);
  return wd == null ? mon : addDays(mon, (wd + 6) % 7);
}
function inferYear(d, m) {
  const now = today0();
  let x = new Date(now.getFullYear(), m, d);
  if (x < addDays(now, -60)) x = new Date(now.getFullYear() + 1, m, d);
  return x;
}
export function parseQuick(raw, papers = [], { flip = false } = {}) {
  let s = " " + raw + " ";
  const now = today0();
  const r = { title: "", type: "other", date: null, time: "", endTime: "", scope: "shared", location: "", paper: "", guessed: false, repeat: 0, cycle: null };
  const cut = (re, fn) => { const m = s.match(re); if (!m) return null; if (fn(m) === false) return null; s = s.replace(m[0], " "); return m; };

  cut(/\s@\s*([^,;]+)/, (m) => { r.location = m[1].trim(); });
  cut(/\b(just me|only me|private)\b/i, () => { r.scope = "mine"; });
  // Repeats: "every 2 weeks", "fortnightly", "every other week", "weekly"; "week 1s" / "week 2s" = fortnightly on that cycle.
  cut(/\b(every\s+(?:2|two)\s+weeks|fortnightly|every\s+other\s+week|bi-?weekly)\b/i, () => { r.repeat = 14; })
  || cut(/\b(every\s+week|weekly)\b/i, () => { r.repeat = 7; });
  cut(/\b(?:on\s+|in\s+)?(?:week|wk)\s*([12])s\b/i, (m) => { r.cycle = +m[1]; if (!r.repeat) r.repeat = 14; });
  cut(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => { r.date = new Date(+m[1], +m[2] - 1, +m[3]); });
  cut(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i, (m) => {
    if (!m[3] && !m[6] && !m[2] && !m[5]) return false;
    const a = hm(m[1], m[2], m[3] || m[6]), b = hm(m[4], m[5], m[6] || m[3]);
    if (!a || !b) return false; r.time = a; r.endTime = b;
  });
  if (!r.time) {
    cut(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i, (m) => { r.time = hm(m[1], m[2], m[3]); if (!r.time) return false; })
    || cut(/\b(\d{1,2}):(\d{2})\b/, (m) => { r.time = hm(m[1], m[2]); if (!r.time) return false; })
    || cut(/\bat\s+(\d{1,2})(?:\.(\d{2}))?\b/i, (m) => { r.time = hm(m[1], m[2]); if (!r.time) return false; })
    || cut(/\b(noon|midday)\b/i, () => { r.time = "12:00"; });
  }
  let wk = null, wd = null, next = false;
  cut(/\b(?:week|wk)\s*(\d{1,2})\b/i, (m) => { if (+m[1] > 10) return false; wk = +m[1]; });
  cut(new RegExp("\\b(next\\s+|this\\s+)?" + WDRE + "\\b", "i"), (m) => { wd = WD[m[2].toLowerCase()]; next = /next/i.test(m[1] || ""); });
  if (!r.date) {
    cut(/\b(today|tonight)\b/i, () => { r.date = now; })
    || cut(/\b(tomorrow|tmrw|tmr)\b/i, () => { r.date = addDays(now, 1); })
    || cut(/\bin\s+(\d{1,2})\s+(days?|weeks?)\b/i, (m) => { r.date = addDays(now, +m[1] * (/week/i.test(m[2]) ? 7 : 1)); })
    || cut(new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?" + MONRE + "\\b", "i"), (m) => { r.date = inferYear(+m[1], MON[m[2].toLowerCase()]); })
    || cut(new RegExp("\\b" + MONRE + "\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b", "i"), (m) => { r.date = inferYear(+m[2], MON[m[1].toLowerCase()]); })
    || cut(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null;
      if (+m[2] > 12) return false;
      r.date = y ? new Date(y, +m[2] - 1, +m[1]) : inferYear(+m[1], +m[2] - 1);
    });
  }
  if (!r.date && wk != null) r.date = weekTermDate(wk, wd);
  else if (!r.date && wd != null) {
    if (next) { const mon = addDays(now, 7 - ((now.getDay() + 6) % 7)); r.date = addDays(mon, (wd + 6) % 7); }
    else r.date = addDays(now, (wd - now.getDay() + 7) % 7);
  }
  if (!r.date) { r.date = now; r.guessed = true; }
  // "week 2s": move to the next week that is in that half of the fortnight.
  for (let i = 0; r.cycle && i < 3 && cycleOf(r.date, flip) !== r.cycle; i++) r.date = addDays(r.date, 7);

  for (const [t, re] of TYPE_RULES) if (re.test(raw)) { r.type = t; break; }
  for (const p of papers) {
    const names = [p.name, p.short].filter(Boolean).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (names.length && new RegExp("\\b(" + names.join("|") + ")\\b", "i").test(raw)) { r.paper = p.id; if (p.mine) r.scope = "mine"; break; }
  }
  let t = s.replace(/\s+/g, " ").replace(/\s(on|at|by|from|in|for)\s*$/i, " ").replace(/^\s*(on|at|by)\s/i, " ")
    .replace(/\s(on|at|by)\s(?=(on|at|by)\s)/gi, " ").replace(/\s+/g, " ").trim().replace(/^[-–,·:;]+|[-–,·:;]+$/g, "").trim();
  t = t.replace(/\s(on|at|by)$/i, "").trim();
  r.title = t ? t[0].toUpperCase() + t.slice(1) : "";
  r.date = ds(r.date);
  r.remind = (TYPES[r.type] || TYPES.other).remind;   // "social" is resolved to Chums by the app
  return r;
}
