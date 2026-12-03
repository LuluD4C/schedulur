import "./style.css";
import {
  TYPES, MONTHS, DOW, DOWL, pad, ds, pd, addDays, today0, daysBetween, fmtDay, uid, isDate, isTime, safeUrl,
  evStart, evEnd, remindOf, termOf, currentOrNextTerm, until, linkKind, parseQuick, cycleOf, termEndFor, seriesDates,
} from "./core.js";
import { buildIcs } from "./ics.js";
import * as store from "./store.js";
import { ACCENTS, BACKGROUNDS, PATTERNS, STRENGTHS, BG_MODES, DEFAULT_LOOK, cleanLook, sameLook, applyLook, cachedLook, patVars } from "./look.js";

const { data, me } = store;
// 16 colours for papers, categories and types. The first eight keep their old positions so saved colours stay put.
const PALETTE = ["var(--p0)", "var(--p1)", "var(--p2)", "var(--p3)", "var(--p4)", "var(--p5)", "var(--river)", "var(--navy)",
  "var(--k8)", "var(--k9)", "var(--k10)", "var(--k11)", "var(--k12)", "var(--k13)", "var(--k14)", "var(--k15)"];
const PAL = PALETTE.length;
const palColor = (i) => PALETTE[((+i || 0) % PAL + PAL) % PAL];
// Every built-in type gets its own colour (index into PALETTE). You can change these in Categories.
const TYPE_COLOR = { supervision: 3, lecture: 0, deadline: 4, exam: 8, moot: 5, rowing: 6, outing: 7, plan: 9, todo: 10, other: 15 };
// Emojis shown on calendar days that have an entry of this type (your own categories can have one too).
const TYPE_EMOJI = { outing: "🚣‍♀️" };
const ICON = {
  doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 6h6l2 2h10v11H3z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  check: '<svg class="ic" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  cal: '<svg class="ic" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  lock: '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  repeat: '<svg class="ic" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
};

/* ---------- tiny DOM helper (everything user-typed goes in as text, never HTML) ---------- */
const $ = (s) => document.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v; // only our own static icons
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const icon = (html) => h("span", { html, style: "display:contents" });

/* ---------- view state ---------- */
const S = { month: (() => { const t = today0(); return new Date(t.getFullYear(), t.getMonth(), 1); })(), sel: ds(today0()), inApp: false };

// Dated to-dos show on the calendar too (as entries that open the to-do, not the entry editor).
const todoEvents = () => [...data.todos.values()].filter((t) => isDate(t.date)).map((t) => ({ id: "todo:" + t.id, todo: t, type: "todo", title: t.text,
  date: t.date, time: t.time || "", endTime: "", done: t.done, scope: "mine", remind: t.time ? +t.remind || 0 : 0, links: [], notes: t.notes || "", location: "", paper: "", by: me.id }));
const allEvents = () => [...[...data.events.values()].map(inViewerTime), ...todoEvents()].filter((e) => isDate(e.date)).sort((a, b) => evStart(a) - evStart(b));

// Show/hide by type (lectures, supervisions…). A per-person view preference, so it lives in this browser.
const HKEY = "schedulur:hidden-types";
S.hidden = new Set((() => { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; } })());
const saveHidden = () => { try { localStorage.setItem(HKEY, JSON.stringify([...S.hidden])); } catch {} };
const reveal = (type) => { if (S.hidden.delete(type)) saveHidden(); };
const shownEvents = () => allEvents().filter((e) => !S.hidden.has(e.type));
const PLURAL = { supervision: "Supervisions", lecture: "Lectures", deadline: "Deadlines", exam: "Exams", moot: "Moots", rowing: "Rowing Socials", outing: "Outings", plan: "Planner blocks", todo: "To-dos", other: "Other" };
// Always offered in the Show row, even before there are any entries of that type.
// Main headers. Built-in types sit under these by default; your categories choose their own (one or several).
const DEFAULT_GROUPS = [{ id: "academic", name: "Academic", position: 1 }, { id: "social", name: "Social", position: 2 }, { id: "rowing", name: "Rowing", position: 3 }];
const DEFAULT_PARENTS = { supervision: ["academic"], lecture: ["academic"], deadline: ["academic"], exam: ["academic"], moot: ["academic"], rowing: ["social", "rowing"], outing: ["rowing"], plan: [], todo: [], other: [] };
const papersList = () => [...data.papers.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
function paperColor(pid) {
  const p = pid && data.papers.get(pid);
  return p ? palColor(p.color) : null;
}
function personColor(id) {
  const m = data.members.get(id);
  if (m && m.color != null) return palColor(m.color);
  let n = 0; for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return palColor(n);
}
// Fortnight cycle helpers ("Week 1" / "Week 2" of the supervision fortnight)
const flip = () => !!data.settings.cycle_flip;
const cyc = (d) => cycleOf(d, flip());
const cycBadge = (n) => (n ? h("span", { class: "cyc c" + n, title: `Week ${n} of the fortnight` }, `W${n}`) : null);
// Built-in types plus your own categories ("c-…" ids, stored in the database).
// Rows with ids "type:<key>" in the categories table hold your colour choice for a built-in type.
const customCats = () => [...data.categories.values()].filter((c) => !String(c.id).startsWith("type:") && !String(c.id).startsWith("block:")).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const catColor = (c) => palColor(c.color);
const typeColorIndex = (t) => { const o = data.categories.get("type:" + t); return o ? +o.color || 0 : TYPE_COLOR[t] ?? 15; };
function typeInfo(t) {
  if (TYPES[t]) return { label: TYPES[t].label, tag: TYPES[t].tag, plural: PLURAL[t], remind: TYPES[t].remind, color: palColor(typeColorIndex(t)) };
  const c = data.categories.get(t);
  // A category's emoji only appears on calendar days (e.g. ❤️ on date-night days), not on its tickbox or labels.
  if (c) return { label: c.name, tag: c.name, plural: c.name, remind: 60, color: catColor(c), emoji: c.emoji || "" };
  return { label: "Other", tag: "Other", plural: "Other", remind: 60, color: palColor(typeColorIndex("other")) };
}
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parse = (raw) => {
  const r = parseQuick(raw, papersList(), { flip: flip() });
  // A custom category named in the text wins over the built-in keyword guess.
  for (const c of customCats()) if (c.name && new RegExp("\\b" + escRe(c.name) + "\\b", "i").test(raw)) { r.type = c.id; r.remind = 60; break; }
  // Party/dinner/drinks-type words used to mean "Social"; that now means Chums.
  if (r.type === "social") { const ch = customCats().find((c) => /^chums$/i.test(c.name)); r.type = ch ? ch.id : "other"; r.remind = 60; }
  return r;
};
const groupsList = () => (data.groups && data.groups.size ? [...data.groups.values()] : DEFAULT_GROUPS)
  .slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.name).localeCompare(String(b.name)));
function parentsOf(t) {
  if (TYPES[t]) { const o = data.categories.get("type:" + t); return Array.isArray(o?.parents) ? o.parents : DEFAULT_PARENTS[t] || []; }
  const c = data.categories.get(t);
  return Array.isArray(c?.parents) ? c.parents : [];
}
const allTypeIds = () => [...Object.keys(TYPES), ...customCats().map((c) => c.id)];
const membersOf = (gid) => allTypeIds().filter((t) => parentsOf(t).includes(gid));
const ungrouped = () => { const ids = new Set(groupsList().map((g) => g.id)); return allTypeIds().filter((t) => !parentsOf(t).some((p) => ids.has(p))); };
// Names are shown exactly as people type them (no forced capitals).
// A person's bubble: their photo if they've set one, otherwise initials on their colour.
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function bubble(id, cls = "", attrs = {}) {
  const m = data.members.get(id) || (id === me.id ? me : null), pic = id === me.id ? me.avatar : m?.avatar;
  const ok = pic && AVATAR_RE.test(pic);
  return h("span", { ...attrs, class: `bubble ${cls}${ok ? " pic" : ""}`, style: `--c:${personColor(id)}` + (ok ? `;background-image:url("${pic}")` : "") }, ok ? "" : initials(m?.name));
}
/* ---------- time abroad ----------
   Entries are always in UK time (that's where they happen). Someone abroad sets "GMT+8" etc.
   in their profile; null means they're in the UK. */
