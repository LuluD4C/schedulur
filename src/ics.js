// Builds an iCalendar file (RFC 5545) with reminders, for phone calendar subscriptions and downloads.
import { TYPES, evStart, evEnd, remindOf, pad, addDays, pd, ds } from "./core.js";

const TZ = [
  "BEGIN:VTIMEZONE", "TZID:Europe/London",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0000", "TZOFFSETTO:+0100", "TZNAME:BST", "DTSTART:19700329T010000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0000", "TZNAME:GMT", "DTSTART:19701025T020000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
function fold(line) {
  const out = [];
  while (line.length > 74) { out.push(line.slice(0, 74)); line = " " + line.slice(74); }
  out.push(line);
  return out.join("\r\n");
}

// events: [{id,title,type,date,time,endTime,location,notes,links,remind,done}], papers: Map or object of id -> {name}
export function buildIcs(events, { name = "Schedulur", papers = {} } = {}) {
  const paperName = (id) => (papers instanceof Map ? papers.get(id) : papers[id])?.name;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Schedulur//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`, "X-WR-TIMEZONE:Europe/London", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...TZ];
  const now = stamp();
  for (const e of events) {
    const st = evStart(e);
    let en = evEnd(e);
    if (en <= st) en = new Date(+st + 15 * 6e4);
    const desc = [TYPES[e.type]?.label, paperName(e.paper), e.notes, ...(Array.isArray(e.links) ? e.links.map((l) => l.url) : [])].filter(Boolean).join("\n");
    lines.push("BEGIN:VEVENT", `UID:${e.id}@schedulur`, `DTSTAMP:${now}`);
    if (e.time || e.type === "deadline") {
      // All-day deadlines are due at 23:59, so they get a timed slot for the reminder to make sense.
      lines.push(`DTSTART;TZID=Europe/London:${local(st)}`, `DTEND;TZID=Europe/London:${local(en)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${ds(addDays(pd(e.date), 1)).replace(/-/g, "")}`);
    }
    lines.push(`SUMMARY:${esc((e.type === "deadline" && e.done ? "✓ " : "") + e.title)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
    const rem = remindOf(e);
    if (rem > 0 && !e.done) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${rem}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