const TZ_OFFSETS = [...Array.from({ length: 27 }, (_, i) => (i - 12) * 60), -210, 210, 270, 330, 345, 390, 570, 630].sort((a, b) => a - b);
function tzLabel(min) {
  if (min == null) return "UK time";
  if (!min) return "GMT";
  const a = Math.abs(min);
  return `GMT${min < 0 ? "−" : "+"}${Math.floor(a / 60)}${a % 60 ? ":" + pad(a % 60) : ""}`;
}
// The UK's offset from GMT on a given day (0 in winter, 60 in BST).
const ukOffCache = new Map();
function ukOff(date) {
  if (!ukOffCache.has(date)) {
    const name = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", timeZoneName: "shortOffset" })
      .formatToParts(new Date(date + "T12:00:00Z")).find((p) => p.type === "timeZoneName")?.value || "GMT";
    const m = name.match(/([+-])(\d+)(?::(\d+))?/);
    ukOffCache.set(date, m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0)) : 0);
  }
  return ukOffCache.get(date);
}
// A UK date + time as someone with offset `off` sees it: "17:00", or "00:30 Wed" if it crosses midnight.
function abroad(date, time, off) {
  if (off == null || !time || !isDate(date)) return "";
  let m = toMin(time) - ukOff(date) + off;
  if (off === ukOff(date)) return "";
  const shift = Math.floor(m / 1440); m -= shift * 1440;
  const t = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  return shift ? `${t} ${DOW[addDays(pd(date), shift).getDay()]}` : t;
}
// "· 17:00 for you" after a time, when you're abroad.
// Looking at someone else's calendar from abroad: entries move into your time (date included), with the UK time kept alongside.
// Safe because that calendar is read-only for you, so shifted copies are never saved.
function inViewerTime(e) {
  if (me.tz == null || !store.readOnly() || !e.time || !isDate(e.date)) return e;
  const d = me.tz - ukOff(e.date); if (!d) return e;
  const mv = (t) => { let m = toMin(t) + d; const sh = Math.floor(m / 1440); m -= sh * 1440; return [sh, `${pad(Math.floor(m / 60))}:${pad(m % 60)}`]; };
  const [sh, time] = mv(e.time), endTime = e.endTime ? mv(e.endTime)[1] : "";
  return { ...e, date: sh ? ds(addDays(pd(e.date), sh)) : e.date, time, endTime, uk: { date: e.date, time: e.time } };
}
// The other clock to show next to a time: UK time on a shifted entry, or your time on your own calendar when abroad.
function altTime(e) {
  if (e.uk) return { text: (e.uk.date !== e.date ? `${e.uk.time} ${DOW[pd(e.uk.date).getDay()]}` : e.uk.time) + " UK", title: "UK time" };
  const t = abroad(e.date, e.time, me.tz);
  return t ? { text: `${t} for you`, title: `Your time (${tzLabel(me.tz)})` } : null;
}
const forYou = (e) => { const a = altTime(e); return a ? h("span", { class: "tzx", title: a.title }, a.text) : null; };
const altParen = (e) => { const a = altTime(e); return a ? ` (${a.text})` : ""; };
// Now, for someone at offset `off`.
function clockAt(off) {
  const n = new Date(), utc = n.getTime() + n.getTimezoneOffset() * 6e4;
  const k = ds(new Date(utc)), d = new Date(utc + (off == null ? ukOff(k) : off) * 6e4);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function initials(name) { return (name || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "?"; }
function fileChip(l) {
  const href = safeUrl(l.url);
  if (!href) return null;
  const k = linkKind(href);
  return h("a", { class: "file", href, target: "_blank", rel: "noopener", title: href, onclick: (ev) => ev.stopPropagation() },
    icon(ICON[k.icon]), h("span", {}, l.label || k.kind));
}

/* ---------- render ---------- */
const TKEY = "schedulur:tab";
const TABS = { cal: "#calTab", plan: "#planTab", dl: "#dlTab" };
S.tab = (() => { try { const t = localStorage.getItem(TKEY); return t in TABS ? t : "cal"; } catch { return "cal"; } })();
function setTabUI() {
  for (const b of document.querySelectorAll(".maintabs [role=tab]")) { const on = b.dataset.tab === S.tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
  for (const [t, sel] of Object.entries(TABS)) $(sel).hidden = S.tab !== t;
}
function setTab(t) {
  S.tab = t; S.armed = null;
  try { localStorage.setItem(TKEY, t); } catch {}
  setTabUI();
  if (t === "plan") renderPlanner();
  if (t === "dl") renderDeadlines();
  scrollTo({ top: 0 });
}
function render() {
  if (!S.inApp) return;
  setTabUI();
  // your own look: from your account, else what you last picked on this device, else the default (never someone else's)
  if (!$("#profileDlg").open) applyLook(savedLook(), { remember: true, uid: me.id });
  renderHeader(); renderPals(); renderPreview(); renderHeads(); renderFilters(); renderAgenda(); renderPapers(); renderMonth(); renderLegend(); renderDaySheet(); renderPlanner(); renderTodos(); renderDeadlines();
}

function renderHeader() {
  const hr = me.tz != null ? +clockAt(me.tz).slice(0, 2) : new Date().getHours();
  const first = (me.name || "").split(" ")[0], ro = store.readOnly(), owner = data.members.get(store.view.owner);
  const hello = $("#hello"); hello.textContent = "";
  if (ro) hello.append(h("span", { class: "you" }, owner?.name || "Someone"), "'s calendar");
  else hello.append((hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening") + (first ? ", " : ""), first ? h("span", { class: "you" }, first) : "");
  document.body.classList.toggle("readonly", ro);
  const whose = store.viewables();
  $("#whoseWrap").hidden = whose.length < 2;
  if (whose.length > 1) {
    const sel = $("#whose"); sel.textContent = "";
    for (const id of whose) sel.append(h("option", { value: id }, id === me.id ? "My calendar" : `${data.members.get(id)?.name || "Someone"}'s calendar`));
    sel.value = store.view.owner;
  }
  const t0 = today0(), tw = termOf(t0), el = $("#termLabel");
  el.textContent = "";
  el.append(h("span", {}, `${DOWL[t0.getDay()]} ${t0.getDate()} ${MONTHS[t0.getMonth()]}`));
  const owner2 = data.members.get(store.view.owner);
  if (ro && me.tz != null) el.append(h("span", { class: "pill tz", title: "Shown in your time, with UK time alongside" }, `Times in your time · ${tzLabel(me.tz)}`));
  if (ro && owner2 && owner2.tz != null) el.append(h("span", { class: "pill tz" }, `${clockAt(owner2.tz)} for ${(owner2.name || "them").split(" ")[0]} · ${tzLabel(owner2.tz)}`));
  if (me.tz != null) el.append(h("span", { class: "pill tz", title: "Entries are in UK time; your time shows alongside" }, `You're on ${tzLabel(me.tz)} · UK is ${clockAt(null)}`));
  if (tw) {
    const c = cyc(t0);
    el.append(h("span", { class: "pill neutral" }, `${tw.term} · term week ${tw.n}`),
      c ? h("button", { class: "pill cyc-pill c" + c, type: "button", title: "Change which weeks are Week 1", onclick: openCycle }, `Week ${c}`) : "");
  }
  else { const nt = currentOrNextTerm(); el.append(h("span", { class: "pill" }, "Vacation"), h("span", {}, `${nt.name} term starts ${fmtDay(pd(nt.start))}`)); }

  // up to two Drive folders, listed under one Drive button
  const st0 = data.settings, drives = [[st0.folder, st0.folder_name, "My Drive"], [st0.folder2, st0.folder2_name, "Their Drive"]]
    .map(([url, name, fallback]) => ({ href: safeUrl(url || ""), name: name || fallback })).filter((d) => d.href);
  const links = $("#driveLinks"); links.textContent = "";
  for (const d of drives) links.append(h("a", { role: "menuitem", href: d.href, target: "_blank", rel: "noopener", onclick: closeDriveMenu },
    icon(ICON.folder.replace("<svg", '<svg class="ic"')), h("span", {}, d.name)));
  $("#driveBtn").title = drives.length ? "Your Google Drive folders" : "Link your Google Drive folders";
  $("#driveBtn").querySelector(".lbl").textContent = drives.length ? "Drive" : "Link Drive";
  $("#driveSet").textContent = drives.length ? "Edit folders…" : "Link a Drive folder…";
  $("#driveWrap").hidden = !drives.length && store.readOnly();

  const pb = $("#profileBtn"); pb.textContent = "";
  pb.append(bubble(me.id), h("span", { class: "lbl you" }, me.name || "Profile"));
  const n = $("#notice");
  n.hidden = !store.DEMO;
  n.textContent = store.DEMO ? "Demo mode: this copy isn't connected to Supabase yet, so everything saves in this browser only." : "";
}

function renderPreview() {
  const box = $("#preview"), raw = $("#quick").value.trim();
  box.textContent = "";
  if (!raw) {
    box.append(h("span", { class: "hint" }, "Type naturally. Dates like ", h("b", {}, "Thu"), ", ", h("b", {}, "12 Oct"), " or ", h("b", {}, "week 3 Tue"), " all work."));
    return;
  }
  const r = parse(raw), d = pd(r.date), tw = termOf(d);
  const pc = paperColor(r.paper);
  box.append(...[
    h("span", { class: "chip k" }, typeInfo(r.type).label),
    h("span", { class: "chip" }, fmtDay(d) + (tw ? ` · ${tw.term.slice(0, 4)} wk ${tw.n}` : "") + (r.guessed ? " (no date given)" : ""), cycBadge(cyc(d))),
    r.repeat ? h("span", { class: "chip" }, icon(ICON.repeat), `${r.repeat === 14 ? "Every 2 weeks" : "Every week"} until ${fmtDay(pd(termEndFor(r.date)))}`) : null,
    r.time ? h("span", { class: "chip" }, r.time + (r.endTime ? "–" + r.endTime : "")) : h("span", { class: "chip" }, r.type === "deadline" ? "end of day" : "all day"),
    r.paper ? h("span", { class: "chip" }, h("span", { class: "dot", style: `background:${pc}` }), data.papers.get(r.paper).name) : null,
    r.location ? h("span", { class: "chip" }, r.location) : null,
    r.scope === "mine" ? h("span", { class: "chip" }, "Only me") : null,
    h("span", { class: "arrow" }, "→ ", h("b", {}, r.title || "Needs a title")),
  ].filter(Boolean));
}

function agendaRow(e) {
  const st = evStart(e), ty = typeInfo(e.type);
  const when = h("span", { class: "when" });
  if (e.time) { when.append(e.time); if (e.endTime) when.append(h("small", {}, e.endTime)); const y = forYou(e); if (y) when.append(y); }
  else when.append(h("small", {}, e.type === "deadline" ? "End of day" : "all day"));
  const meta = [];
  const p = e.paper && data.papers.get(e.paper);
  if (p) meta.push(p.name);
  if (e.location) meta.push(e.location);
  const files = (Array.isArray(e.links) ? e.links : []).map(fileChip).filter(Boolean);
  if (p && safeUrl(p.folder || "")) files.push(fileChip({ url: p.folder, label: p.name + " folder" }));
  let cd = null;
  if ((e.type === "deadline" || e.type === "exam") && !e.done) {
    const diff = st - Date.now();
    cd = h("span", { class: "cd" + (diff < 0 ? " late" : "") }, diff < 0 ? `${until(diff)} overdue` : `in ${until(diff)}`);
  }
  const side = h("span", { class: "side" });
  if (e.scope === "mine") side.append(h("span", { class: "secret", title: "Only you can see this" }, icon(ICON.lock), "Private"));
  if (e.by && data.members.size > 1) {
    const m = data.members.get(e.by);
    side.append(bubble(e.by, "sm", { title: "Added by " + (e.by === me.id ? "you" : m?.name || "someone") }));
  }
  if (e.type === "deadline" || e.type === "todo") {
    side.append(h("button", { class: "check" + (e.done ? " on" : ""), type: "button", title: e.done ? "Mark as not done" : "Mark as done",
      "aria-pressed": e.done ? "true" : "false", html: e.done ? '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>' : "",
      onclick: (ev) => { ev.stopPropagation(); toggleDone(e, ev.currentTarget); } }));
  }
  const pc = paperColor(e.paper) || ty.color;
  return h("div", { class: "row" + (e.done ? " done" : ""), style: `--c:${pc}`, tabindex: "0", role: "button", "aria-label": `${e.title}, ${fmtDay(st)}`,
      onclick: () => openEditor(e), onkeydown: (ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) openEditor(e); } },
    when, h("span", { class: "bar" }),
    h("span", { class: "body" },
      h("span", { class: "title" }, h("span", { class: "tag " + e.type, style: ty.color ? `--tc:${ty.color}` : null }, ty.tag), h("strong", {}, e.title || "Untitled"),
        e.seriesId && e.seriesId !== AUTO ? h("span", { class: "rep", title: "Repeating entry" }, icon(ICON.repeat)) : null, cd),
      meta.length ? h("span", { class: "meta" }, meta.join(" · ")) : null,
      files.length ? h("span", { class: "files" }, files) : null),
    side);
}

function renderHeads() {
  const box = $("#heads"); box.textContent = "";
  const now = Date.now(), items = [];
  for (const e of shownEvents()) {
    if (e.type === "todo" && (!e.remind || e.done)) continue;
    const st = +evStart(e), rem = remindOf(e) * 6e4;
    if (e.type === "todo") {
      if (now >= st - rem && now < st + 3 * 36e5) items.push({ e, state: now < st ? "soon" : "now" });
    } else if (e.type === "deadline") {
      if (e.done) continue;
      if (st < now && now - st < 14 * 864e5) items.push({ e, state: "late" });
      else if (rem > 0 && now >= st - rem && now < st) items.push({ e, state: "soon" });
    } else if (now >= st && now < +evEnd(e)) items.push({ e, state: "now" });
    else if (rem > 0 && now >= st - rem && now < st) items.push({ e, state: "soon" });
  }
  if (!items.length) {
    const next = shownEvents().find((e) => +evStart(e) > now && !e.done);
    box.append(h("p", { class: "calm" }, icon(ICON.cal), next
      ? h("span", {}, "All caught up. Next: ", h("b", {}, next.title), ` in ${until(evStart(next) - now)}.`)
      : h("span", {}, "All caught up. Nothing scheduled.")));
    return;
  }
  box.append(h("div", { class: "heads-row" }, items.map(({ e, state }) => {
    const st = evStart(e);
    const label = state === "late" ? `Overdue by ${until(now - st)}` : state === "now" ? "Happening now" : (e.type === "deadline" ? `Due in ${until(st - now)}` : `Starts in ${until(st - now)}`);
    const files = (Array.isArray(e.links) ? e.links : []).map(fileChip).filter(Boolean).slice(0, 2);
    return h("div", { class: "note " + state, role: "button", tabindex: "0", onclick: () => openEditor(e), onkeydown: (ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) openEditor(e); } },
      h("span", { class: "state" }, label),
      h("strong", {}, e.title),
      h("span", { class: "meta" }, fmtDay(st) + (e.time ? " · " + e.time : "") + altParen(e) + (e.location ? " · " + e.location : "")),
      (files.length || e.type === "deadline") ? h("span", { class: "acts" }, files,
        e.type === "deadline" ? h("button", { class: "btn sm", type: "button", onclick: (ev) => { ev.stopPropagation(); toggleDone(e, ev.currentTarget); } }, "Mark done") : null) : null);
  })));
}

function renderAgenda() {
  const box = $("#agenda"); box.textContent = "";
  const now = new Date(), t0 = today0();
  const list = shownEvents().filter((e) => evEnd(e) >= now || (e.type === "deadline" && !e.done && daysBetween(pd(e.date), t0) <= 0));
  $("#countLabel").textContent = list.length ? `${list.length} upcoming` : "";
  if (!list.length && S.hidden.size && allEvents().some((e) => evEnd(e) >= now)) {
    box.append(h("div", { class: "empty" }, h("strong", {}, "Nothing to show"),
      h("p", {}, "Some types are switched off above."),
      h("button", { class: "btn sm", type: "button", onclick: () => { S.hidden.clear(); saveHidden(); render(); } }, "Show everything")));
    return;
  }
  if (!list.length) {
    box.append(h("div", { class: "empty" },
      h("strong", {}, "Nothing coming up"),
      h("p", {}, "Add supervisions, lectures, deadlines and exams using the box above.")));
    return;
  }
  let curKey = null, group = null, shown = 0;
  for (const e of list) {
    if (shown >= 250) break;
    const d = pd(e.date), diff = daysBetween(t0, d);
    let key, label, sub = "";
    if (diff < 0) { key = "late"; label = "Overdue"; }
    else if (diff <= 27) {
      key = e.date; label = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : `${DOWL[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
      const tw = termOf(d); if (tw) sub = `${tw.term.slice(0, 4)} wk ${tw.n}`;
      if (diff <= 1) sub = fmtDay(d) + (sub ? " · " + sub : "");
    } else { key = "m" + d.getFullYear() + d.getMonth(); label = `Later in ${MONTHS[d.getMonth()]}`; }
    if (key !== curKey) {
      curKey = key;
      group = h("div", { class: "day" }, h("div", { class: "day-h" + (key === "late" ? " late" : "") }, h("span", { class: "d" }, label), sub ? h("span", { class: "w" }, sub) : null,
        key !== "late" && !key.startsWith("m") ? cycBadge(cyc(d)) : null,
        key !== "late" && !key.startsWith("m") && data.marks.get(e.date) ? starEl(data.marks.get(e.date)) : null,
        key !== "late" && !key.startsWith("m") && dayEmoji(list.filter((x) => x.date === e.date)) ? h("span", { class: "emo" }, dayEmoji(list.filter((x) => x.date === e.date))) : null));
      box.append(group);
    }
    group.append(agendaRow(e)); shown++;
  }
}

function flower(colorVar) { return h("span", { class: "sw", style: `--c:${colorVar}` }); }

function renderPapers() {
  const box = $("#papers"); box.textContent = "";
  const ps = papersList();
  if (!ps.length) {
    box.append(h("p", { class: "paper-empty" }, "Add the papers you're sitting this year, each with its Drive folder. Mention a paper when you add something and its folder comes along."));
    return;
  }
  for (const p of ps) {
    const href = safeUrl(p.folder || "");
    box.append(h("div", { class: "paper" },
      flower(palColor(p.color)),
      h("span", { class: "nm" }, p.name, p.short ? h("small", {}, p.short) : null, p.mine ? h("small", {}, "Only me") : null),
      h("span", { class: "acts" },
        href ? h("a", { class: "file", href, target: "_blank", rel: "noopener" }, icon(ICON.folder), h("span", {}, "Folder")) : null,
        h("button", { class: "link", type: "button", onclick: () => openPaper(p) }, "Edit"))));
  }
}

// Calendar view: a month, or a block of 2 or 3 weeks. The 2-week block starts on a Week 1,
// so each screen is exactly one supervision fortnight.
const VKEY = "schedulur:cal-view";
const VIEWS = ["2w", "3w", "month", "1w", "day"];
const VIEW_NAMES = { "2w": "2 weeks", "3w": "3 weeks", month: "Month", "1w": "Week", day: "Day" };
S.view = (() => { try { return VIEWS.includes(localStorage.getItem(VKEY)) ? localStorage.getItem(VKEY) : "2w"; } catch { return "2w"; } })();
S.prevView = S.view === "day" ? "2w" : S.view;
const EKEY = "schedulur:cal-wide";
S.wide = (() => { try { return localStorage.getItem(EKEY) === "1"; } catch { return false; } })();
S.anchor = null;
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
function blockStart(d, view) {
  let m = mondayOf(d);
  if (view === "2w" && cyc(m) === 2) m = addDays(m, -7);
  return m;
}
const viewWeeks = () => ({ "2w": 2, "3w": 3, "1w": 1 })[S.view] || 0;

// Highlighted days: a coloured star (and optional note) you put on a date.
const MARK_COLORS = ["var(--amber)", "var(--late)", "var(--p5)", "var(--leaf)", "var(--p0)", "var(--plum)"];
const MARK_NAMES = ["Amber", "Red", "Pink", "Green", "Blue", "Plum"];
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.85 6.05 6.65.8-4.9 4.55 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.55 6.65-.8z"/></svg>';
const markColor = (m) => MARK_COLORS[(+m.color || 0) % MARK_COLORS.length];
const starEl = (m) => h("span", { class: "star", style: `--mc:${markColor(m)}`, title: m.note || "Highlighted", html: STAR });

function renderMonth() {
  for (const b of document.querySelectorAll("#calView button")) b.setAttribute("aria-pressed", String(b.dataset.view === S.view));
  applyWide();
  if (S.view === "day") return renderDay();
  const weeks = viewWeeks();
  const cal = $("#cal"); cal.textContent = ""; cal.classList.remove("dayv"); cal.classList.toggle("weeks", !!weeks);
  const title = $("#monthTitle"); title.textContent = "";
  let start, rows, mo = -1;
  if (weeks) {
    if (!S.anchor) S.anchor = blockStart(pd(S.sel), S.view);
    start = S.anchor; rows = weeks;
    const end = addDays(start, rows * 7 - 1), t1 = termOf(start), t2 = termOf(end);
    title.append(`${start.getDate()} ${MONTHS[start.getMonth()].slice(0, 3)} – ${end.getDate()} ${MONTHS[end.getMonth()].slice(0, 3)}`,
      h("span", {}, t1 && t2 && t1.term === t2.term ? (t1.n === t2.n ? `${t1.term} week ${t1.n}` : `${t1.term} weeks ${t1.n}–${t2.n}`) : String(end.getFullYear())));
  } else {
    const m0 = S.month; mo = m0.getMonth();
    title.append(MONTHS[mo], h("span", {}, String(m0.getFullYear())));
    start = mondayOf(m0);
    rows = Math.ceil((daysBetween(start, new Date(m0.getFullYear(), mo + 1, 0)) + 1) / 7);
  }
  cal.append(h("div", { class: "hd", title: "Term week" }, "Wk"));
  // Rows run Monday to Sunday, the same as term weeks, so each row is exactly one week.
  for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) cal.append(h("div", { class: "hd" }, d));
  const byDay = new Map();
  for (const e of shownEvents()) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); }
  const tkey = ds(today0()), per = weeks ? 8 : 3;
  for (let row = 0; row < rows; row++) {
    const rs = addDays(start, row * 7);
    const tw = termOf(rs), c = cyc(rs);
    cal.append(h("div", { class: "wk" + (c ? " c" + c : ""), title: tw ? `${tw.term} term week ${tw.n}` + (c ? ` · Week ${c} of the fortnight` : "") : "Outside full term" },
      tw ? [h("b", {}, String(tw.n)), cycBadge(c)] : ""));
    for (let i = 0; i < 7; i++) {
      const d = addDays(rs, i), k = ds(d), evs = byDay.get(k) || [], mk = data.marks.get(k);
      const select = () => openDay(k);
      const cell = h("div", {
        class: "cell" + (!weeks && d.getMonth() !== mo ? " out" : "") + (k === tkey ? " today" : "") + (k === S.sel ? " sel" : "") + (c === 2 ? " c2" : "") + (mk ? " marked" : ""),
        style: mk ? `--mc:${markColor(mk)}` : null,
        role: "button", tabindex: "0", "aria-label": `${fmtDay(d)}, ${evs.length} entr${evs.length === 1 ? "y" : "ies"}` + (mk ? ", highlighted" : ""),
        onclick: select, ondblclick: () => openEditor(null, k), onkeydown: (ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) select(); } },
        h("span", { class: "cell-top" }, h("span", { class: "n" }, String(d.getDate())),
          weeks && (d.getDate() === 1 || (row === 0 && i === 0)) ? h("span", { class: "mo" }, MONTHS[d.getMonth()].slice(0, 3)) : null,
          mk ? starEl(mk) : h("button", { class: "qstar", type: "button", title: "Star this day", "aria-label": `Star ${fmtDay(d)}`, html: STAR,
            onclick: (ev) => { ev.stopPropagation(); setMark(k, 0); } }),
          emojiEl(evs)));
      const wrap = h("div", { class: "evs" });
      evs.slice(0, per).forEach((e) => wrap.append(h("button", { class: "ev" + (e.done ? " done" : ""), type: "button", style: `--c:${paperColor(e.paper) || typeInfo(e.type).color}`, title: e.title,
        onclick: (ev) => { ev.stopPropagation(); openEditor(e); } },
        h("i"), e.time ? h("span", { class: "tm" }, e.time) : null, h("span", { class: "t" }, e.title))));
      if (evs.length > per) wrap.append(h("span", { class: "more" }, `+${evs.length - per} more`));
      cell.append(wrap);
      cal.append(cell);
    }
  }
}
// Emojis of your categories that have an entry on this day (e.g. ❤️ on date-night days).
function dayEmojis(evs) {
  const own = evs.map((e) => data.categories.get(e.type)?.emoji);
  const builtin = evs.map((e) => data.categories.get("type:" + e.type)?.emoji || TYPE_EMOJI[e.type]);
  return [...new Set([...own, ...builtin].filter(Boolean))];
}
const dayEmoji = (evs) => dayEmojis(evs).join("");
// On small screens only the first emoji shows, so ❤️ is kept over 🚣‍♀️.
const emojiEl = (evs) => { const list = dayEmojis(evs); return list.length ? h("span", { class: "emo", "aria-hidden": "true" }, list.map((x) => h("span", {}, x))) : null; };
function openDay(k) {
  if (S.view !== "day") S.prevView = S.view;
  if (S.sel !== k) S.markOpen = false;
  S.sel = k; S.view = "day";
  renderMonth(); renderLegend(); renderDaySheet();
}
// Full-width calendar: Upcoming and Papers move underneath.
function applyWide() {
  $(".grid").classList.toggle("wide", S.wide);
  $(".page").classList.toggle("wide", S.wide);
  const b = $("#expandCal"); b.setAttribute("aria-pressed", String(S.wide));
  b.title = S.wide ? "Back to side-by-side" : "Make the calendar full width";
}
const HOUR = 52;
const toMin = (t) => { const [H, M] = t.split(":").map(Number); return H * 60 + M; };
function renderDay() {
  const cal = $("#cal"); cal.textContent = ""; cal.classList.remove("weeks"); cal.classList.add("dayv");
  const d = pd(S.sel), tw = termOf(d), mk = data.marks.get(S.sel), c = cyc(d);
  const title = $("#monthTitle"); title.textContent = "";
  title.append(mk ? starEl(mk) : "", `${DOWL[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, h("span", {}, tw ? `${tw.term} week ${tw.n}` : String(d.getFullYear())), " ", cycBadge(c) || "");
  const evs = shownEvents().filter((e) => e.date === S.sel);
  const allDay = evs.filter((e) => !e.time), timed = evs.filter((e) => e.time);
  const emo = dayEmoji(evs);
  cal.append(h("div", { class: "allday" },
    h("span", { class: "lbl" }, "All day"),
    allDay.length || emo ? [emo ? h("span", { class: "emo" }, emo) : null, ...allDay.map(dayChip)] : h("span", { class: "none" }, "Nothing all day")));
  // hours shown: 7am to 11pm, stretched to fit anything earlier or later
  let from = 7 * 60, to = 23 * 60;
  const spans = timed.map((e) => {
    const s0 = toMin(e.time); let e0 = e.endTime && toMin(e.endTime) > s0 ? toMin(e.endTime) : s0 + (e.type === "deadline" ? 30 : 60);
    from = Math.min(from, Math.floor(s0 / 60) * 60); to = Math.max(to, Math.ceil(e0 / 60) * 60);
    return { e, s0, e0 };
  }).sort((a, b) => a.s0 - b.s0 || b.e0 - a.e0);
  to = Math.min(to, 24 * 60);
  // side-by-side columns for overlapping entries
  const clusters = []; let cur = null;
  for (const sp of spans) {
    if (!cur || sp.s0 >= cur.end) { cur = { items: [], cols: [], end: 0 }; clusters.push(cur); }
    let col = cur.cols.findIndex((end) => end <= sp.s0);
    if (col < 0) { col = cur.cols.length; cur.cols.push(0); }
    cur.cols[col] = sp.e0; sp.col = col; cur.items.push(sp); cur.end = Math.max(cur.end, sp.e0);
  }
  const grid = h("div", { class: "tgrid", style: `height:${((to - from) / 60) * HOUR}px` });
  for (let m = from; m <= to; m += 60) {
    grid.append(h("div", { class: "hline", style: `top:${((m - from) / 60) * HOUR}px` }, h("span", {}, m < 24 * 60 ? `${pad(m / 60)}:00` : "")));
  }
  for (const cl of clusters) for (const sp of cl.items) {
    const n = cl.cols.length, e = sp.e, ty = typeInfo(e.type);
    const top = ((sp.s0 - from) / 60) * HOUR, height = Math.max(26, ((sp.e0 - sp.s0) / 60) * HOUR - 3);
    grid.append(h("button", { class: "dblock" + (e.done ? " done" : ""), type: "button",
      style: `top:${top}px;height:${height}px;left:calc(var(--gut) + (100% - var(--gut)) * ${sp.col} / ${n});width:calc((100% - var(--gut)) / ${n} - 4px);--c:${paperColor(e.paper) || ty.color || "var(--accent)"}`,
      title: e.title, onclick: () => openEditor(e) },
      h("span", { class: "bt" }, e.time + (e.endTime ? "–" + e.endTime : ""), forYou(e)),
      h("strong", {}, e.title),
      e.location && height > 44 ? h("span", { class: "bl" }, e.location) : null));
  }
  if (S.sel === ds(today0())) {
    const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
    if (nm >= from && nm <= to) grid.append(h("div", { class: "nowline", style: `top:${((nm - from) / 60) * HOUR}px` }));
  }
  cal.append(grid);
}
function dayChip(e) {
  const ty = typeInfo(e.type);
  return h("button", { class: "ev", type: "button", style: `--c:${paperColor(e.paper) || ty.color || "var(--accent)"}`, onclick: () => openEditor(e) },
    h("i"), h("span", { class: "t" }, e.title));
}
function setView(v) {
  if (v === "day" && S.view !== "day") S.prevView = S.view;
  S.view = v; S.anchor = null;
  const d = pd(S.sel); S.month = new Date(d.getFullYear(), d.getMonth(), 1); S.anchor = null;
  try { localStorage.setItem(VKEY, v); } catch {}
  renderMonth(); renderLegend(); renderDaySheet();
}
function stepCal(dir) {
  if (S.view === "day") { S.sel = ds(addDays(pd(S.sel), dir)); S.markOpen = false; renderMonth(); renderLegend(); renderDaySheet(); return; }
  const w = viewWeeks();
  // 2-week blocks snap back to a Week 1 after each step, so they stay in Week 1 + Week 2 pairs.
  if (w) S.anchor = blockStart(addDays(S.anchor || blockStart(pd(S.sel), S.view), dir * 7 * w), S.view);
  else S.month = new Date(S.month.getFullYear(), S.month.getMonth() + dir, 1);
  renderMonth();
}

const TICK = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
const DASH = '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>';
const CARET = '<svg class="ic" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
S.openGroup = null;
function renderFilters() {
  const box = $("#filters"); box.textContent = ""; box.hidden = false;
  const now = new Date(), counts = {};
  for (const e of allEvents()) if (evEnd(e) >= now) counts[e.type] = (counts[e.type] || 0) + 1;
  const typeChip = (t, key) => {
    const id = "flt-" + key, ti = typeInfo(t);
    return [h("input", { type: "checkbox", id, class: "f-in", checked: !S.hidden.has(t),
        onchange: (ev) => { if (ev.target.checked) S.hidden.delete(t); else S.hidden.add(t); saveHidden(); render(); } }),
      h("label", { for: id, class: "fchip", style: `--tc:${ti.color}`, title: `${counts[t] || 0} upcoming` },
        h("span", { class: "box", html: TICK }), ti.plural, h("span", { class: "n" }, String(counts[t] || 0)))];
  };
  box.append(h("span", { class: "f-label" }, "Show"));
  for (const g of groupsList()) {
    const kids = membersOf(g.id), on = kids.filter((t) => !S.hidden.has(t)).length;
    const total = kids.reduce((n, t) => n + (counts[t] || 0), 0), open = S.openGroup === g.id, partial = on > 0 && on < kids.length;
    const gid = "grp-" + g.id;
    const cb = h("input", { type: "checkbox", id: gid, class: "f-in", checked: kids.length > 0 && on === kids.length,
      onchange: () => { if (on === kids.length) kids.forEach((t) => S.hidden.add(t)); else kids.forEach((t) => S.hidden.delete(t)); saveHidden(); render(); } });
    cb.indeterminate = partial;
    const wrap = h("div", { class: "fgroup" + (open ? " open" : "") },
      cb, h("label", { for: gid, class: "fchip group" + (partial ? " partial" : ""), title: `Show or hide everything under ${g.name}` },
        h("span", { class: "box", html: partial ? DASH : TICK }), g.name, h("span", { class: "n" }, String(total))),
      h("button", { class: "caret", type: "button", "aria-expanded": String(open), "aria-label": `What's under ${g.name}`, html: CARET,
        onclick: (ev) => { ev.stopPropagation(); S.openGroup = open ? null : g.id; renderFilters(); } }));
    if (open) wrap.append(h("div", { class: "fmenu", role: "group", "aria-label": g.name },
      kids.length ? kids.flatMap((t) => typeChip(t, g.id + "-" + t)) : h("p", { class: "fmenu-empty" }, "Nothing under this header yet."),
      h("button", { class: "link", type: "button", onclick: () => { S.openGroup = null; openCats(null, g.id); } }, `+ New category under ${g.name}`)));
    box.append(wrap);
  }
  for (const t of ungrouped()) box.append(...typeChip(t, "u-" + t));
  box.append(h("button", { class: "btn sm ghost add-cat", type: "button", onclick: () => openCats() }, "+ New category"));
  box.append(h("button", { class: "link", type: "button", onclick: () => openCats() }, "Edit categories"));
  if (S.hidden.size) box.append(h("button", { class: "link", type: "button", onclick: () => { S.hidden.clear(); saveHidden(); render(); } }, "Show all"));
}
document.addEventListener("click", (e) => { if (S.openGroup && !e.target.closest(".fgroup")) { S.openGroup = null; renderFilters(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.openGroup) { S.openGroup = null; renderFilters(); } });

/* ---------- custom categories ---------- */
let editingCat = null, catDelArmed = null;
function openCats(cat = null, parentHint = null) {
  editingCat = cat; catDelArmed = null;
  $("#cStatus").textContent = "";
  $("#c-name").value = cat ? cat.name : "";
  $("#c-emoji").value = cat ? cat.emoji || "" : "";
  $("#c-name").disabled = false; $("#c-emoji").disabled = false;
  $("#cNameLabel").textContent = cat ? `Rename "${cat.name}"` : "New category";
  $("#cSave").textContent = cat ? "Save changes" : "Add category";
  $("#cCancelEdit").hidden = !cat;
  const builtin = cat && cat.builtin;
  $("#c-name").disabled = !!builtin; $("#c-emoji").disabled = !!builtin;
  if (builtin) { $("#cNameLabel").textContent = `Colour for ${PLURAL[builtin]}`; $("#c-name").value = PLURAL[builtin]; }
  const current = cat ? (cat.builtin ? parentsOf(cat.builtin) : parentsOf(cat.id)) : (parentHint ? [parentHint] : []);
  const ps = $("#cParents"); ps.textContent = "";
  for (const g of groupsList()) ps.append(h("label", { class: "check-label" },
    h("input", { type: "checkbox", name: "cparent", value: g.id, checked: current.includes(g.id) }), g.name));
  if (builtin) $("#cNameLabel").textContent = `${PLURAL[builtin]}: colour and header`;
  renderGroupList();
  const used = new Set([...customCats().map((c) => +c.color), ...Object.keys(TYPES).map(typeColorIndex)]);
  const col = cat ? +cat.color || 0 : [...PALETTE.keys()].find((i) => !used.has(i)) ?? customCats().length % PAL;
  const sw = $("#cSwatches"); sw.textContent = "";
  PALETTE.forEach((c, i) => sw.append(
    h("input", { type: "radio", name: "ccol", id: "ccol" + i, value: String(i), checked: i === col }),
    h("label", { for: "ccol" + i, title: "Colour " + (i + 1), style: `--c:${c}` })));
  renderCatList();
  if (!$("#catDlg").open) $("#catDlg").showModal();
  setTimeout(() => $("#c-name").focus(), 30);
}
function renderCatList() {
  const box = $("#catList"); box.textContent = "";
  const now = new Date();
  box.append(h("div", { class: "cat-sec" }, "Built-in"));
  for (const t of Object.keys(TYPES)) {
    box.append(h("div", { class: "cat-row" },
      h("span", { class: "sw builtin", style: `--c:${palColor(typeColorIndex(t))}` }),
      h("span", { class: "nm" }, PLURAL[t]),
      h("span", { class: "under" }, parentsOf(t).map((p) => groupsList().find((g) => g.id === p)?.name).filter(Boolean).join(", ")),
      h("button", { class: "link", type: "button", onclick: () => openCats({ id: "type:" + t, builtin: t, name: t, color: typeColorIndex(t) }) }, "Edit"),
      data.categories.has("type:" + t) ? h("button", { class: "link", type: "button", onclick: () => resetTypeColor(t) }, "Reset") : h("span")));
  }
  if (customCats().length) box.append(h("div", { class: "cat-sec" }, "Yours"));
  for (const c of customCats()) {
    const n = allEvents().filter((e) => e.type === c.id).length;
    const armed = catDelArmed === c.id;
    box.append(h("div", { class: "cat-row" },
      h("span", { class: "sw", style: `--c:${catColor(c)}` }),
      h("span", { class: "nm" }, c.name, c.emoji ? " " + c.emoji : "", h("small", {}, `${n} entr${n === 1 ? "y" : "ies"}`)),
      h("span", { class: "under" }, parentsOf(c.id).map((p) => groupsList().find((g) => g.id === p)?.name).filter(Boolean).join(", ")),
      h("button", { class: "link", type: "button", onclick: () => openCats(c) }, "Edit"),
      h("button", { class: "link danger", type: "button", onclick: () => deleteCat(c, n) }, armed ? (n ? `Press again: ${n} ${n === 1 ? "entry moves" : "entries move"} to Other` : "Press again to delete") : "Delete")));
  }
}
async function resetTypeColor(t) {
  if (await guard(() => store.removeCategory("type:" + t))) { toast(`${PLURAL[t]} back to its usual colour and header`); openCats(); }
}
async function saveCat(ev) {
  ev.preventDefault();
  if (editingCat && editingCat.builtin) {
    const t = editingCat.builtin, color = +((document.querySelector('input[name="ccol"]:checked') || {}).value || 0);
    if (!store.DEMO && !data.groupsReady) { $("#cStatus").textContent = "Run supabase/groups.sql in Supabase first, then try again."; return; }
    if (await guard(() => store.putCategory({ id: "type:" + t, name: t, color, emoji: "", parents: chosenParents() }))) { toast(`${PLURAL[t]} saved`); openCats(); }
    return;
  }
  const name = $("#c-name").value.trim().replace(/\s+/g, " ");
  if (!name) { $("#c-name").focus(); return; }
  const taken = [...Object.keys(TYPES).flatMap((t) => [TYPES[t].label, PLURAL[t]]), ...customCats().filter((c) => c !== editingCat).map((c) => c.name)]
    .some((x) => x.toLowerCase() === name.toLowerCase());
  if (taken) { $("#cStatus").textContent = `There's already a category called "${name}".`; return; }
  const color = +((document.querySelector('input[name="ccol"]:checked') || {}).value || 0);
  const emoji = $("#c-emoji").value.trim();
  if (!store.DEMO && !data.groupsReady) { $("#cStatus").textContent = "Run supabase/groups.sql in Supabase first, then try again."; return; }
  const c = { ...(editingCat || {}), id: editingCat ? editingCat.id : "c-" + uid().slice(1), name, color, emoji, parents: chosenParents() };
  const was = editingCat;
  if (await guard(() => store.putCategory(c))) { toast(was ? `Saved "${name}"` : `Added "${name}"`); openCats(); }
}
const chosenParents = () => [...document.querySelectorAll('input[name="cparent"]:checked')].map((i) => i.value);

// Main headers: list, add, delete (their categories become standalone tickboxes)
let groupDelArmed = null;
function renderGroupList() {
  const box = $("#groupList"); box.textContent = "";
  for (const g of groupsList()) {
    const n = membersOf(g.id).length, armed = groupDelArmed === g.id;
    box.append(h("div", { class: "cat-row" }, h("span", { class: "sw builtin", style: "--c:var(--accent)" }),
      h("span", { class: "nm" }, g.name, h("small", {}, `${n} inside`)), h("span"),
      h("button", { class: "link danger", type: "button", onclick: () => deleteGroup(g) }, armed ? "Press again to delete" : "Delete")));
  }
}
async function addGroup() {
  const name = $("#g-name").value.trim().replace(/\s+/g, " ");
  if (!name) { $("#g-name").focus(); return; }
  if (!store.DEMO && !data.groupsReady) { $("#cStatus").textContent = "Run supabase/groups.sql in Supabase first, then try again."; return; }
  if (groupsList().some((g) => g.name.toLowerCase() === name.toLowerCase())) { $("#cStatus").textContent = `There's already a header called "${name}".`; return; }
  // first save the default headers if they only exist in code, so the new one sits after them
  if (!data.groups.size) for (const g of DEFAULT_GROUPS) await store.putGroup(g);
  const id = "g-" + uid().slice(1), position = Math.max(0, ...groupsList().map((g) => +g.position || 0)) + 1;
  if (await guard(() => store.putGroup({ id, name, position }))) { $("#g-name").value = ""; toast(`Added header "${name}"`); openCats(editingCat); $("#groupsAdmin").open = true; }
}
async function deleteGroup(g) {
  if (groupDelArmed !== g.id) { groupDelArmed = g.id; renderGroupList(); return; }
  groupDelArmed = null;
  if (!data.groups.size) for (const x of DEFAULT_GROUPS) await store.putGroup(x);
  if (await guard(() => store.removeGroup(g.id))) { toast(`Deleted header "${g.name}"`); openCats(editingCat); $("#groupsAdmin").open = true; }
}
async function deleteCat(c, n) {
  if (catDelArmed !== c.id) { catDelArmed = c.id; renderCatList(); return; }
  catDelArmed = null;
  const moved = allEvents().filter((e) => e.type === c.id).map((e) => ({ ...e, type: "other" }));
  if (moved.length && !(await guard(() => store.putEvents(moved)))) return;
  if (await guard(() => store.removeCategory(c.id))) {
    if (S.hidden.delete(c.id)) saveHidden();
    toast(`Deleted "${c.name}"` + (moved.length ? `; ${moved.length} moved to Other` : ""));
    openCats();
  }
}

function renderLegend() {
  const box = $("#calLegend"); box.textContent = "";
  if (S.view === "day") {
    box.append(h("button", { class: "link", type: "button", onclick: () => setView(S.prevView || "2w") }, `← Back to ${VIEW_NAMES[S.prevView || "2w"].toLowerCase()}`));
    return;
  }
  box.append(cycBadge(1), cycBadge(2),
    h("span", {}, `Fortnight weeks. Week 1 is ${flip() ? "even" : "odd"} term weeks.`),
    h("button", { class: "link", type: "button", onclick: openCycle }, "Change"));
}

S.markOpen = false;
function renderDaySheet() {
  const box = $("#daysheet"); box.textContent = "";
  const d = pd(S.sel), evs = shownEvents().filter((e) => e.date === S.sel), tw = termOf(d), mk = data.marks.get(S.sel);
  box.append(h("div", { class: "card-head" },
    h("h3", {}, mk ? starEl(mk) : null, `${DOWL[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, tw ? h("span", { class: "w" }, `${tw.term} wk ${tw.n}`) : null, " ", cycBadge(cyc(d))),
    h("span", { class: "ds-acts" },
      h("button", { class: "link starlink", type: "button", "aria-expanded": String(S.markOpen), onclick: () => { S.markOpen = !S.markOpen; renderDaySheet(); } },
        h("span", { class: "star", style: `--mc:${mk ? markColor(mk) : "var(--amber)"}`, html: STAR }), mk ? "Edit star" : "Star this day"),
      h("button", { class: "link", type: "button", onclick: () => openEditor(null, S.sel) }, "Add entry"))));
  if (S.markOpen) {
    box.append(h("div", { class: "markbar" },
      MARK_COLORS.map((c, i) => h("button", { class: "mdot" + (mk && +mk.color === i ? " on" : ""), type: "button", style: `--mc:${c}`, title: MARK_NAMES[i],
        "aria-label": `Star in ${MARK_NAMES[i]}`, "aria-pressed": String(!!(mk && +mk.color === i)), html: STAR, onclick: () => setMark(S.sel, i) })),
      h("input", { class: "mnote", id: "markNote", maxlength: "60", placeholder: "Note (optional), e.g. busy day", value: mk ? mk.note : "", "aria-label": "Star note",
        onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); setMark(S.sel, mk ? +mk.color : 0); } } }),
      mk ? h("button", { class: "link danger", type: "button", onclick: () => clearMark(S.sel) }, "Remove") : null));
  } else if (mk && mk.note) {
    box.append(h("p", { class: "mark-note" }, starEl(mk), mk.note));
  }
  if (S.view === "day") return;   // the Day view above already shows this day's entries
  if (!evs.length) box.append(h("p", { class: "none" }, "Nothing scheduled."));
  evs.forEach((e) => box.append(agendaRow(e)));
}
async function setMark(date, color) {
  if (!store.DEMO && !data.marksReady) { toast("Stars need a quick database update first (run supabase/marks.sql)."); return; }
  const note = ($("#markNote")?.value || "").trim();
  if (await guard(() => store.putMark({ date, color, note }))) { S.markOpen = false; renderDaySheet(); toast("Day starred"); }
}
async function clearMark(date) {
  if (await guard(() => store.removeMark(date))) { S.markOpen = false; renderDaySheet(); toast("Star removed"); }
}

/* ---------- planner ---------- */
// Blocks you drop into free time. They're saved as private "Planner block" entries, so they also show on the calendar.
// Layered blocks. A block is built from layers: a place (the base), a task or social/wellbeing activity, and a paper.
// Drop any layer on an empty slot to start a block, or onto a block to add (or swap) that layer.
// Blocks have no fixed length: they drop in at an hour, then you drag the bottom edge to stretch them.
// Stored on the entry as: location = the place, paper = the paper, title = the task (or the place/paper name when there's no task).
const LAYERS = [
  { id: "place", name: "Places", blocks: [
    { key: "mr", label: "Mait Rob", loc: "Maitland Robinson Library", color: 0 },
    { key: "squire", label: "Squire", loc: "Squire Law Library", color: 13 },
    { key: "marshall", label: "Marshall", loc: "Marshall Library", color: 11 },
    { key: "crim", label: "Crim Fac", loc: "Radzinowicz Library (Criminology)", color: 3 },
    { key: "sidgwick", label: "Sidgwick", loc: "Sidgwick Site", color: 7 },
    { key: "college", label: "Other college library", loc: "College library", color: 14 },
    { key: "cafe", label: "Coffee shop", loc: "Coffee shop", color: 15 },
    { key: "home", label: "Home", loc: "Home", color: 9 },
  ] },
  { id: "task", name: "Tasks", blocks: [
    { key: "admin", label: "Admin", color: 2 },
    { key: "supo", label: "Supo work", color: 5 },
    { key: "essay", label: "Essay", color: 4 },
    { key: "reading", label: "Reading", color: 8 },
  ] },
  { id: "social", name: "Social & wellbeing", blocks: [
    { key: "coffee", label: "Coffee", color: 10 },
    { key: "slops", label: "Slops", color: 12 },
    { key: "break", label: "Break", color: 1 },
    { key: "gym", label: "Gym", color: 6 },
  ] },
];
const layerFromName = (n, loc) => ({ places: "place", tasks: "task", "social & wellbeing": "social" })[String(n).toLowerCase()] || (loc ? "place" : "task");
// Your own layers are stored as "block:…" rows in the categories table: name, colour, and [layer, name, place].
const customBlocks = () => [...data.categories.values()].filter((c) => String(c.id).startsWith("block:")).map((c) => {
  const [group = "", , loc = ""] = Array.isArray(c.parents) ? c.parents : [];
  return { key: c.id, label: c.name, loc, color: +c.color || 0, layer: layerFromName(group, loc), custom: true };
});
function blockGroups() {
  const gs = LAYERS.map((g) => ({ ...g, blocks: g.blocks.map((b) => ({ ...b, layer: g.id })) }));
  for (const b of customBlocks()) gs.find((g) => g.id === b.layer).blocks.push(b);
  return gs;
}
const allBlocks = () => blockGroups().flatMap((g) => g.blocks);
const DROP_MINS = 60;
const PSTART = 6 * 60, PEND = 25 * 60, PH = 30;   // planner shows 06:00 to 01:00 the next morning, 30px per hour
const PKEY = "schedulur:plan-weeks";
S.planWeeks = (() => { try { return localStorage.getItem(PKEY) === "1" ? 1 : 2; } catch { return 2; } })();
S.planAnchor = null; S.armed = null;
const hhmm = (m) => { m = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const span = (e) => {
  const a = toMin(e.time);
  let b = e.endTime ? toMin(e.endTime) : a + (e.type === "deadline" ? 30 : 60);
  if (e.endTime && b < a) b += 1440;          // finishes after midnight
  if (b === a) b = a + 60;
  if (e.type === "outing" && a < 9 * 60) b = Math.max(b, 9 * 60);   // early outings: assume you're busy until about 9
  return [a, b];
};
// The planner's day runs past midnight: entries early the next morning count as that night (minutes 1440+).
const nextDay = (k) => ds(addDays(pd(k), 1));
const spanOn = (e, k) => { const [a, b] = span(e); return e.date === k ? [a, b] : [a + 1440, b + 1440]; };
const lateNight = (e, k) => e.date === nextDay(k) && e.time && toMin(e.time) < PEND - 1440;
const placeOf = (e) => (e.location ? allBlocks().find((b) => b.layer === "place" && b.loc === e.location) || { label: e.location, color: 9, layer: "place" } : null);
function taskOf(e) {
  const t = e.title || "", pl = placeOf(e), p = e.paper && data.papers.get(e.paper);
  if (!t || t === "Block" || t === "Study" || (pl && t === pl.label) || (p && (t === p.name || t === p.short))) return null;
  return allBlocks().find((b) => b.layer !== "place" && b.label === t) || { label: t, color: 9, layer: "task" };
}
// The title to store when there's no task: the place, else the paper, else "Block".
const plainTitle = (pl, p) => (pl ? pl.label : p ? p.short || p.name : "Block");
const baseColor = (e) => { const pl = placeOf(e), tk = taskOf(e); return pl ? palColor(pl.color) : tk ? palColor(tk.color) : paperColor(e.paper) || palColor(9); };
function freeGaps(intervals) {
  const xs = intervals.map(([a, b]) => [Math.max(a, PSTART), Math.min(b, PEND)]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  const out = []; let t = PSTART;
  for (const [a, b] of xs) { if (a > t) out.push([t, a]); t = Math.max(t, b); }
  if (t < PEND) out.push([t, PEND]);
  return out;
}
function dayBusy(k, exceptId) {
  const busy = shownEvents().filter((e) => (e.date === k && e.time || lateNight(e, k)) && e.type !== "plan" && e.type !== "todo");
  const plans = allEvents().filter((e) => (e.date === k && e.time || lateNight(e, k)) && e.type === "plan" && e.id !== exceptId);
  return { busy, plans, intervals: [...busy, ...plans].map((e) => spanOn(e, k)) };
}
// Where a planner minute (which can be past midnight) is stored: that date, or the next one.
const stamp = (k, m) => (m >= 1440 ? { date: nextDay(k), time: hhmm(m) } : { date: k, time: hhmm(m) });
// Fit a block of `mins` into the gap between other blocks at (or after) minute `m`; shrinks to fit a smaller gap.
// Calendar entries don't get in the way: a block can run behind them.
const planIntervals = (k, exceptId) => dayBusy(k, exceptId).plans.map((e) => spanOn(e, k));
function fitSlot(k, m, mins, exceptId) {
  const gaps = freeGaps(planIntervals(k, exceptId)).filter(([a, b]) => b - a >= 15);
  const g = gaps.find(([a, b]) => m >= a && m < b) || gaps.find(([a]) => a >= m);
  if (!g) return null;
  const s0 = Math.max(g[0], Math.min(m, g[1] - 15));
  return [s0, Math.min(s0 + mins, g[1])];
}
async function placeBlock(k, m, tpl, paper = "") {
  const fit = fitSlot(k, m, DROP_MINS);
  if (!fit) { toast("That day's already full of blocks."); return; }
  const p = paper && data.papers.get(paper);
  const ev = { id: uid(), type: "plan", scope: "mine", ...stamp(k, fit[0]), endTime: hhmm(fit[1]), remind: 0, links: [], notes: "", done: false, by: me.id,
    title: tpl ? tpl.label : plainTitle(null, p), location: tpl && tpl.layer === "place" ? tpl.loc : "", paper };
  reveal("plan");
  if (await guard(() => store.putEvent(ev))) toast(`Added ${ev.title}. Drop more layers on it, or drag its bottom edge to make it longer.`);
}
// Add or swap one layer on an existing block.
async function mergeLayer(id, tpl) {
  const e = data.events.get(id); if (!e) return;
  const tk = taskOf(e), p = e.paper && data.papers.get(e.paper);
  let next;
  if (tpl.layer === "place") next = keepIt({ ...e, location: tpl.loc, title: tk ? tk.label : tpl.label });
  else next = keepIt({ ...e, title: tpl.label });
  if (await guard(() => store.putEvent(next))) toast(tpl.layer === "place" ? `Moved to ${tpl.label}` : `${tpl.label} added`);
}
// Stretch or shrink a block by dragging its bottom edge (15-minute steps, up to the next block).
function startResize(ev, e, blk, col, k) {
  ev.preventDefault(); ev.stopPropagation();
  const [a, b0] = spanOn(e, k);
  const nextBusy = Math.min(PEND, ...planIntervals(k, e.id).map(([x]) => x).filter((x) => x > a));
  const limit = Math.max(a + 15, nextBusy);
  let end = b0;
  blk.draggable = false; blk.classList.add("resizing");
  const handle = ev.currentTarget; try { handle.setPointerCapture(ev.pointerId); } catch {}
  const label = blk.querySelector(".bt");
  const move = (pe) => {
    const y = pe.clientY - col.getBoundingClientRect().top;
    end = Math.max(a + 15, Math.min(limit, PSTART + Math.round(((y / PH) * 60) / 15) * 15));
    blk.style.height = `${Math.max(((end - Math.max(a, PSTART)) / 60) * PH - 2, 12)}px`;
    if (label) label.textContent = `${hhmm(a)}–${hhmm(end)}`;
  };
  const up = async () => {
    handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up);
    S.justResized = true; setTimeout(() => { S.justResized = false; }, 250);
    if (end !== b0) await guard(() => store.putEvent(keepIt({ ...e, endTime: hhmm(end) }))); else renderPlanner();
  };
  handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up); handle.addEventListener("pointercancel", up);
}
async function moveBlock(id, k, m) {
  const e = data.events.get(id); if (!e) return;
  const [a, b] = span(e), fit = fitSlot(k, m, b - a, id);
  if (!fit) { toast("There's already a block there."); return; }
  await guard(() => store.putEvent(keepIt({ ...e, ...stamp(k, fit[0]), endTime: hhmm(fit[1]) })));
}
async function assignPaper(id, paperId) {
  const e = data.events.get(id), p = data.papers.get(paperId); if (!e || !p) return;
  const tk = taskOf(e), pl = placeOf(e);
  const next = keepIt({ ...e, paper: paperId, title: tk ? tk.label : plainTitle(pl, p) });
  if (await guard(() => store.putEvent(next))) toast(`${p.short || p.name} added`);
}
const DND = "application/x-diary";
let dragScroll = { v: 0, raf: 0, until: 0 };
function edgeScroll(ev) {
  if (S.tab !== "plan") return;
  const EDGE = 90, top = 70, y = ev.clientY, hgt = innerHeight;
  dragScroll.v = y < top + EDGE ? -Math.ceil(((top + EDGE - y) / EDGE) * 22) : y > hgt - EDGE ? Math.ceil(((y - (hgt - EDGE)) / EDGE) * 22) : 0;
  dragScroll.until = performance.now() + 120;   // stop if dragover stops arriving (drag ended or left the window)
  if (dragScroll.v && !dragScroll.raf) {
    const step = () => {
      if (!dragScroll.v || performance.now() > dragScroll.until) { dragScroll.raf = 0; return; }
      scrollBy(0, dragScroll.v); dragScroll.raf = requestAnimationFrame(step);
    };
    dragScroll.raf = requestAnimationFrame(step);
  }
}
document.addEventListener("dragover", edgeScroll);
document.addEventListener("dragend", () => { dragScroll.v = 0; });
document.addEventListener("drop", () => { dragScroll.v = 0; });
const dragData = (ev, obj) => { ev.dataTransfer.setData(DND, JSON.stringify(obj)); ev.dataTransfer.setData("text/plain", obj.label || ""); ev.dataTransfer.effectAllowed = "copyMove"; };
const readDrag = (ev) => { try { return JSON.parse(ev.dataTransfer.getData(DND)); } catch { return null; } };
function arm(obj) { S.armed = S.armed && S.armed.kind === obj.kind && S.armed.id === obj.id ? null : obj; renderPlanner(); }
function brick(label, sub, color, obj) {
  const on = S.armed && S.armed.kind === obj.kind && S.armed.id === obj.id;
  return h("button", { class: "brick" + (on ? " armed" : ""), type: "button", draggable: "true", style: `--c:${color}`, "aria-pressed": String(on),
    title: on ? "Now tap a time in the planner" : "Drag onto the planner, or tap then tap a time",
    ondragstart: (ev) => dragData(ev, { ...obj, label }), onclick: () => arm(obj) },
    h("span", { class: "studs", "aria-hidden": "true" }), h("strong", {}, label), sub ? h("small", {}, sub) : null);
}
function renderPlanner() {
  if (S.tab !== "plan" || !S.inApp) return;
  const weeks = S.planWeeks;
  if (!S.planAnchor) S.planAnchor = blockStart(today0(), weeks === 2 ? "2w" : "1w");
  const start = S.planAnchor, end = addDays(start, weeks * 7 - 1), t1 = termOf(start), t2 = termOf(end);
  for (const b of document.querySelectorAll("#planRange button")) b.setAttribute("aria-pressed", String(+b.dataset.r === weeks));
  const title = $("#planTitle"); title.textContent = "";
  title.append(`${start.getDate()} ${MONTHS[start.getMonth()].slice(0, 3)} – ${end.getDate()} ${MONTHS[end.getMonth()].slice(0, 3)}`,
    h("span", {}, t1 && t2 && t1.term === t2.term ? (t1.n === t2.n ? `${t1.term} week ${t1.n}` : `${t1.term} weeks ${t1.n}–${t2.n}`) : String(end.getFullYear())));

  // tray
  renderStudyPanel(); renderSavedPlans(); renderStudySummary();
  const bricks = $("#bricks"); bricks.textContent = "";
  for (const g of blockGroups()) {
    bricks.append(h("div", { class: "brick-group" },
      h("div", { class: "bg-head" }, h("span", {}, g.name)),
      h("div", { class: "brick-scroll", tabindex: "0", "aria-label": g.name },
        g.blocks.map((b) => brick(b.label, "", palColor(b.color), { kind: "tpl", id: b.key })))));
  }
  const pb = $("#paperBricks"); pb.textContent = "";
  if (!papersList().length) pb.append(h("p", { class: "tray-tip" }, "Add papers on the Calendar tab to see them here."));
  for (const p of papersList()) pb.append(brick(p.short || p.name, p.short ? p.name : "", paperColor(p.id), { kind: "paper", id: p.id }));
  $("#trayTip").classList.toggle("armed", !!S.armed);
  $("#trayTip").textContent = S.armed ? "Now tap a time in the planner (tap the block again to cancel)." : "Start a block with any layer, then drop more onto it: a place, a task and a paper. Drag its bottom edge to set the length. On a phone, tap a layer, then tap a time or a block.";

  // grid: one row per week, a column per day
  const grid = $("#planGrid"); grid.textContent = "";
  const height = ((PEND - PSTART) / 60) * PH, tkey = ds(today0()), now = new Date();
  let planned = 0; const perPaper = new Map(), perTask = new Map();
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(start, w * 7), tw = termOf(ws), c = cyc(ws);
    const row = h("div", { class: "pweek" });
    row.append(h("div", { class: "pwk" }, tw ? [h("b", {}, String(tw.n)), cycBadge(c)] : ""));
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i), k = ds(d);
      row.append(h("div", { class: "phd" + (k === tkey ? " today" : "") }, h("span", { class: "dn" }, DOW[d.getDay()]), h("span", { class: "dd" }, String(d.getDate())),
        data.marks.get(k) ? starEl(data.marks.get(k)) : null));
    }
    row.append(h("div", { class: "pgut", style: `height:${height}px` },
      [...Array((PEND - PSTART) / 60 + 1).keys()].map((i) => h("span", { style: `top:${i * PH}px` }, hhmm(PSTART + i * 60).replace(":00", "")))));
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i), k = ds(d), { busy, plans, intervals } = dayBusy(k);
      const allDay = shownEvents().filter((e) => e.date === k && !e.time && e.type !== "plan" && e.type !== "todo");
      const col = h("div", { class: "pday" + (k === tkey ? " today" : "") + (d < today0() ? " past" : ""), style: `height:${height}px`,
        "data-date": k, title: allDay.map((e) => e.title).join(", ") || null,
        ondragover: (ev) => { if (ev.dataTransfer.types.includes(DND)) { ev.preventDefault(); col.classList.add("over"); } },
        ondragleave: () => col.classList.remove("over"),
        ondrop: (ev) => { ev.preventDefault(); col.classList.remove("over"); const o = readDrag(ev); if (o) dropOn(k, minuteAt(ev, col), o); },
        onclick: (ev) => { if (S.armed && !ev.target.closest(".pblock, .pbusy")) { const o = S.armed; S.armed = null; dropOn(k, minuteAt(ev, col), o); } } });
      for (let hr = 1; hr < (PEND - PSTART) / 60; hr++) col.append(h("i", { class: "ph", style: `top:${hr * PH}px` }));
      for (const [a, b] of freeGaps(intervals)) if (b - a >= 30) {
        col.append(h("div", { class: "pfree", style: `top:${((a - PSTART) / 60) * PH}px;height:${((b - a) / 60) * PH}px` },
          b - a >= 60 ? h("span", {}, `${Math.round((b - a) / 30) / 2} h free`) : null));
      }
      for (const e of busy) {
        const [a, b] = spanOn(e, k); if (b <= PSTART || a >= PEND) continue;
        const top = ((Math.max(a, PSTART) - PSTART) / 60) * PH, hgt = ((Math.min(b, PEND) - Math.max(a, PSTART)) / 60) * PH;
        const onPlan = plans.some((x) => { const [c, d2] = spanOn(x, k); return c < b && d2 > a; });
        col.append(h("button", { class: "pbusy" + (onPlan ? " onplan" : ""), type: "button", style: `top:${top}px;height:${Math.max(hgt - 2, 10)}px;--c:${paperColor(e.paper) || typeInfo(e.type).color}`,
          title: `${e.time}${e.endTime ? "–" + e.endTime : ""} ${e.title}`,
          onclick: (ev) => { ev.stopPropagation(); if (S.armed) { const o = S.armed; S.armed = null; dropOn(k, minuteAt(ev, col), o); } else openEditor(e); } }, hgt >= 22 ? e.title : ""));
      }
      for (const e of plans) {
        const [a, b] = spanOn(e, k); if (b <= PSTART || a >= PEND) continue;
        planned += b - a;
        if (e.paper) perPaper.set(e.paper, (perPaper.get(e.paper) || 0) + (b - a));
        { const t = taskOf(e); if (t) perTask.set(t.label, { color: t.color, mins: (perTask.get(t.label)?.mins || 0) + (b - a) }); }
        const top = ((Math.max(a, PSTART) - PSTART) / 60) * PH, hgt = ((Math.min(b, PEND) - Math.max(a, PSTART)) / 60) * PH;
        const p = e.paper && data.papers.get(e.paper), pl = placeOf(e), tk = taskOf(e);
        const blk = h("button", { class: "pblock" + (e.seriesId === AUTO ? " auto" : ""), type: "button", draggable: "true", style: `top:${top}px;height:${Math.max(hgt - 2, 12)}px;--c:${baseColor(e)}`,
          title: `${e.time}–${e.endTime} ` + [pl?.label, tk?.label, p ? p.short || p.name : ""].filter(Boolean).join(" · "),
          ondragstart: (ev) => { ev.stopPropagation(); dragData(ev, { kind: "move", id: e.id, label: e.title }); },
          ondragover: (ev) => { if (ev.dataTransfer.types.includes(DND)) { ev.preventDefault(); ev.stopPropagation(); blk.classList.add("over"); } },
          ondragleave: () => blk.classList.remove("over"),
          ondrop: (ev) => { const o = readDrag(ev); blk.classList.remove("over"); if (o && (o.kind === "paper" || o.kind === "tpl")) { ev.preventDefault(); ev.stopPropagation(); layerOnto(e.id, o); } },
          onclick: (ev) => { ev.stopPropagation(); if (S.justResized) return; if (S.armed) { const o = S.armed; S.armed = null; layerOnto(e.id, o); } else openEditor(e); } },
          h("span", { class: "studs", "aria-hidden": "true" }),
          // short blocks: every layer on one line; taller ones: the place, then task and paper as chips
          hgt >= 14 && hgt < 44 ? h("strong", { class: "one" }, [pl?.label, tk?.label, p ? p.short || p.name : ""].filter(Boolean).join(" · ") || e.title) : null,
          hgt >= 44 ? h("strong", {}, pl ? pl.label : tk ? tk.label : p ? p.short || p.name : e.title) : null,
          hgt >= 44 ? h("span", { class: "lchips" },
            pl && tk ? h("span", { class: "lchip", style: `--lc:${palColor(tk.color)}` }, tk.label) : null,
            p && (pl || tk) ? h("span", { class: "lchip", style: `--lc:${paperColor(p.id)}` }, p.short || p.name) : null) : null,
          hgt >= 58 ? h("small", { class: "bt" }, `${e.time}–${e.endTime}`) : null);
        blk.append(h("span", { class: "rz", title: "Drag to change the length", "aria-hidden": "true", onpointerdown: (ev) => startResize(ev, e, blk, col, k), onclick: (ev) => ev.stopPropagation() }));
        col.append(blk);
      }
      const cmp = comparing();
      if (cmp) for (const g of cmp.blocks.filter((g) => g.date === k && g.time)) {
        const [a, b] = span(g); if (b <= PSTART || a >= PEND) continue;
        const p = g.paper && data.papers.get(g.paper);
        col.append(h("div", { class: "pghost", style: `top:${((Math.max(a, PSTART) - PSTART) / 60) * PH}px;height:${Math.max(((Math.min(b, PEND) - Math.max(a, PSTART)) / 60) * PH - 2, 10)}px;--c:${paperColor(g.paper) || "var(--muted)"}`,
          title: `Saved plan: ${g.time}–${g.endTime} ${p ? p.short || p.name : g.title}` }, h("span", {}, p ? p.short || p.name : g.title)));
      }
      if (k === tkey || nextDay(k) === tkey) { const nm = now.getHours() * 60 + now.getMinutes() + (k === tkey ? 0 : 1440); if (nm > PSTART && nm < PEND) col.append(h("div", { class: "pnow", style: `top:${((nm - PSTART) / 60) * PH}px` })); }
      row.append(col);
    }
    grid.append(row);
  }
  // summary
  const sum = $("#planSum"); sum.textContent = "";
  sum.append(h("div", { class: "card-head sub" }, h("h2", {}, "Planned"), h("span", { class: "count" }, `${Math.round(planned / 30) / 2} h`)));
  if (!perPaper.size) sum.append(h("p", { class: "tray-tip" }, planned ? "Drop papers onto your blocks to see hours per paper." : "Nothing planned in these dates yet."));
  for (const [pid, mins] of [...perPaper].sort((x, y) => y[1] - x[1])) {
    const p = data.papers.get(pid); if (!p) continue;
    sum.append(h("div", { class: "psum-row", style: `--c:${paperColor(pid)}` }, h("span", { class: "sw" }), h("span", {}, p.short || p.name), h("b", {}, `${Math.round(mins / 30) / 2} h`)));
  }
  if (perTask.size) sum.append(h("div", { class: "psum-sub" }, "By task"));
  for (const [label, t] of [...perTask].sort((x, y) => y[1].mins - x[1].mins)) {
    sum.append(h("div", { class: "psum-row", style: `--c:${palColor(t.color)}` }, h("span", { class: "sw" }), h("span", {}, label), h("b", {}, `${Math.round(t.mins / 30) / 2} h`)));
  }
}
function minuteAt(ev, col) {
  const y = ev.clientY - col.getBoundingClientRect().top;
  return Math.max(PSTART, Math.min(PEND - 15, PSTART + Math.round(((y / PH) * 60) / 15) * 15));
}
function layerOnto(id, o) {
  if (o.kind === "paper") return assignPaper(id, o.id);
  const t = allBlocks().find((b) => b.key === o.id); if (t) return mergeLayer(id, t);
}
function dropOn(k, m, o) {
  if (o.kind === "tpl") { const t = allBlocks().find((b) => b.key === o.id); if (t) placeBlock(k, m, t); }
  else if (o.kind === "paper") placeBlock(k, m, null, o.id);
  else if (o.kind === "move") moveBlock(o.id, k, m);
  else renderPlanner();
}
// ── Suggested study plan ──
// Suggestions are ordinary planner blocks marked with this series id, so they can be edited like any other.
// Touching one (move, resize, new layer) makes it yours, and "Suggest a plan" / "Clear" leave it alone.
const AUTO = "auto-study", SKEY = "schedulur-study";
S.study = (() => { try { return { from: 9, to: 22, cap: 6, locked: false, ...JSON.parse(localStorage.getItem(SKEY) || "{}") }; } catch { return { from: 9, to: 22, cap: 6, locked: false }; } })();
const saveStudy = () => { try { localStorage.setItem(SKEY, JSON.stringify(S.study)); } catch {} };
const keepIt = (e) => (e.seriesId === AUTO ? { ...e, seriesId: "" } : e);
const isDiss = (p) => p.id === "p-siil" || /^diss$/i.test(p.short || "") || /select issues/i.test(p.name || "");
function renderStudyPanel() {
  // times in 15-minute steps (stored as hours, e.g. 9.25 = 9:15am)
  const hr = (x) => {
    if (x === 24) return "midnight";
    const H = Math.floor(x), M = Math.round((x - H) * 60), h12 = H % 12 || 12;
    return `${h12}${M ? ":" + pad(M) : ""}${H >= 12 ? "pm" : "am"}`;
  };
  const steps = (a, b) => [...Array((b - a) * 4 + 1).keys()].map((i) => a + i / 4);
  const fill = (sel, opts, v) => { sel.textContent = ""; for (const [val, lab] of opts) sel.append(h("option", { value: String(val) }, lab)); sel.value = String(v); };
  fill($("#spFrom"), steps(6, 13).map((x) => [x, hr(x)]), S.study.from);
  fill($("#spTo"), steps(15, 24).map((x) => [x, hr(x)]), S.study.to);
  fill($("#spCap"), [...[3, 4, 5, 6, 7, 8, 9, 10].map((x) => [x, `${x} h`]), [0, "No limit"]], S.study.cap);
  $("#spCap").nextElementSibling.hidden = !S.study.cap;   // "a day" reads oddly after "No limit"
  $("#spLocked").checked = !!S.study.locked;
  $("#spLockTip").hidden = !S.study.locked;
}
// Under the tool: the plan in words, a line per day ("Mon 12  EU 9am–5pm · Equity 5–10pm") and hours per paper.
function renderStudySummary() {
  const box = $("#spSummary"); if (!box || !S.planAnchor) return;
  box.textContent = "";
  const t12 = (m) => { m = ((m % 1440) + 1440) % 1440; const H = Math.floor(m / 60), M = m % 60, h = H % 12 || 12; return `${h}${M ? ":" + pad(M) : ""}`; };
  const ap = (m) => (((m % 1440) + 1440) % 1440 >= 720 ? "pm" : "am");
  const range = (a, b) => (ap(a) === ap(b) ? `${t12(a)}–${t12(b)}${ap(b)}` : `${t12(a)}${ap(a)}–${t12(b)}${ap(b)}`);
  const days = [], totals = new Map(), weekMins = [];
  for (let i = 0; i < S.planWeeks * 7; i++) {
    const d = addDays(S.planAnchor, i), k = ds(d), w = Math.floor(i / 7);
    if (i % 7 === 0) { weekMins[w] = 0; if (S.planWeeks > 1) days.push({ week: w, d }); }
    const blocks = allEvents().filter((e) => e.type === "plan" && e.paper && (e.date === k && e.time || lateNight(e, k)))
      .map((e) => ({ e, s: spanOn(e, k) })).sort((x, y) => x.s[0] - y.s[0]);
    if (!blocks.length) continue;
    // neighbouring blocks of the same paper read as one stretch
    const parts = [];
    for (const { e, s: [a, b] } of blocks) {
      const last = parts[parts.length - 1];
      if (last && last.paper === e.paper && a - last.b <= 30) last.b = Math.max(last.b, b); else parts.push({ paper: e.paper, a, b });
      totals.set(e.paper, (totals.get(e.paper) || 0) + (b - a)); weekMins[w] += b - a;
    }
    days.push(h("li", {}, h("span", { class: "sp-day" }, `${DOWL[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`),
      h("ul", { class: "sp-parts" }, parts.map((x) => {
        const p = data.papers.get(x.paper), hrs = Math.round((x.b - x.a) / 30) / 2;
        return h("li", { style: `--c:${paperColor(x.paper)}` }, h("i"), h("b", {}, p ? p.short || p.name : "Study"),
          h("span", {}, range(x.a, x.b)), h("small", {}, `${hrs}h`));
      }))));
  }
  // week headings (two-week view) carry that week's hours; drop any for weeks with nothing planned
  const rows = days.filter((x, n) => !x.week && x.week !== 0 || (days[n + 1] && days[n + 1].week === undefined))
    .map((x) => (x.week === undefined ? x : (() => {
      const tw = termOf(x.d);
      return h("li", { class: "sp-week" }, h("span", {}, tw ? `${tw.term} week ${tw.n}` : `Week of ${x.d.getDate()} ${MONTHS[x.d.getMonth()].slice(0, 3)}`),
        h("b", {}, `${Math.round(weekMins[x.week] / 30) / 2}h`));
    })()));
  box.hidden = !rows.some((x) => !x.classList.contains("sp-week")) && !comparing();
  if (box.hidden) return;
  const all = weekMins.reduce((m, v) => m + v, 0);
  const cmp = comparing(), was = new Map();
  if (cmp) for (const g of cmp.blocks) if (g.paper && g.time) was.set(g.paper, (was.get(g.paper) || 0) + blockMins(g));
  const ids = [...new Set([...totals.keys(), ...was.keys()])].sort((x, y) => (totals.get(y) || 0) - (totals.get(x) || 0));
  const tot = ids.map((pid) => {
    const m = totals.get(pid) || 0, label = data.papers.get(pid)?.short || data.papers.get(pid)?.name || "Study";
    if (!cmp) return h("span", { class: "sp-tot", style: `--c:${paperColor(pid)}` }, h("i"), `${label} ${Math.round(m / 30) / 2}h`);
    const w = was.get(pid) || 0, diff = Math.round((m - w) / 30) / 2;
    return h("span", { class: "sp-tot", style: `--c:${paperColor(pid)}` }, h("i"), `${label} ${Math.round(m / 30) / 2}h`,
      h("small", { class: diff > 0 ? "up" : diff < 0 ? "down" : "" }, ` plan ${Math.round(w / 30) / 2}h${diff ? ` · ${diff > 0 ? "+" : "−"}${Math.abs(diff)}h` : " · same"}`));
  });
  // weekly hours as big tiles on the right (and the overall total when showing two weeks)
  const hrs = (m) => `${Math.round(m / 30) / 2}h`;
  const tiles = weekMins.map((m, n) => {
    const d = addDays(S.planAnchor, n * 7), tw = termOf(d);
    return h("div", { class: "sp-tile" }, h("span", { class: "n" }, hrs(m)), h("span", { class: "l" }, tw ? `${tw.term} wk ${tw.n}` : `w/c ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`));
  });
  if (weekMins.length > 1) tiles.push(h("div", { class: "sp-tile total" }, h("span", { class: "n" }, hrs(all)), h("span", { class: "l" }, "Total")));
  box.append(h("div", { class: "sp-top" },
    h("div", { class: "sp-sum-head" }, h("strong", {}, "Your plan"),
      cmp ? h("span", { class: "sp-cmp" }, `Comparing with “${cmp.name}”: dashed outlines on the planner are the saved plan. `,
        h("button", { class: "link", type: "button", onclick: () => { S.compare = null; renderPlanner(); } }, "Stop comparing")) : null,
      h("span", { class: "sp-sub" }, cmp ? "Hours per paper: now vs saved plan" : "Hours per paper"), h("div", { class: "sp-tots" }, tot)),
    h("div", { class: "sp-tiles" }, tiles)),
    h("ul", { class: "sp-days" }, rows));
}
// ── Saved plans: a named snapshot of the planner's blocks, to compare against later ──
S.compare = null;   // id of the saved plan being compared, if any
const blockMins = (b) => { const [a, z] = span(b); return z - a; };
function renderSavedPlans() {
  const box = $("#spSaved"); if (!box) return;
  box.textContent = "";
  const list = data.savedPlans || [];
  if (S.compare && !list.some((x) => x.id === S.compare)) S.compare = null;
  box.hidden = !list.length;
  if (!list.length) return;
  box.append(h("span", { class: "sp-saved-h" }, "Saved plans"));
  const fmtShort = (k) => { const d = pd(k); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
  for (const p of list) {
    const on = S.compare === p.id, end = ds(addDays(pd(p.start), p.weeks * 7 - 1));
    box.append(h("span", { class: "sp-chip" + (on ? " on" : "") },
      h("button", { type: "button", "aria-pressed": String(on), title: on ? "Stop comparing" : "Compare with your planner now",
        onclick: () => { S.compare = on ? null : p.id; if (!on) { S.planAnchor = pd(p.start); S.planWeeks = p.weeks; } renderPlanner(); } },
        h("b", {}, p.name), h("small", {}, `${fmtShort(p.start)}–${fmtShort(end)}`)),
      h("button", { type: "button", class: "x", "aria-label": `Delete saved plan ${p.name}`, title: "Delete",
        onclick: async () => { if (await guard(() => store.removeSavedPlan(p.id))) toast(`Deleted "${p.name}"`); } }, "×")));
  }
}
const comparing = () => (S.compare && (data.savedPlans || []).find((x) => x.id === S.compare)) || null;
async function saveCurrentPlan(ev) {
  ev.preventDefault();
  const name = $("#spName").value.trim(); if (!name) { $("#spName").focus(); return; }
  if (!store.DEMO && !data.savedReady) { toast("Run supabase/saved-plans.sql in Supabase first."); return; }
  const a = ds(S.planAnchor), z = ds(addDays(S.planAnchor, S.planWeeks * 7 - 1));
  const blocks = allEvents().filter((e) => e.type === "plan" && e.date >= a && e.date <= z && !e.todo)
    .map((e) => ({ date: e.date, time: e.time, endTime: e.endTime, paper: e.paper || "", title: e.title, location: e.location || "" }));
  if (!blocks.length) { toast("Nothing planned in these dates to save."); return; }
  const p = { id: "sp" + uid().slice(1), name, start: a, weeks: S.planWeeks, blocks, at: new Date().toISOString() };
  $("#spSaveForm").hidden = true; $("#spName").value = "";
  if (!(await guard(() => store.savePlan(p)))) return;
  // Saving puts the suggestions on the planner for good: they become ordinary blocks you can change through the week,
  // and suggesting again only fills the time around them.
  const keep = allEvents().filter((e) => e.type === "plan" && e.seriesId === AUTO && e.date >= a && e.date <= z).map((e) => ({ ...e, seriesId: "" }));
  if (keep.length) await guard(() => store.putEvents(keep));
  toast(`Saved "${name}" and put it on your planner. Click its name any time to compare.`);
}

// Small, repeatable jitter so plans vary from week to week without being random on every click.
const jitter = (key) => { let n = 0; for (const ch of key) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return (n % 1000) / 1000; };

function suggestStudy() {
  if (store.readOnly()) return;
  const papers = papersList(); if (!papers.length) { toast("Add your papers on the Calendar tab first."); return; }
  const { from, to, cap, locked } = S.study, W0 = from * 60, W1 = to * 60, CAP = cap ? cap * 60 : Infinity;   // cap 0 = no limit
  const start = S.planAnchor, days = S.planWeeks * 7, now = new Date();
  const rangeKeys = [...Array(days).keys()].map((i) => ds(addDays(start, i)));
  // supervisions drive the priorities
  const supos = [...data.events.values()].filter((e) => e.type === "supervision" && e.paper && e.time && isDate(e.date))
    .map((e) => ({ paper: e.paper, st: +evStart(e), en: +evEnd(e) }));
  // hard obstacles: in locked-in mode only supervisions and exams; otherwise every timed entry. Your own blocks always.
  const HARD = new Set(["supervision", "exam"]);
  // 1. Each day's free time as stretches: one continuous block per gap between commitments, no breaks.
  //    A stretch that runs into the evening is split at 5pm, so the daytime and the evening can be different subjects.
  const EVE = 17 * 60;
  const stretches = [];
  for (const k of rangeKeys) {
    if (pd(k) < today0()) continue;
    const events = shownEvents().filter((e) => (e.date === k && e.time || lateNight(e, k)) && e.type !== "plan" && e.type !== "todo" && (!locked || HARD.has(e.type)));
    const mine = allEvents().filter((e) => e.type === "plan" && e.seriesId !== AUTO && (e.date === k && e.time || lateNight(e, k)));
    const blocked = [...events.map((e) => { const [a, b] = spanOn(e, k); return [a - 15, b + 15]; }), ...mine.map((e) => spanOn(e, k))];
    if (k === ds(now)) blocked.push([0, Math.ceil((now.getHours() * 60 + now.getMinutes() + 15) / 15) * 15]);   // today: from now on
    const day = [];
    for (const [a0, b0] of freeGaps(blocked)) {
      const a = Math.ceil(Math.max(a0, W0) / 15) * 15, b = Math.floor(Math.min(b0, W1) / 15) * 15;
      if (b - a < 60) continue;
      // squeezed between two things (not the start or end of the day): leave short ones free
      const squeezed = a0 > W0 && b0 < W1;
      if (a < EVE && b > EVE && EVE - a >= 90 && b - EVE >= 90) {
        day.push({ k, a, b: EVE, squeezed, eve: false }, { k, a: EVE, b, squeezed, eve: true });
      } else day.push({ k, a, b, squeezed, eve: a >= EVE - 60 });
    }
    // 2. Keep the best stretches up to the daily cap: the evening before a supervision, then the longest
    //    stretches (evenings nudged up); short squeezed gaps only if the day would otherwise be thin.
    const supoTomorrow = supos.some((x) => ds(new Date(x.st)) === nextDay(k));
    const worth = (x) => (supoTomorrow && x.eve ? 100 : 0) + (x.b - x.a) / 60 + (x.eve ? 1.5 : 0) - (x.squeezed && x.b - x.a < 105 ? 50 : 0);
    const picked = [...day].sort((p, q) => worth(q) - worth(p)).filter((x) => !(x.squeezed && x.b - x.a < 105) || CAP !== Infinity);
    // share the day's hours out: each stretch first gets up to half the cap (so a free day is half one subject,
    // half another), then any hours left over lengthen the best stretches. Scraps under 90 minutes are dropped.
    const len = new Map();
    // blocks already on the planner that day (saved plans, your own) count towards the day's hours
    let used = mine.reduce((m, e) => { const [a1, b1] = spanOn(e, k); return m + (b1 - a1); }, 0);
    const share = CAP === Infinity ? Infinity : Math.max(120, Math.round(CAP / 2 / 15) * 15);
    // The cap is a guide, not a hard stop: if a stretch only runs up to 90 minutes past it, take the whole stretch.
    const ROUND_UP = 90, upTo = (x, l) => (x.b - x.a - l <= ROUND_UP ? x.b - x.a : l);
    for (const x of picked) {
      const short = x.squeezed && x.b - x.a < 105;
      if (used >= CAP || (short && used >= CAP / 2)) continue;
      const l = upTo(x, Math.min(x.b - x.a, share, CAP - used));
      if (l >= 90 || (l >= 60 && l === x.b - x.a)) { len.set(x, l); used += l; }
    }
    for (const x of picked) if (len.has(x) && used < CAP) {
      const l = upTo(x, len.get(x) + Math.min(x.b - x.a - len.get(x), CAP - used));
      used += l - len.get(x); len.set(x, l);
    }
    for (const [x, l] of len) {
      // trimmed: an evening keeps its start, a daytime stretch keeps its end (so it runs into the evening)
      const seg = x.eve || l === x.b - x.a ? { ...x, b: x.a + l } : { ...x, a: x.b - l };
      stretches.push({ ...seg, at: +pd(k) + seg.a * 6e4 });
    }
  }
  if (!stretches.length) {
    const kept = allEvents().some((e) => e.type === "plan" && e.seriesId !== AUTO && rangeKeys.includes(e.date));
    toast(kept ? "Your planner already has your daily hours in these dates. Raise “Up to”, or clear some blocks to suggest again."
      : locked ? "No free time left in these dates." : "No free time left in these dates. Try locked in mode, or a longer day.");
    return;
  }
  stretches.sort((x, y) => x.at - y.at);

  // 3. Two subjects a day at most: one for the daytime, one for the evening. Every daytime stretch is the
  //    daytime subject (after a lecture or lunch you go back to it), every evening stretch the evening subject.
  const H = 36e5;
  const units = [];
  for (const x of stretches) {
    const id = `${x.k}#${x.eve ? "e" : "d"}`;
    let u = units.find((v) => v.id === id);
    if (!u) units.push((u = { id, k: x.k, eve: x.eve, parts: [], at: x.at }));
    u.parts.push(x);
  }
  for (const u of units) { u.len = u.parts.reduce((m, x) => m + (x.b - x.a), 0) / 60; u.end = Math.max(...u.parts.map((x) => +pd(x.k) + x.b * 6e4)); }
  const hours = new Map(papers.map((p) => [p.id, 0]));
  const other = (u) => units.find((v) => v !== u && v.k === u.k);
  // the daytime and evening of one day: different subjects when one runs straight into the other, and preferably anyway
  const touches = (u, v) => v && u.parts.some((x) => v.parts.some((y) => x.b === y.a || x.a === y.b));
  const ok = (u, pid) => { const v = other(u); return !(touches(u, v) && v.paper === pid); };
  const set = (u, pid) => { if (u.paper) hours.set(u.paper, hours.get(u.paper) - u.len); u.paper = pid; hours.set(pid, hours.get(pid) + u.len); };
  // the evening before a supervision goes to that paper, and stays that way
  for (const u of units) {
    if (!u.eve) continue;
    const t = supos.filter((y) => ds(new Date(y.st)) === nextDay(u.k)).sort((y, z) => y.st - z.st)[0];
    if (t && papers.some((q) => q.id === t.paper)) { set(u, t.paper); u.fixed = true; }
  }
  const urgency = (u, p) => {
    if (isDiss(p)) return 0;
    const next = supos.filter((y) => y.paper === p.id && y.st >= u.end).sort((y, z) => y.st - z.st)[0];
    const prev = supos.filter((y) => y.paper === p.id && y.en <= u.at).sort((y, z) => z.en - y.en)[0];
    let v = 0;
    if (next) { const h2 = (next.st - u.end) / H; v += h2 <= 30 ? 2 : h2 <= 72 ? 1 : 0; }
    if (prev && u.at - prev.en < 20 * H) v -= 2;          // you've just had that supervision
    return v;
  };
  units.sort((x, y) => x.at - y.at);
  for (const u of units) {
    if (u.paper) continue;
    const total = [...hours.values()].reduce((m, v) => m + v, 0) + u.len, fair = total / papers.length, v = other(u);
    let best = null, bestScore = -Infinity;
    for (const p of papers) {
      if (!ok(u, p.id)) continue;
      let score = (fair - (hours.get(p.id) + u.len)) * 1.2 + urgency(u, p);
      if (v && v.paper === p.id) score -= 2;               // two different subjects across the day if possible
      score += jitter(u.id + p.id) * 0.3;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    set(u, (best || papers[0]).id);
  }
  // Even out: move or swap days' halves while it brings the hours closer together.
  const spread = () => { const vs = [...hours.values()], m = vs.reduce((a, b) => a + b, 0) / vs.length; return vs.reduce((a, b) => a + (b - m) ** 2, 0); };
  const sameDay = (u, pid) => { const v = other(u); return v && v.paper === pid; };
  for (let pass = 0; pass < 40; pass++) {
    let improved = false;
    for (const u of units) {
      if (u.fixed) continue;
      for (const p of papers) {
        if (p.id === u.paper || hours.get(p.id) >= hours.get(u.paper) || !ok(u, p.id) || sameDay(u, p.id)) continue;
        const was = u.paper, before = spread();
        set(u, p.id);
        if (spread() < before - 0.01) { improved = true; break; }
        set(u, was);
      }
      for (const w of units) {
        if (w === u || w.fixed || w.paper === u.paper) continue;
        const pu = u.paper, pw = w.paper, before = spread();
        if (w.k !== u.k && (sameDay(u, pw) || sameDay(w, pu))) continue;
        set(u, pw); set(w, pu);
        if (ok(u, pw) && ok(w, pu) && spread() < before - 0.01) { improved = true; continue; }
        set(u, pu); set(w, pw);
      }
    }
    if (!improved) break;
  }
  for (const u of units) for (const x of u.parts) x.paper = u.paper;
  const plan = stretches.filter((x) => x.paper).map((x) => {
    const p = papers.find((q) => q.id === x.paper);
    return { id: uid(), type: "plan", scope: "mine", ...stamp(x.k, x.a), endTime: hhmm(x.b), remind: 0, links: [], notes: "", done: false,
      by: me.id, title: isDiss(p) ? "Reading" : "Supo work", location: "", paper: p.id, seriesId: AUTO };
  });
  plan.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  return { plan, hours };
}
async function runSuggest() {
  if (await guard(() => Promise.resolve())) {
    const old = allEvents().filter((e) => e.type === "plan" && e.seriesId === AUTO && inPlanRange(e)).map((e) => e.id);
    if (old.length) await store.removeEvents(old);
    const res = suggestStudy(); if (!res) return;
    reveal("plan");
    await guard(() => store.putEvents(res.plan));
    const parts = [...res.hours].filter(([, h2]) => h2 > 0).map(([pid, h2]) => `${data.papers.get(pid)?.short || data.papers.get(pid)?.name} ${h2}h`);
    toast(`Planned ${parts.join(", ")}. Move or change anything you like.`);
  }
}
function inPlanRange(e) {
  if (!S.planAnchor) return false;
  const a = ds(S.planAnchor), b = ds(addDays(S.planAnchor, S.planWeeks * 7));
  return e.date >= a && e.date <= b;
}
async function clearSuggestions() {
  const ids = allEvents().filter((e) => e.type === "plan" && e.seriesId === AUTO && inPlanRange(e)).map((e) => e.id);
  if (!ids.length) { toast("No suggestions in these dates."); return; }
  if (await guard(() => store.removeEvents(ids))) toast(`Cleared ${ids.length} suggested block${ids.length > 1 ? "s" : ""}. Your own blocks stay.`);
}

// ── + New block ──
let editingBlock = null, blockDelArmed = null;
function openBlockDlg(b = null) {
  editingBlock = b; blockDelArmed = null;
  $("#bTitle").textContent = b ? `Edit "${b.label}"` : "New layer";
  $("#bSave").textContent = b ? "Save changes" : "Add layer";
  $("#bCancelEdit").hidden = !b;
  $("#bStatus").textContent = "";
  $("#b-label").value = b ? b.label : "";
  $("#b-group").value = b ? b.layer : "place";
  $("#b-loc").value = b ? b.loc : "";
  $("#bLocWrap").hidden = $("#b-group").value !== "place";
  const used = new Set(allBlocks().map((x) => x.color));
  const col = b ? b.color : [...PALETTE.keys()].find((i) => !used.has(i)) ?? 0;
  const sw = $("#bSwatches"); sw.textContent = "";
  PALETTE.forEach((c, i) => sw.append(h("input", { type: "radio", name: "bcol", id: "bcol" + i, value: String(i), checked: i === col }),
    h("label", { for: "bcol" + i, title: "Colour " + (i + 1), style: `--c:${c}` })));
  renderBlockList();
  if (!$("#blockDlg").open) $("#blockDlg").showModal();
  setTimeout(() => $("#b-label").focus(), 30);
}
function renderBlockList() {
  const box = $("#blockList"); box.textContent = "";
  const mine = customBlocks();
  if (!mine.length) { box.hidden = true; return; }
  box.hidden = false;
  box.append(h("div", { class: "cat-sec" }, "Your blocks"));
  for (const b of mine) box.append(h("div", { class: "cat-row" },
    h("span", { class: "sw", style: `--c:${palColor(b.color)}` }),
    h("span", { class: "nm" }, b.label, h("small", {}, [LAYERS.find((l) => l.id === b.layer)?.name, b.loc].filter(Boolean).join(" · "))),
    h("span"),
    h("button", { class: "link", type: "button", onclick: () => openBlockDlg(b) }, "Edit"),
    h("button", { class: "link danger", type: "button", onclick: () => deleteBlock(b) }, blockDelArmed === b.key ? "Press again to delete" : "Delete")));
}
async function saveBlock(ev) {
  ev.preventDefault();
  const label = $("#b-label").value.trim().replace(/\s+/g, " ");
  if (!label) { $("#b-label").focus(); return; }
  const layer = $("#b-group").value, group = LAYERS.find((l) => l.id === layer).name;
  if (allBlocks().some((x) => x !== editingBlock && x.key !== editingBlock?.key && x.label.toLowerCase() === label.toLowerCase())) { $("#bStatus").textContent = `There's already a layer called "${label}".`; return; }
  const loc = layer === "place" ? $("#b-loc").value.trim() || label : "";
  const color = +((document.querySelector('input[name="bcol"]:checked') || {}).value || 0);
  const id = editingBlock ? editingBlock.key : "block:" + uid().slice(1);
  if (await guard(() => store.putCategory({ id, name: label, color, emoji: "", parents: [group, label, loc] }))) {
    toast(editingBlock ? `Saved "${label}"` : `Added "${label}" to ${group}`); openBlockDlg();
  }
}
async function deleteBlock(b) {
  if (blockDelArmed !== b.key) { blockDelArmed = b.key; renderBlockList(); return; }
  blockDelArmed = null;
  if (await guard(() => store.removeCategory(b.key))) { toast(`Deleted "${b.label}". Blocks already in the planner stay.`); openBlockDlg(); }
}

function stepPlan(dir) {
  S.planAnchor = blockStart(addDays(S.planAnchor || today0(), dir * 7 * S.planWeeks), S.planWeeks === 2 ? "2w" : "1w");
  renderPlanner();
}

/* ---------- notes to each other ---------- */
// Everyone else's photo by the greeting; a speech bubble shows their latest note to you.
const RECENT_NOTE = 3 * 864e5;
function ago(iso) {
  const ms = Date.now() - new Date(iso);
  if (ms < 6e4) return "just now";
  if (ms < 36e5) return `${Math.floor(ms / 6e4)}m ago`;
  if (ms < 864e5) return `${Math.floor(ms / 36e5)}h ago`;
  const d = new Date(iso); return ms < 6 * 864e5 ? DOWL[d.getDay()] : `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}
let toastedNotes = null;
function renderPals() {
  const box = $("#pals"), others = [...data.members.values()].filter((m) => m.id !== me.id);
  box.textContent = "";
  box.hidden = !others.length || (!store.DEMO && !data.msgsReady);
  if (box.hidden) return;
  const incoming = data.messages.filter((m) => m.to === me.id && data.members.has(m.from));   // newest first
  const unseen = incoming.filter((m) => !m.seen);
  // a little toast when a new note arrives while the page is open
  if (toastedNotes) for (const m of unseen) if (!toastedNotes.has(m.id)) toast(`${(data.members.get(m.from)?.name || "Someone").split(" ")[0]}: ${m.text}`);
  toastedNotes = new Set(unseen.map((m) => m.id));
  // The newest note to you sits here, with the sender's photo, until it's been read and is 3 days old.
  const latest = incoming[0] && (!incoming[0].seen || Date.now() - new Date(incoming[0].at) < RECENT_NOTE) ? incoming[0] : null;
  if (latest) {
    const first = (data.members.get(latest.from)?.name || "Someone").split(" ")[0];
    box.append(h("button", { class: "note-peek" + (latest.seen ? "" : " new"), type: "button", onclick: () => openNotes(latest.from),
      "aria-label": `Note from ${first}: ${latest.text}` },
      h("span", { class: "speech" }, h("small", { class: "from" }, first), h("span", { class: "said" }, latest.text), h("small", {}, ago(latest.at))),
      bubble(latest.from, "md")));
  }
  box.append(h("button", { class: "notes-btn", type: "button", onclick: () => openNotes(),
    title: unseen.length ? `${unseen.length} new note${unseen.length > 1 ? "s" : ""}` : "Notes", "aria-label": unseen.length ? `Notes, ${unseen.length} new` : "Notes" },
    h("span", { html: '<svg viewBox="0 0 24 24"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 9h8M8 12.5h5"/></svg>', style: "display:contents" }),
    unseen.length ? h("span", { class: "count-dot" }, String(unseen.length)) : null));
}
let notesWith = null;
function renderThread() {
  const m = data.members.get(notesWith), first = (m?.name || "them").split(" ")[0];
  const people = $("#msgPeople"); people.textContent = "";
  for (const o of [...data.members.values()].filter((x) => x.id !== me.id)) {
    const n = data.messages.filter((x) => x.from === o.id && x.to === me.id && !x.seen).length;
    people.append(h("button", { type: "button", class: "person", "aria-pressed": String(o.id === notesWith), onclick: () => openNotes(o.id, true) },
      bubble(o.id, "sm"), h("span", {}, (o.name || "Someone").split(" ")[0]), n ? h("span", { class: "count-dot" }, String(n)) : null));
  }
  $("#msgText").placeholder = `A short note for ${first}…`;
  const list = $("#msgThread"); list.textContent = "";
  const thread = data.messages.filter((x) => (x.from === notesWith && x.to === me.id) || (x.from === me.id && x.to === notesWith)).slice(0, 20).reverse();
  if (!thread.length) list.append(h("li", { class: "empty" }, `No notes yet. Whatever you send shows up by ${first}'s greeting.`));
  for (const x of thread) {
    const mine = x.from === me.id;
    list.append(h("li", { class: mine ? "mine" : "theirs" },
      h("span", { class: "said" }, x.text),
      h("small", {}, ago(x.at) + (mine ? (x.seen ? " · seen" : "") : "")),
      h("button", { class: "unsend", type: "button", title: mine ? "Unsend" : "Remove", "aria-label": mine ? "Unsend this note" : "Remove this note",
        onclick: async () => { try { await store.deleteMessage(x.id); renderThread(); } catch (e) { console.error(e); toast("That didn't go through."); } } }, "×")));
  }
  list.scrollTop = list.scrollHeight;
  $("#msgCount").textContent = "";
}
// Opens on whoever you picked, else whoever has sent you something new, else your latest conversation.
async function openNotes(id, switching = false) {
  const others = [...data.members.values()].filter((x) => x.id !== me.id).map((x) => x.id);
  const recent = data.messages.find((x) => !x.seen && x.to === me.id && others.includes(x.from))
    || data.messages.find((x) => others.includes(x.from) || others.includes(x.to));
  notesWith = id || (recent ? (recent.from === me.id ? recent.to : recent.from) : others[0]);
  if (!notesWith) return;
  renderThread();
  if (!switching) $("#msgDlg").showModal();
  setTimeout(() => $("#msgText").focus(), 30);
  const unseen = data.messages.filter((x) => x.from === notesWith && x.to === me.id && !x.seen).map((x) => x.id);
  try { await store.markSeen(unseen); } catch (e) { console.error(e); }
}
async function sendNote(ev) {
  ev.preventDefault();
  const text = $("#msgText").value.trim().replace(/\s+/g, " ");
  if (!text) return;
  $("#msgText").value = "";
  try { await store.sendMessage(notesWith, text.slice(0, 140), uid()); renderThread(); }
  catch (e) { console.error(e); $("#msgText").value = text; toast(data.msgsReady || store.DEMO ? "That didn't send. Try again." : "Run supabase/messages.sql in Supabase first."); }
}

/* ---------- to-do list ---------- */
const TICK_SVG = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
S.todoView = "todo";
const KEEP_DONE = 3 * 864e5;   // ticked to-dos stay on the list, struck through, for 3 days
const recentlyDone = (t) => t.done && t.doneAt && Date.now() - new Date(t.doneAt) < KEEP_DONE;
const byDue = (a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || String(a.date).localeCompare(String(b.date))
  || String(a.time).localeCompare(String(b.time)) || String(a.created).localeCompare(String(b.created));
let clearArmed = false;
function renderTodos() {
  const list = $("#todoList"); if (!list || !S.inApp) return;
  list.textContent = "";
  const all = [...data.todos.values()];
  const open = all.filter((t) => !t.done).sort(byDue);
  const recent = all.filter(recentlyDone).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  const done = all.filter((t) => t.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  for (const b of document.querySelectorAll("#todoTabs button")) {
    b.setAttribute("aria-pressed", String(b.dataset.v === S.todoView));
    b.textContent = b.dataset.v === "todo" ? (open.length ? `To do · ${open.length}` : "To do") : (done.length ? `Done · ${done.length}` : "Done");
  }
  $("#todoForm").hidden = store.readOnly() || S.todoView === "done";
  renderCalTodos();
  if (!store.DEMO && !data.todosReady) { list.append(h("li", { class: "todo-empty" }, "Run supabase/todos-deadlines.sql in Supabase to start saving to-dos.")); return; }
  if (S.todoView === "done") {
    if (!done.length) list.append(h("li", { class: "todo-empty" }, "Nothing done yet. Ticked to-dos land here."));
    for (const t of done) list.append(todoItem(t, true));
    if (done.length && !store.readOnly()) list.append(h("li", { class: "todo-done-head" },
      h("button", { class: "link", type: "button", onclick: clearDoneTodos }, clearArmed ? "Press again to delete them all" : "Delete all done")));
    return;
  }
  if (!open.length && !recent.length) list.append(h("li", { class: "todo-empty" }, "Nothing to do. Give a to-do a date (e.g. \u201cBuy milk tomorrow\u201d) and it goes on the calendar too."));
  for (const t of open) list.append(todoItem(t));
  for (const t of recent) list.append(todoItem(t));
}
// To-dos with no date sit under the calendar, whichever view it's on.
function renderCalTodos() {
  const box = $("#calTodos"), items = [...data.todos.values()].filter((t) => !t.date && (!t.done || recentlyDone(t)))
    .sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || byDue(a, b));
  box.hidden = !items.length; box.textContent = "";
  if (!items.length) return;
  box.append(h("span", { class: "cal-todos-h" }, "To do, no date"),
    h("ul", {}, items.map((t) => h("li", { class: "chip-todo" + (t.done ? " done" : "") },
      h("button", { class: "check" + (t.done ? " on" : ""), type: "button", "aria-pressed": String(t.done), title: t.done ? "Mark as not done" : "Mark as done",
        html: t.done ? TICK_SVG : "", onclick: () => toggleTodo(t) }),
      h("button", { class: "todo-text", type: "button", onclick: () => openTodo(t) }, t.text)))));
}
function todoItem(t, showWhenDone = false) {
  const d = t.date && pd(t.date), late = d && !t.done && evEnd({ date: t.date, time: t.time, type: "todo" }) < new Date();
  if (showWhenDone && t.doneAt) { const w = new Date(t.doneAt); return h("li", { class: "todo done" },
    h("button", { class: "check on", type: "button", "aria-pressed": "true", title: "Mark as not done", html: TICK_SVG, onclick: () => toggleTodo(t) }),
    h("button", { class: "todo-text", type: "button", onclick: () => openTodo(t) }, t.text),
    h("span", { class: "todo-ago" }, daysBetween(pd(ds(w)), today0()) === 0 ? "today" : fmtDay(w).replace(/^\w+ /, ""))); }
  return h("li", { class: "todo" + (t.done ? " done" : "") },
    h("button", { class: "check" + (t.done ? " on" : ""), type: "button", "aria-pressed": String(t.done), title: t.done ? "Mark as not done" : "Mark as done",
      html: t.done ? TICK_SVG : "", onclick: () => toggleTodo(t) }),
    h("button", { class: "todo-text", type: "button", onclick: () => openTodo(t) }, t.text,
      t.notes ? h("small", { class: "todo-notes" }, t.notes) : null),
    d ? h("button", { class: "todo-when" + (late ? " late" : ""), type: "button", title: "On the calendar. Click to change.", onclick: () => openTodo(t) },
        t.remind && t.time && !t.done ? h("span", { class: "bell", "aria-label": "Reminder set", html: ICON.bell || '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/></svg>' }) : null,
        fmtDay(d).replace(/^\w+ /, "") + (t.time ? ` ${t.time}` : ""))
      : h("button", { class: "todo-cal", type: "button", title: "Put on the calendar", "aria-label": `Put "${t.text}" on the calendar`, html: ICON.cal, onclick: () => openTodo(t, true) }));
}
async function addTodo(ev) {
  ev.preventDefault();
  let raw = $("#todoText").value.trim(); if (!raw) return;
  const remindMe = /^remind me( to)?\s+/i.test(raw); raw = raw.replace(/^remind me( to)?\s+/i, "");
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  // "Buy milk tomorrow" / "Email DoS Thu 2pm": a date in the text puts the to-do on the calendar
  const r = parse(raw), dated = !r.guessed;
  const t = { id: "t" + uid().slice(1), text: cap(dated && r.title ? r.title : raw), done: false, date: dated ? r.date : "", time: dated ? r.time : "",
    notes: "", remind: remindMe && dated && r.time ? 1 : 0 };
  if (!store.DEMO && !data.todosReady) { toast("Run supabase/todos-deadlines.sql in Supabase first."); return; }
  $("#todoText").value = "";
  if (await guard(() => store.putTodo(t))) toast(t.remind ? `Reminder set for ${fmtDay(pd(t.date))}, ${t.time}`
    : remindMe && !t.time ? "Added. Give it a date and time to get a reminder." : dated ? `Added, and on the calendar for ${fmtDay(pd(t.date))}` : "Added");
}
async function toggleTodo(t) { await guard(() => store.putTodo({ ...t, done: !t.done })); }
async function clearDoneTodos() {
  if (!clearArmed) { clearArmed = true; renderTodos(); setTimeout(() => { clearArmed = false; renderTodos(); }, 4000); return; }
  clearArmed = false;
  const ids = [...data.todos.values()].filter((t) => t.done).map((t) => t.id);
  if (ids.length && await guard(() => store.removeTodos(ids))) toast(`Cleared ${ids.length} done`);
}
let editingTodo = null, todoDelArmed = false;
// A reminder needs a date and a time.
function syncTodoRemind() {
  const ok = !!($("#td-date").value && $("#td-time").value);
  $("#td-remind").disabled = !ok; $("#tdRemindHint").hidden = ok;
}
function openTodo(t, focusDate = false) {
  editingTodo = t; todoDelArmed = false;
  $("#td-text").value = t.text; $("#td-date").value = t.date || ""; $("#td-time").value = t.time || ""; $("#td-done").checked = !!t.done;
  $("#td-notes").value = t.notes || ""; $("#td-remind").value = String(t.remind || 0); syncTodoRemind();
  $("#tdDelete").textContent = "Delete"; $("#tdUndate").hidden = !t.date;
  $("#todoDlg").showModal();
  setTimeout(() => (focusDate ? $("#td-date") : $("#td-text")).focus(), 30);
}
async function saveTodo(ev) {
  ev.preventDefault();
  const text = $("#td-text").value.trim(); if (!text) return;
  const date = $("#td-date").value, time = date ? $("#td-time").value : "";
  const t = { ...editingTodo, text, date, time, done: $("#td-done").checked, notes: $("#td-notes").value.trim(), remind: date && time ? +$("#td-remind").value : 0 };
  if (!store.DEMO && !data.todoExtraCols && (t.notes || t.remind)) toast("Run supabase/todo-notes-reminders.sql in Supabase so notes and reminders save.");
  $("#todoDlg").close();
  if (date) reveal("todo");
  await guard(() => store.putTodo(t));
}

/* ---------- deadlines board ---------- */
const DL_KINDS = { essay: { label: "Essay", color: 4 }, application: { label: "Application", color: 11 }, other: { label: "Other", color: 15 } };
const DL_STATUS = { not_started: "Not started", in_progress: "In progress", done: "Submitted" };
// Untyped deadlines guess their kind from the title.
const kindOf = (e) => e.kind || (/\b(essay|pq|problem question|dissertation|diss)\b/i.test(e.title) ? "essay"
  : /\b(application|apply|vac(ation)? scheme|training contract|pupillage|internship|cover letter|cv)\b/i.test(e.title) ? "application" : "other");
S.dlKind = ""; S.dlShowDone = false;
function dlInfo(e) {
  const due = evStart(e), now = new Date(), ms = due - now;
  const created = e.created ? new Date(e.created) : addDays(due, -28);
  const left = Math.max(0, Math.min(1, ms / Math.max(due - created, 864e5)));
  let big, unit;
  if (e.done) { big = "✓"; unit = "submitted"; }
  else if (ms < 0) { const d = Math.floor(-ms / 864e5); big = String(d || Math.max(1, Math.round(-ms / 36e5))); unit = d ? (d === 1 ? "day late" : "days late") : "hours late"; }
  else {
    const days = daysBetween(today0(), pd(e.date));
    if (days <= 0) { const hrs = Math.max(1, Math.round(ms / 36e5)); big = String(hrs); unit = hrs === 1 ? "hour left" : "hours left"; }
    else { big = String(days); unit = days === 1 ? "day to go" : "days to go"; }
  }
  const urgency = e.done ? "done" : ms < 0 ? "late" : ms < 2 * 864e5 ? "now" : ms < 7 * 864e5 ? "soon" : "calm";
  return { due, ms, left, big, unit, urgency };
}
function dlCard(e) {
  const i = dlInfo(e), k = DL_KINDS[kindOf(e)], p = e.paper && data.papers.get(e.paper), R = 30, C = 2 * Math.PI * R;
  const ring = `<svg class="ring" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="${R}" class="trk"/><circle cx="36" cy="36" r="${R}" class="arc" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - (e.done ? 1 : i.left))).toFixed(1)}"/></svg>`;
  const status = e.done ? "done" : e.status || "not_started";
  const files = (Array.isArray(e.links) ? e.links : []).map(fileChip).filter(Boolean);
  return h("article", { class: `dl-card u-${i.urgency}`, style: `--kc:${palColor(k.color)}` },
    h("button", { class: "dl-count", type: "button", onclick: () => openDeadline(e), "aria-label": `${e.title}: ${i.big} ${i.unit}` },
      h("span", { html: ring, style: "display:contents" }), h("span", { class: "num" }, i.big), h("span", { class: "unit" }, i.unit)),
    h("div", { class: "dl-body" },
      h("div", { class: "dl-tags" }, h("span", { class: "kind" }, k.label), p ? h("span", { class: "pchip", style: `--c:${paperColor(p.id)}` }, p.short || p.name) : null),
      h("button", { class: "dl-title", type: "button", onclick: () => openDeadline(e) }, e.title),
      h("p", { class: "dl-due" }, `Due ${DOWL[i.due.getDay()]} ${i.due.getDate()} ${MONTHS[i.due.getMonth()]}` + (e.time ? `, ${e.time}` : "") + altParen(e)),
      files.length ? h("div", { class: "files" }, files) : null,
      h("div", { class: "seg dl-status", role: "group", "aria-label": "Status" },
        Object.entries(DL_STATUS).map(([st, label]) => h("button", { type: "button", "aria-pressed": String(status === st), onclick: () => setDlStatus(e, st) }, label)))));
}
async function setDlStatus(e, st) {
  const next = { ...e, done: st === "done", status: st === "done" ? e.status || "in_progress" : st };
  if (await guard(() => store.putEvent(next)) && st === "done") toast(`"${e.title}" submitted. Nice.`);
}
function renderDeadlines() {
  if (S.tab !== "dl" || !S.inApp) return;
  for (const b of document.querySelectorAll("#dlKinds button")) b.setAttribute("aria-pressed", String(b.dataset.k === S.dlKind));
  $("#dlShowDone").checked = S.dlShowDone;
  const all = [...data.events.values()].map(inViewerTime).filter((e) => e.type === "deadline" && isDate(e.date) && (!S.dlKind || kindOf(e) === S.dlKind))
    .sort((a, b) => evStart(a) - evStart(b));
  const open = all.filter((e) => !e.done), done = all.filter((e) => e.done).reverse();
  const now = Date.now(), within = (e, days) => evStart(e) - now <= days * 864e5;
  const groups = [
    ["Overdue", open.filter((e) => evStart(e) < now)],
    ["This week", open.filter((e) => evStart(e) >= now && within(e, 7))],
    ["Next few weeks", open.filter((e) => !within(e, 7) && within(e, 35))],
    ["Later", open.filter((e) => !within(e, 35))],
  ];
  const sum = $("#dlSummary"); sum.textContent = "";
  const next = open.find((e) => evStart(e) >= now);
  if (next) { const i = dlInfo(next); sum.append(h("p", {}, "Next up: ", h("b", {}, next.title), ` in ${i.big} ${i.unit.replace(/ (to go|left)$/, "")}.`)); }
  for (const [label, list] of groups) if (list.length) sum.append(h("span", { class: "pill neutral" }, `${list.length} ${label.toLowerCase()}`));
  const box = $("#dlList"); box.textContent = "";
  if (!open.length && !(S.dlShowDone && done.length)) {
    box.append(h("div", { class: "card empty" }, h("strong", {}, S.dlKind ? "Nothing here" : "No deadlines yet"),
      h("p", {}, "Add essays and applications with New deadline. Anything you add as a Deadline on the calendar shows up here too.")));
  }
  for (const [label, list] of groups) if (list.length) box.append(h("section", { class: "dl-sec" }, h("h3", {}, label), h("div", { class: "dl-grid" }, list.map(dlCard))));
  if (S.dlShowDone && done.length) box.append(h("section", { class: "dl-sec" }, h("h3", {}, "Submitted"), h("div", { class: "dl-grid" }, done.map(dlCard))));
}
let editingDl = null, dlDelArmed = false;
function openDeadline(e = null) {
  editingDl = e; dlDelArmed = false;
  $("#dlTitleH").textContent = e ? "Deadline" : "New deadline";
  const fp = $("#dl-paper"); fp.textContent = "";
  fp.append(h("option", { value: "" }, "None"));
  for (const p of papersList()) fp.append(h("option", { value: p.id }, p.name));
  $("#dl-title").value = e ? e.title : "";
  $("#dl-kind").value = e ? kindOf(e) : S.dlKind || "essay";
  $("#dl-paper").value = e && e.paper ? e.paper : "";
  $("#dl-date").value = e ? e.date : "";
  $("#dl-time").value = e ? e.time : "12:00";
  $("#dl-status").value = e ? (e.done ? "done" : e.status || "not_started") : "not_started";
  $("#dl-link").value = e && e.links && e.links[0] ? e.links[0].url : "";
  $("#dl-notes").value = e ? e.notes || "" : "";
  $("#dlDelete").hidden = !e; $("#dlDelete").textContent = "Delete";
  for (const id of ["dl-title", "dl-kind", "dl-paper", "dl-date", "dl-time", "dl-status", "dl-link", "dl-notes"]) $("#" + id).disabled = store.readOnly();
  $("#dlDlg").showModal();
  if (!store.readOnly()) setTimeout(() => $("#dl-title").focus(), 30);
}
async function saveDeadline(ev) {
  ev.preventDefault();
  const title = $("#dl-title").value.trim(), date = $("#dl-date").value;
  if (!title) { $("#dl-title").focus(); return; }
  if (!isDate(date)) { $("#dl-date").focus(); return; }
  const linkRaw = $("#dl-link").value.trim(), link = linkRaw ? safeUrl(linkRaw) : "";
  if (linkRaw && !link) { toast("That link doesn't look right."); return; }
  const st = $("#dl-status").value, base = editingDl || { id: uid(), scope: "shared", remind: 1440, by: me.id };
  const links = [...(link ? [{ url: link, label: "" }] : []), ...((editingDl?.links || []).slice(1))];
  const e = { ...base, type: "deadline", title, kind: $("#dl-kind").value, paper: $("#dl-paper").value, date, time: $("#dl-time").value,
    endTime: "", status: st === "done" ? editingDl?.status || "in_progress" : st, done: st === "done", links, notes: $("#dl-notes").value.trim() };
  $("#dlDlg").close();
  reveal("deadline");
  if (await guard(() => store.putEvent(e))) toast(editingDl ? "Saved" : `Added. Due ${fmtDay(pd(date))}`);
}

/* ---------- profile ---------- */
let pfAvatar;   // undefined = unchanged, "" = removed, data URL = new photo
function showPfPic() {
  const cur = pfAvatar === undefined ? me.avatar : pfAvatar, el = $("#pfPic"), ok = cur && AVATAR_RE.test(cur);
  el.className = "bubble xl" + (ok ? " pic" : ""); el.style.cssText = `--c:${personColor(me.id)}` + (ok ? `;background-image:url("${cur}")` : "");
  el.textContent = ok ? "" : initials($("#pf-name").value || me.name);
  $("#pfPicRemove").hidden = !ok;
}
// Square-crop and shrink the photo so it fits comfortably in the database (~10 KB).
async function pickPhoto(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) { $("#pfStatus").textContent = "That image couldn't be read. Try a JPG or PNG."; return; }
  const n = Math.min(img.width, img.height), c = document.createElement("canvas"); c.width = c.height = 160;
  c.getContext("2d").drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 160, 160);
  pfAvatar = c.toDataURL("image/jpeg", 0.85); showPfPic();
  if (!store.DEMO && !data.avatarReady) $("#pfStatus").textContent = "Run supabase/todo-done-photos.sql in Supabase so photos save.";
}
/* appearance (in Edit profile) */
let draftLook = null, lookSaved = false;
const savedLook = () => cleanLook(store.myLook() || (data.lookCol ? DEFAULT_LOOK : cachedLook(me.id)));
function previewLook() { applyLook(draftLook); syncTheme(); renderLookPicker(); }
function renderLookPicker() {
  const radio = (box, name, value, checked, label, style, onpick, extra = {}) => box.append(
    h("input", { type: "radio", name, id: `${name}-${value || "x"}`, value, checked, onchange: onpick }),
    h("label", { for: `${name}-${value || "x"}`, title: label, "aria-label": label, style, ...extra }));
  const acc = $("#lkAccent"), pas = $("#lkPastel"), bg = $("#lkBg"), pat = $("#lkPat"), str = $("#lkStrength");
  for (const el of [acc, pas, bg, pat, str]) el.textContent = "";
  for (const a of ACCENTS) radio(a.pastel ? pas : acc, "lkacc", a.id, draftLook.accent === a.id, a.name, `--c:${a.l}`, () => { draftLook.accent = a.id; previewLook(); });
  for (const b of BACKGROUNDS) radio(bg, "lkbg", b.id, draftLook.bg === b.id, b.name, `--c:${b.c}`, () => { draftLook.bg = b.id; previewLook(); });
  const custom = draftLook.bg && !BACKGROUNDS.some((b) => b.id === draftLook.bg);
  bg.append(h("label", { class: "custom-sw" + (custom ? " on" : ""), title: "Any colour", style: custom ? `--c:${draftLook.bg}` : "" },
    h("input", { type: "color", value: draftLook.bg || "#f6f3ee", "aria-label": "Pick any background colour",
      oninput: (e) => { draftLook.bg = e.target.value.toLowerCase(); applyLook(draftLook); },
      onchange: (e) => { draftLook.bg = e.target.value.toLowerCase(); previewLook(); } }),
    h("span", { "aria-hidden": "true" }, "+")));
  for (const p of PATTERNS) {
    const id = `lkpat-${p.id}`;
    pat.append(h("input", { type: "radio", name: "lkpat", id, value: p.id, checked: draftLook.pattern === p.id, onchange: () => { draftLook.pattern = p.id; previewLook(); } }),
      h("label", { for: id, title: p.name },
        h("span", { class: "pat-tile" }, h("i", { style: patVars(18) + (p.css || "") })), h("span", { class: "pat-name" }, p.name)));
  }
  const mode = $("#lkMode"); mode.textContent = "";
  for (const m of BG_MODES) mode.append(h("button", { type: "button", "aria-pressed": String(draftLook.bgMode === m.id),
    title: m.id === "auto" ? "Light background in light mode, dark in dark mode" : `Keeps the background ${m.id} even in ${m.id === "light" ? "dark" : "light"} mode; cards still follow the theme`,
    onclick: () => { draftLook.bgMode = m.id; previewLook(); } }, m.name));
  for (const st of STRENGTHS) str.append(h("button", { type: "button", "aria-pressed": String(draftLook.strength === st.id), disabled: draftLook.pattern === "none",
    onclick: () => { draftLook.strength = st.id; previewLook(); } }, st.name));
}
function openProfile() {
  draftLook = savedLook(); lookSaved = false; renderLookPicker();
  $("#pfStatus").textContent = ""; pfAvatar = undefined; $("#pf-file").value = "";
  $("#pf-name").value = me.name || "";
  $("#pf-pass").value = ""; $("#pf-pass2").value = "";
  const cur = me.color ?? null;
  const sw = $("#pfSwatches"); sw.textContent = "";
  PALETTE.forEach((c, i) => sw.append(h("input", { type: "radio", name: "pfcol", id: "pfcol" + i, value: String(i), checked: cur === i }),
    h("label", { for: "pfcol" + i, title: "Colour " + (i + 1), style: `--c:${c}` })));
  const list = $("#pfShare"); list.textContent = "";
  const others = [...data.members.values()].filter((m) => m.id !== me.id);
  if (store.DEMO) list.append(h("p", { class: "muted" }, "Sharing works once the site is connected to its database."));
  else if (!data.sharingReady) list.append(h("p", { class: "muted" }, "Run supabase/accounts.sql in Supabase to turn on sharing."));
  else if (!others.length) list.append(h("p", { class: "muted" }, "Nobody else has an account yet. Add people in Supabase (see the README), and they'll appear here."));
  for (const m of others) list.append(h("label", { class: "check-label" },
    h("input", { type: "checkbox", name: "pfshare", value: m.id, checked: data.sharesOut.has(m.id) }),
    bubble(m.id, "sm"), m.name || "Someone"));
  const tz = $("#pf-tz"); tz.textContent = "";
  tz.append(h("option", { value: "" }, "In the UK"));
  for (const m of TZ_OFFSETS) tz.append(h("option", { value: String(m) }, tzLabel(m)));
  tz.value = me.tz == null ? "" : String(me.tz);
  showPfPic();
  $("#profileDlg").showModal();
}
async function saveProfile(ev) {
  ev.preventDefault();
  const name = $("#pf-name").value.trim().replace(/\s+/g, " ");
  if (!name) { $("#pf-name").focus(); return; }
  const picked = document.querySelector('input[name="pfcol"]:checked');
  try {
    if (!sameLook(draftLook, savedLook())) {
      await store.putLook(cleanLook(draftLook));
      if (!store.DEMO && !data.lookCol) toast("Run supabase/appearance.sql in Supabase to keep your look on every device.");
    }
    lookSaved = true; applyLook(draftLook, { remember: true, uid: me.id });
    await store.setProfile({ name, color: picked ? +picked.value : me.color, ...(pfAvatar !== undefined ? { avatar: pfAvatar } : {}),
      tz: $("#pf-tz").value === "" ? null : +$("#pf-tz").value });
    if (!store.DEMO && !data.tzReady && $("#pf-tz").value !== "") toast("Run supabase/time-abroad.sql in Supabase so this saves.");
    for (const box of document.querySelectorAll('input[name="pfshare"]')) {
      if (box.checked !== data.sharesOut.has(box.value)) await store.setShare(box.value, box.checked);
    }
    $("#profileDlg").close(); toast("Profile saved");
  } catch (e) { console.error(e); $("#pfStatus").textContent = "That didn't save. Check your connection and try again."; }
}
async function savePassword() {
  const a = $("#pf-pass").value, b = $("#pf-pass2").value, st = $("#pfStatus");
  if (a.length < 8) { st.textContent = "Use at least 8 characters."; return; }
  if (a !== b) { st.textContent = "The two passwords don't match."; return; }
  try { await store.changePassword(a); $("#pf-pass").value = ""; $("#pf-pass2").value = ""; st.textContent = "Password changed."; }
  catch (e) { st.textContent = e.message || "Couldn't change your password. Try again."; }
}

/* ---------- saving ---------- */
async function guard(fn) {
  if (store.readOnly()) { toast("You're viewing someone else's calendar, so it can't be changed here."); return false; }
  try { await fn(); return true; }
  catch (e) {
    if (e && e.code === "read_only") { toast("You're viewing someone else's calendar, so it can't be changed here."); return false; }
    console.error(e);
    toast("That didn't save. Check your connection and try again.");
    try { await store.load(); render(); } catch {}
    return false;
  }
}
async function toggleDone(e, el) {
  if (e.todo) return toggleTodo(e.todo);
  if (await guard(() => store.putEvent({ ...e, done: !e.done })) && !e.done) toast(`Marked "${e.title}" as done`);
}
async function quickAdd() {
  const q = $("#quick"), raw = q.value.trim();
  if (!raw) return;
  const r = parse(raw);
  if (!r.title) { toast('Add a title, e.g. "Tort supervision".'); return; }
  const ev = { scope: r.scope, title: r.title, type: r.type, date: r.date, time: r.time, endTime: r.endTime, location: r.location,
    paper: r.paper, remind: r.remind, links: [], notes: "", done: false, by: me.id };
  q.value = ""; renderPreview();
  const d = pd(r.date);
  S.month = new Date(d.getFullYear(), d.getMonth(), 1); S.anchor = null; S.sel = r.date;
  if (r.repeat) await addSeries(ev, r.repeat, termEndFor(r.date));
  else { reveal(ev.type); if (await guard(() => store.putEvent({ id: uid(), ...ev }))) toast(`Added for ${fmtDay(d)}`); }
}
async function addSeries(ev, step, untilStr) {
  reveal(ev.type);
  const seriesId = "s" + uid().slice(1);
  const list = seriesDates(ev.date, step, untilStr).map((date) => ({ ...ev, id: uid(), date, seriesId }));
  if (await guard(() => store.putEvents(list))) toast(`Added ${list.length} ${step === 14 ? "fortnightly" : "weekly"} entries, until ${fmtDay(pd(untilStr))}`);
}

/* ---------- editor ---------- */
let editing = null, edLinks = [], delArmed = false;
function fillSelects() {
  const ft = $("#f-type"), keep = ft.value; ft.textContent = "";
  const seen = new Set();
  for (const g of groupsList()) {
    const kids = membersOf(g.id).filter((t) => !seen.has(t) && t !== "todo");
    if (!kids.length) continue;
    kids.forEach((t) => seen.add(t));
    ft.append(h("optgroup", { label: g.name }, kids.map((t) => h("option", { value: t }, typeInfo(t).label))));
  }
  seen.add("todo");   // to-dos are made in the To-do list, not here
  const rest = allTypeIds().filter((t) => !seen.has(t));
  if (rest.length) ft.append(h("optgroup", { label: "Other" }, rest.map((t) => h("option", { value: t }, typeInfo(t).label))));
  if (keep) ft.value = keep;
  const fp = $("#f-paper"); fp.textContent = "";
  fp.append(h("option", { value: "" }, "None"));
  for (const p of papersList()) fp.append(h("option", { value: p.id }, p.name));
}
function openEditor(e, date) {
  if (e && e.todo) return openTodo(e.todo);
  if (e && e.type === "deadline") return openDeadline(e);
  fillSelects();
  editing = e; edLinks = e && Array.isArray(e.links) ? e.links.map((l) => ({ ...l })) : []; delArmed = false;
  const typed = $("#quick").value.trim();
  const pre = !e && !date && typed ? parse(typed) : null;
  const src = e || pre || { type: "supervision", date: date || S.sel, remind: TYPES.supervision.remind, scope: "shared" };
  $("#edTitle").textContent = e ? "Edit entry" : "New entry";
  $("#f-title").value = src.title || "";
  $("#f-type").value = src.type || "other";
  $("#f-paper").value = src.paper && data.papers.get(src.paper) ? src.paper : "";
  $("#f-date").value = date && !e ? date : src.date;
  $("#f-time").value = src.time || "";
  $("#f-end").value = src.endTime || "";
  $("#f-who").value = src.scope || "shared";
  setRemindFor(src.type || "other", remindOf(src));
  $("#f-loc").value = src.location || "";
  $("#f-notes").value = src.notes || "";
  $("#f-link").value = "";
  const del = $("#edDelete"); del.hidden = !e; del.textContent = "Delete";
  // New entries can repeat; entries that are part of a series can be changed together.
  $("#repWrap").hidden = !!e;
  $("#f-repeat").value = String(!e && pre ? pre.repeat || 0 : 0);
  $("#f-until").value = termEndFor($("#f-date").value || ds(today0()));
  $("#untilWrap").hidden = !!e || $("#f-repeat").value === "0";
  const later = e && e.seriesId && e.seriesId !== AUTO ? allEvents().filter((x) => x.seriesId === e.seriesId && x.date > e.date).length : 0;
  $("#seriesWrap").hidden = !later;
  $("#f-series").checked = false;
  $("#seriesText").textContent = `Also apply to the ${later} later ${later === 1 ? "entry" : "entries"} in this series`;
  renderLinks(); updateEdLinks();
  $("#editor").showModal();
  setTimeout(() => $("#f-title").focus(), 30);
}
// Outings always remind at 10:45pm the night before; other types use the chosen offset.
function setRemindFor(type, minutes) {
  const sel = $("#f-remind"), night = sel.querySelector('option[value="night"]'), outing = type === "outing";
  night.hidden = !outing; sel.disabled = outing;
  sel.value = outing ? "night" : String(minutes);
  if (!outing && sel.value !== String(minutes)) sel.value = "60";
}
function renderLinks() {
  const box = $("#linkList"); box.textContent = "";
  edLinks.forEach((l, i) => {
    const c = fileChip(l); if (!c) return;
    box.append(h("div", { class: "linkrow" }, c, h("button", { class: "link", type: "button", onclick: () => { edLinks.splice(i, 1); renderLinks(); } }, "remove")));
  });
}
function attachLink() {
  const v = $("#f-link").value.trim(), href = safeUrl(v);
  if (!href) { if (v) toast("That doesn't look like a link. In Drive: Share → Copy link."); return; }
  edLinks.push({ url: href, label: "" }); $("#f-link").value = ""; renderLinks();
}
function editorValues() {
  return {
    title: $("#f-title").value.trim(), type: $("#f-type").value, paper: $("#f-paper").value, date: $("#f-date").value,
    time: $("#f-time").value, endTime: $("#f-time").value ? $("#f-end").value : "", scope: $("#f-who").value,
    remind: $("#f-remind").value === "night" ? 0 : +$("#f-remind").value, location: $("#f-loc").value.trim(), notes: $("#f-notes").value.trim(),
  };
}
function gcalUrl(e) {
  const st = evStart(e), en = evEnd(e);
  const f = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const dates = e.time ? `${f(st)}/${f(en > st ? en : new Date(+st + 15 * 6e4))}` : `${e.date.replace(/-/g, "")}/${ds(addDays(pd(e.date), 1)).replace(/-/g, "")}`;
  const det = [e.notes, ...(e.links || []).map((l) => l.url)].filter(Boolean).join("\n");
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates, ctz: "Europe/London" });
  if (det) q.set("details", det); if (e.location) q.set("location", e.location);
  return "https://calendar.google.com/calendar/render?" + q.toString();
}
function updateEdLinks() {
  const v = editorValues(), ok = v.title && isDate(v.date);
  const hint = $("#f-cyc"); hint.textContent = "";
  if (isDate(v.date)) { const b = cycBadge(cyc(pd(v.date))); if (b) hint.append(b); }
  const g = $("#edGcal"), d = $("#edDoc");
  g.hidden = !ok; d.hidden = !(ok && ["deadline", "supervision", "moot"].includes(v.type));
  if (ok) { g.href = gcalUrl({ ...v, links: edLinks }); d.href = "https://docs.google.com/document/create?title=" + encodeURIComponent(v.title); }
}
async function saveEditor(ev) {
  ev.preventDefault();
  if ($("#f-link").value.trim()) attachLink();
  const v = editorValues();
  if (!v.title) { $("#f-title").focus(); return; }
  if (!isDate(v.date)) { $("#f-date").focus(); return; }
  const base = editing || { id: uid(), done: false, by: me.id };
  const was = editing, step = +$("#f-repeat").value, applyLater = was && was.seriesId && $("#f-series").checked;
  reveal(v.type);
  $("#editor").close();
  const d = pd(v.date); S.sel = v.date; S.month = new Date(d.getFullYear(), d.getMonth(), 1); S.anchor = null;
  if (!was) $("#quick").value = "";
  if (!was && step) {
    const untilStr = isDate($("#f-until").value) && $("#f-until").value >= v.date ? $("#f-until").value : termEndFor(v.date);
    await addSeries({ ...base, ...v, links: edLinks }, step, untilStr);
  } else if (applyLater) {
    // Shift every later entry by the same number of days and copy the other changes across.
    const shift = daysBetween(pd(was.date), pd(v.date));
    const list = allEvents().filter((x) => x.seriesId === was.seriesId && x.date >= was.date)
      .map((x) => ({ ...x, ...v, date: ds(addDays(pd(x.date), shift)), links: edLinks, done: x.id === was.id ? was.done : x.done }));
    if (await guard(() => store.putEvents(list))) toast(`Updated ${list.length} entries`);
  } else if (await guard(() => store.putEvent(keepIt({ ...base, ...v, links: edLinks })))) toast(was ? "Saved" : `Added for ${fmtDay(d)}`);
}

function openCycle() {
  $(flip() ? "#cyc-even" : "#cyc-odd").checked = true;
  $("#cycleDlg").showModal();
}

/* ---------- papers ---------- */
let editingPaper = null, pDelArmed = false;
function openPaper(p) {
  editingPaper = p || null; pDelArmed = false;
  $("#paperTitle").textContent = p ? "Edit paper" : "Add paper";
  $("#p-name").value = p ? p.name : ""; $("#p-short").value = p ? p.short || "" : ""; $("#p-folder").value = p ? p.folder || "" : "";
  $("#p-mine").checked = !!(p && p.mine);
  const used = new Set(papersList().map((x) => +x.color));
  const col = p ? +p.color || 0 : [...Array(PAL).keys()].find((i) => !used.has(i)) ?? papersList().length % PAL;
  const sw = $("#swatches"); sw.textContent = "";
  for (let i = 0; i < PAL; i++) {
    sw.append(h("input", { type: "radio", name: "pcol", id: "pcol" + i, value: String(i), checked: i === col }),
      h("label", { for: "pcol" + i, title: "Colour " + (i + 1), style: `--c:${PALETTE[i]}` }));
  }
  const del = $("#pDelete"); del.hidden = !p; del.textContent = "Remove paper";
  $("#paperDlg").showModal(); setTimeout(() => $("#p-name").focus(), 30);
}
async function savePaper(ev) {
  ev.preventDefault();
  const name = $("#p-name").value.trim(); if (!name) return;
  const folderRaw = $("#p-folder").value.trim(), folder = folderRaw ? safeUrl(folderRaw) : "";
  if (folderRaw && !folder) { toast("That folder link doesn't look right."); return; }
  const color = +((document.querySelector('input[name="pcol"]:checked') || {}).value || 0);
  const p = { ...(editingPaper || {}), id: editingPaper ? editingPaper.id : "p" + uid().slice(1), name, short: $("#p-short").value.trim(), folder, color, mine: $("#p-mine").checked };
  $("#paperDlg").close();
  if (await guard(() => store.putPaper(p))) toast(editingPaper ? "Paper updated" : `Added ${name}`);
}

/* ---------- phone reminders ---------- */
async function openFeed() {
  const input = $("#feed-url"), open = $("#feedOpen"), note = $("#feedNote");
  $("#feedDlg").showModal();
  if (store.DEMO) {
    input.value = "Available once the diary is connected to Supabase";
    $("#feedCopy").disabled = true; open.hidden = true;
    note.textContent = "In demo mode you can still download a one-off copy below.";
    return;
  }
  input.value = "Making your link…";
  try {
    const t = await store.feedToken();
    const url = `${location.origin}/api/feed?t=${t}`;
    input.value = url; open.href = url.replace(/^https?:/, "webcal:"); open.hidden = false; $("#feedCopy").disabled = false;
  } catch (e) { console.error(e); input.value = "Couldn't make your link. Try again in a moment."; }
}
function downloadIcs() {
  const from = addDays(today0(), -1);
  const evs = allEvents().filter((e) => pd(e.date) >= from);
  if (!evs.length) { toast("Nothing coming up to download yet."); return; }
  const blob = new Blob([buildIcs(evs, { papers: data.papers })], { type: "text/calendar" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `schedulu-${ds(today0())}.ics` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- toast ---------- */
let toastT = null;
function toast(msg) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div", { class: "toast", role: "status" }, icon(ICON.check), msg); document.body.append(t);
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200);
}

/* ---------- login ---------- */
// Decorative month preview on the sign-in panel: this month, today highlighted, a few coloured dots.
function renderMini() {
  const box = $("#miniGrid"); if (!box) return;
  box.textContent = "";
  const t = today0(), first = new Date(t.getFullYear(), t.getMonth(), 1), start = addDays(first, -((first.getDay() + 6) % 7));
  for (let i = 0; i < 35; i++) {
    const d = addDays(start, i), inMonth = d.getMonth() === t.getMonth();
    const cell = h("span", { class: ds(d) === ds(t) ? "on" : null, style: inMonth ? null : "opacity:.35" }, String(d.getDate()));
    if (inMonth && [3, 8, 10, 15, 17, 22, 24, 29].includes(d.getDate())) cell.append(h("i", { style: `background:var(--p${d.getDate() % 6})` }));
    box.append(cell);
  }
}
function showLogin(msg = "") {
  S.inApp = false;
  store.unsubscribe();
  $("#app").hidden = true; $("#login").hidden = false;
  $("#login").classList.remove("leaving");
  renderMini();
  const t = today0(), n = t.getDate(), suf = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  $("#loginDate").textContent = `${DOWL[t.getDay()]} ${n}${suf} ${MONTHS[t.getMonth()]}`;
  $("#demoNote").hidden = !store.DEMO;
  $("#loginStatus").textContent = msg;
  $("#li-pass").value = "";
}
async function enterApp(animate) {
  try { await store.load(); }
  catch (e) {
    if (e.code === "not_member") { await store.signOut(); showLogin("This account isn't in the diary yet. Ask whoever set it up to add you."); return; }
    console.error(e); showLogin("Couldn't open the diary. Check your connection and try again."); return;
  }
  const go = () => {
    S.inApp = true;
    applyMyTheme();
    $("#login").hidden = true;
    const app = $("#app"); app.hidden = false; app.classList.remove("enter"); void app.offsetWidth; app.classList.add("enter");
    store.subscribe(); render();
    if (!me.name) { $("#n-name").value = ""; $("#nameDlg").showModal(); }
  };
  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) { $("#login").classList.add("leaving"); setTimeout(go, 200); }
  else go();
}
async function onLogin(ev) {
  ev.preventDefault();
  const email = $("#li-email").value.trim(), pass = $("#li-pass").value, st = $("#loginStatus"), book = $("#loginForm");
  if (!store.DEMO && (!email || !pass)) { st.textContent = "Enter your email and password."; return; }
  st.textContent = "Signing in…"; $("#unlockBtn").disabled = true;
  try { await store.signIn(email, pass); st.textContent = ""; await enterApp(true); }
  catch (e) {
    st.textContent = e.message || "Couldn't sign in. Try again.";
    book.classList.remove("shake"); void book.offsetWidth; book.classList.add("shake");
  } finally { $("#unlockBtn").disabled = false; }
}
async function onForgot() {
  const email = $("#li-email").value.trim(), st = $("#loginStatus");
  if (store.DEMO) { st.textContent = "No password needed in demo mode. Select Sign in."; return; }
  if (!email) { st.textContent = "Enter your email first, then select this again."; $("#li-email").focus(); return; }
  try { await store.sendMagicLink(email); st.textContent = "Check your inbox for a sign-in link."; }
  catch (e) { st.textContent = e.message || "Couldn't send the link. Try again."; }
}

/* ---------- wiring ---------- */
$("#loginForm").addEventListener("submit", onLogin);
$("#forgotBtn").addEventListener("click", onForgot);
applyLook(cachedLook());
// Light / dark switch. Follows the device until you pick one, then remembers it.
const THEME_KEY = "schedulur-theme", darkQuery = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme || (darkQuery.matches ? "dark" : "light")) === "dark";
function syncTheme() {
  const d = isDark(), b = $("#themeBtn");
  b.setAttribute("aria-checked", String(d)); b.title = d ? "Switch to light mode" : "Switch to dark mode";
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
}
$("#themeBtn").addEventListener("click", () => {
  const t = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); if (me.id) localStorage.setItem(`${THEME_KEY}:${me.id}`, t); } catch {}
  syncTheme();
});
// Light or dark is per account too: on signing in, use what this person picked (or follow the device).
function applyMyTheme() {
  let t = null; try { t = localStorage.getItem(`${THEME_KEY}:${me.id}`); } catch {}
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  try { if (t) localStorage.setItem(THEME_KEY, t); else localStorage.removeItem(THEME_KEY); } catch {}
  syncTheme();
}
darkQuery.addEventListener("change", syncTheme);
syncTheme();
$("#lockBtn").addEventListener("click", async () => { await store.signOut(); showLogin("You've signed out."); });
$("#quick").addEventListener("input", renderPreview);
$("#quick").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); quickAdd(); } });
$("#quickAdd").addEventListener("click", quickAdd);
$("#detailBtn").addEventListener("click", () => openEditor(null));
$("#prevM").addEventListener("click", () => stepCal(-1));
$("#nextM").addEventListener("click", () => stepCal(1));
for (const b of document.querySelectorAll("#calView button")) b.addEventListener("click", () => setView(b.dataset.view));
$("#todayM").addEventListener("click", () => { const t = today0(); S.month = new Date(t.getFullYear(), t.getMonth(), 1); S.sel = ds(t); S.anchor = null; renderMonth(); renderLegend(); renderDaySheet(); });
for (const b of document.querySelectorAll(".maintabs [role=tab]")) b.addEventListener("click", () => setTab(b.dataset.tab));
$(".maintabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const order = Object.keys(TABS), t = order[(order.indexOf(S.tab) + (e.key === "ArrowRight" ? 1 : order.length - 1)) % order.length];
  setTab(t); $(`.maintabs [data-tab="${t}"]`).focus();
});
$("#planPrev").addEventListener("click", () => stepPlan(-1));
$("#newBlock").addEventListener("click", () => openBlockDlg());
$("#b-group").addEventListener("change", () => { $("#bLocWrap").hidden = $("#b-group").value !== "place"; });
$("#blockForm").addEventListener("submit", saveBlock);
$("#bClose").addEventListener("click", () => $("#blockDlg").close());
$("#bCancelEdit").addEventListener("click", () => openBlockDlg());
$("#planNext").addEventListener("click", () => stepPlan(1));
$("#planToday").addEventListener("click", () => { S.planAnchor = null; renderPlanner(); });
for (const b of document.querySelectorAll("#planRange button")) b.addEventListener("click", () => { S.planWeeks = +b.dataset.r; S.planAnchor = null; try { localStorage.setItem(PKEY, String(S.planWeeks)); } catch {} renderPlanner(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.armed) { S.armed = null; renderPlanner(); } });
$("#expandCal").addEventListener("click", () => { S.wide = !S.wide; try { localStorage.setItem(EKEY, S.wide ? "1" : "0"); } catch {} applyWide(); });
$("#edForm").addEventListener("submit", saveEditor);
$("#edCancel").addEventListener("click", () => $("#editor").close());
$("#addLink").addEventListener("click", attachLink);
$("#f-link").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); attachLink(); } });
$("#f-link").addEventListener("paste", () => setTimeout(attachLink, 0));
$("#f-type").addEventListener("change", () => { setRemindFor($("#f-type").value, typeInfo($("#f-type").value).remind); updateEdLinks(); });
$("#f-paper").addEventListener("change", () => { const p = data.papers.get($("#f-paper").value); if (p && p.mine) $("#f-who").value = "mine"; });
for (const id of ["f-title", "f-date", "f-time", "f-end", "f-loc", "f-notes"]) $("#" + id).addEventListener("input", updateEdLinks);
$("#edDelete").addEventListener("click", async () => {
  if (!editing) return;
  if (!delArmed) { delArmed = true; $("#edDelete").textContent = "Press again to delete"; return; }
  const { id, title, seriesId, date } = editing;
  const all = seriesId && seriesId !== AUTO && $("#f-series").checked;
  $("#editor").close();
  if (all) {
    const ids = allEvents().filter((x) => x.seriesId === seriesId && x.date >= date).map((x) => x.id);
    if (await guard(() => store.removeEvents(ids))) toast(`Deleted ${ids.length} entries`);
  } else if (await guard(() => store.removeEvent(id))) toast(`Deleted "${title}"`);
});
$("#f-repeat").addEventListener("change", () => { $("#untilWrap").hidden = $("#f-repeat").value === "0"; });
$("#f-date").addEventListener("change", () => { if (!editing) $("#f-until").value = termEndFor($("#f-date").value || ds(today0())); });
$("#f-series").addEventListener("change", () => { if (delArmed) { delArmed = false; $("#edDelete").textContent = "Delete"; } });
$("#cycCancel").addEventListener("click", () => $("#cycleDlg").close());
$("#cycleForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const even = $("#cyc-even").checked;
  $("#cycleDlg").close();
  if (even === flip()) return;
  if (await guard(() => store.putSettings({ cycle_flip: even }))) toast(`Week 1 is now ${even ? "even" : "odd"} term weeks`);
});
$("#catForm").addEventListener("submit", saveCat);
$("#gAdd").addEventListener("click", addGroup);
$("#g-name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addGroup(); } });
$("#cClose").addEventListener("click", () => $("#catDlg").close());
$("#cCancelEdit").addEventListener("click", () => openCats());
$("#addPaper").addEventListener("click", () => openPaper(null));
$("#paperForm").addEventListener("submit", savePaper);
$("#pCancel").addEventListener("click", () => $("#paperDlg").close());
$("#pDelete").addEventListener("click", async () => {
  if (!editingPaper) return;
  if (!pDelArmed) { pDelArmed = true; $("#pDelete").textContent = "Press again to remove"; return; }
  const id = editingPaper.id;
  $("#paperDlg").close();
  if (await guard(() => store.removePaper(id))) toast("Paper removed. Its entries are still in the diary.");
});
function closeDriveMenu() { $("#driveMenu").hidden = true; $("#driveBtn").setAttribute("aria-expanded", "false"); }
$("#driveBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  // nothing linked yet: go straight to linking one
  if (!$("#driveLinks").children.length && !store.readOnly()) { $("#driveSet").click(); return; }
  const m = $("#driveMenu"), open = m.hidden;
  m.hidden = !open; $("#driveBtn").setAttribute("aria-expanded", String(open));
  if (open) (m.querySelector("a, button") || m).focus();
});
document.addEventListener("click", (e) => { if (!e.target.closest("#driveWrap")) closeDriveMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#driveMenu").hidden) { closeDriveMenu(); $("#driveBtn").focus(); } });
$("#driveSet").addEventListener("click", () => {
  closeDriveMenu();
  const st = data.settings;
  $("#d-url").value = st.folder || ""; $("#d-name").value = st.folder_name || "";
  $("#d-url2").value = st.folder2 || ""; $("#d-name2").value = st.folder2_name || "";
  $("#driveDlg").showModal();
});
$("#dCancel").addEventListener("click", () => $("#driveDlg").close());
$("#driveForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const raw = $("#d-url").value.trim(), u = raw ? safeUrl(raw) : "";
  const raw2 = $("#d-url2").value.trim(), u2 = raw2 ? safeUrl(raw2) : "";
  if ((raw && !u) || (raw2 && !u2)) { toast("That folder link doesn't look right."); return; }
  if (u2 && !store.DEMO && !data.drive2Col) { toast("Run supabase/second-drive.sql in Supabase to add a second folder."); return; }
  $("#driveDlg").close();
  const next = { folder: u, folder_name: $("#d-name").value.trim(), folder2: u2, folder2_name: $("#d-name2").value.trim() };
  if (await guard(() => store.putSettings(next))) toast(u || u2 ? "Drive folders saved" : "Drive folders removed");
});
$("#feedBtn").addEventListener("click", openFeed);
$("#feedClose").addEventListener("click", () => $("#feedDlg").close());
$("#icsBtn").addEventListener("click", downloadIcs);
$("#feedCopy").addEventListener("click", async () => {
  const input = $("#feed-url");
  try { await navigator.clipboard.writeText(input.value); toast("Link copied"); } catch { input.select(); }
});
$("#profileBtn").addEventListener("click", openProfile);
for (const [id, key] of [["#spFrom", "from"], ["#spTo", "to"], ["#spCap", "cap"]]) $(id).addEventListener("change", (e) => { S.study[key] = +e.target.value; saveStudy(); renderStudyPanel(); });
$("#spLocked").addEventListener("change", (e) => { S.study.locked = e.target.checked; saveStudy(); $("#spLockTip").hidden = !e.target.checked; });
$("#spGo").addEventListener("click", runSuggest);
$("#spClear").addEventListener("click", clearSuggestions);
$("#spSave").addEventListener("click", () => {
  const f = $("#spSaveForm"); f.hidden = !f.hidden;
  if (!f.hidden) { const tw = termOf(S.planAnchor); $("#spName").value = tw ? `${tw.term} week ${tw.n}${S.planWeeks > 1 ? `–${tw.n + 1}` : ""} plan` : ""; $("#spName").select(); $("#spName").focus(); }
});
$("#spSaveCancel").addEventListener("click", () => { $("#spSaveForm").hidden = true; });
$("#spSaveForm").addEventListener("submit", saveCurrentPlan);
$("#todoForm").addEventListener("submit", addTodo);
$("#msgForm").addEventListener("submit", sendNote);
$("#msgClose").addEventListener("click", () => $("#msgDlg").close());
$("#msgText").addEventListener("input", (e) => { const n = e.target.value.length; $("#msgCount").textContent = n > 100 ? `${140 - n} left` : ""; });
for (const b of document.querySelectorAll("#todoTabs button")) b.addEventListener("click", () => { S.todoView = b.dataset.v; renderTodos(); });
$("#profileDlg").addEventListener("close", () => { if (!lookSaved) { applyLook(savedLook()); syncTheme(); } });
$("#lkReset").addEventListener("click", () => { draftLook = { ...DEFAULT_LOOK }; previewLook(); });
$("#pf-file").addEventListener("change", (e) => pickPhoto(e.target.files[0]));
$("#pfPicRemove").addEventListener("click", () => { pfAvatar = ""; $("#pf-file").value = ""; showPfPic(); });
$("#todoEdit").addEventListener("submit", saveTodo);
$("#tdCancel").addEventListener("click", () => $("#todoDlg").close());
$("#tdUndate").addEventListener("click", () => { $("#td-date").value = ""; $("#td-time").value = ""; $("#tdUndate").hidden = true; syncTodoRemind(); });
for (const id of ["#td-date", "#td-time"]) $(id).addEventListener("input", syncTodoRemind);
$("#tdDelete").addEventListener("click", async () => {
  if (!todoDelArmed) { todoDelArmed = true; $("#tdDelete").textContent = "Press again to delete"; return; }
  $("#todoDlg").close(); await guard(() => store.removeTodos([editingTodo.id]));
});
$("#dlAdd").addEventListener("click", () => openDeadline());
$("#dlForm").addEventListener("submit", saveDeadline);
$("#dlCancel").addEventListener("click", () => $("#dlDlg").close());
$("#dlDelete").addEventListener("click", async () => {
  if (!dlDelArmed) { dlDelArmed = true; $("#dlDelete").textContent = "Press again to delete"; return; }
  $("#dlDlg").close(); if (await guard(() => store.removeEvent(editingDl.id))) toast(`Deleted "${editingDl.title}"`);
});
for (const b of document.querySelectorAll("#dlKinds button")) b.addEventListener("click", () => { S.dlKind = b.dataset.k; renderDeadlines(); });
$("#dlShowDone").addEventListener("change", (e) => { S.dlShowDone = e.target.checked; renderDeadlines(); });
$("#profileForm").addEventListener("submit", saveProfile);
$("#pfClose").addEventListener("click", () => $("#profileDlg").close());
$("#pfPassBtn").addEventListener("click", savePassword);
$("#pfSignOut").addEventListener("click", async () => { $("#profileDlg").close(); await store.signOut(); showLogin("You've signed out."); });
$("#whose").addEventListener("change", (e) => { store.viewCalendar(e.target.value); S.anchor = null; S.planAnchor = null; S.markOpen = false; render(); });
$("#nameForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = $("#n-name").value.trim(); if (!name) return;
  $("#nameDlg").close();
  if (await guard(() => store.setMyName(name))) toast(`Welcome, ${name.split(" ")[0]}`);
});

store.onChange(render);
store.onAuth((event) => { if (event === "SIGNED_OUT" && S.inApp) showLogin(); });
setInterval(() => { if (S.inApp) { renderHeader(); renderHeads(); renderAgenda(); } }, 60e3);

(async function boot() {
  const user = await store.currentUser().catch(() => null);
  if (user) await enterApp(false);
  else showLogin();
})();
