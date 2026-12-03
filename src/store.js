// Data layer. Talks to Supabase when it's configured; otherwise runs a local demo diary in this browser.
//
// Everyone has their own calendar. Everything you can see is loaded into `raw`; `data` is the calendar
// currently on screen (yours, or someone who has shared theirs with you, read-only). The database's
// row-level security decides what you can see and change; this file never relies on hiding things.
import { createClient } from "@supabase/supabase-js";

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const DEMO = !URL || !KEY;
const sb = DEMO ? null : createClient(URL, KEY);
const DKEY = "schedulur:demo";

export const data = { events: new Map(), papers: new Map(), categories: new Map(), groups: new Map(), marks: new Map(), todos: new Map(), messages: [], savedPlans: [], settings: {}, members: new Map(),
  sharesOut: new Set(), sharesIn: new Set() };
export const me = { id: null, name: "", color: null };
export const view = { owner: null };
const raw = { events: new Map(), papers: new Map(), categories: [], groups: [], settings: [], marks: new Map(), todos: new Map() };
let listener = () => {};
export const onChange = (fn) => { listener = fn; };
// True while looking at someone else's calendar.
export const readOnly = () => !!view.owner && !!me.id && view.owner !== me.id;
// Calendars you can open: yours, then anyone who has shared theirs with you.
export const viewables = () => [me.id, ...[...data.sharesIn].filter((id) => id !== me.id)];

/* ---------- auth ---------- */
export async function currentUser() {
  if (DEMO) { try { return sessionStorage.getItem(DKEY + ":in") ? { id: "demo" } : null; } catch { return null; } }
  const { data: { session } } = await sb.auth.getSession();
  return session?.user ?? null;
}
export async function signIn(email, password) {
  if (DEMO) { try { sessionStorage.setItem(DKEY + ":in", "1"); } catch {} return { id: "demo" }; }
  const { data: d, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message);
  return d.user;
}
export async function sendMagicLink(email) {
  if (DEMO) return;
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin } });
  if (error) throw new Error(error.message);
}
export async function changePassword(password) {
  if (DEMO) return;
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}
export async function signOut() {
  if (DEMO) { try { sessionStorage.removeItem(DKEY + ":in"); } catch {} return; }
  view.owner = null;
  await sb.auth.signOut();
}
export function onAuth(fn) {
  if (DEMO) return;
  sb.auth.onAuthStateChange((event, session) => fn(event, session?.user ?? null));
}
export async function accessToken() {
  if (DEMO) return null;
  const { data: { session } } = await sb.auth.getSession();
  return session?.access_token ?? null;
}

/* ---------- mapping ---------- */
const fromRow = (r) => ({ id: r.id, by: r.owner, scope: r.scope, title: r.title, type: r.type === "seminar" ? "lecture" : r.type, date: r.date, time: r.time || "", endTime: r.end_time || "",
  location: r.location || "", paper: r.paper || "", remind: r.remind, links: Array.isArray(r.links) ? r.links : [], notes: r.notes || "", done: !!r.done, seriesId: r.series_id || "",
  kind: r.kind || "", status: r.status || "", created: r.created_at || "" });
const toRow = (e) => ({ id: e.id, owner: e.by || me.id, scope: e.scope === "mine" ? "mine" : "shared", title: e.title, type: e.type, date: e.date, time: e.time || "",
  end_time: e.endTime || "", location: e.location || "", paper: e.paper || null, remind: +e.remind || 0, links: e.links || [], notes: e.notes || "", done: !!e.done, series_id: e.seriesId || null,
  ...(data.deadlineCols ? { kind: e.kind || "", status: e.status || "" } : {}) });

// Rebuild `data` for the calendar on screen.
function project() {
  const o = view.owner;
  data.events = new Map([...raw.events].filter(([, e]) => e.by === o));
  data.papers = new Map([...raw.papers].filter(([, p]) => p.owner === o));
  data.categories = new Map(raw.categories.filter((c) => c.owner === o).map((c) => [c.id, c]));
  data.groups = new Map(raw.groups.filter((g) => g.owner === o).map((g) => [g.id, g]));
  data.settings = raw.settings.find((s) => s.id === o) || {};
  data.marks = o === me.id ? raw.marks : new Map();   // stars are private, so only on your own calendar
  data.todos = o === me.id ? raw.todos : new Map();   // so are to-dos
}
export function viewCalendar(ownerId) {
  view.owner = viewables().includes(ownerId) ? ownerId : me.id;
  project(); listener();
}

/* ---------- loading ---------- */
let seeded = [];
async function loadDemo() {
  me.id = "demo";
  try {
    const j = JSON.parse(localStorage.getItem(DKEY) || "{}");
    raw.events = new Map(Object.values(j.events || {}).map((e) => [e.id, { ...e, by: e.by || "demo" }]));
    raw.papers = new Map(Object.values(j.papers || {}).map((p) => [p.id, { ...p, owner: p.owner || "demo" }]));
    raw.categories = Object.values(j.categories || {}).map((c) => ({ ...c, owner: c.owner || "demo" }));
    raw.groups = Object.values(j.groups || {}).map((g) => ({ ...g, owner: g.owner || "demo" }));
    raw.marks = new Map(Object.values(j.marks || {}).map((m) => [m.date, m]));
    raw.todos = new Map(Object.values(j.todos || {}).map((t) => [t.id, t]));
    data.messages = Array.isArray(j.messages) ? j.messages : []; data.drive2Col = true;
    data.savedPlans = Array.isArray(j.savedPlans) ? j.savedPlans : []; data.savedReady = true;
    raw.settings = [{ ...(j.settings || {}), id: "demo" }];
    me.name = j.name || ""; me.color = j.color ?? null; me.avatar = j.avatar || ""; me.tz = j.tz ?? null;
    seeded = Array.isArray(j.seeded) ? j.seeded : [];
  } catch {}
  data.members = new Map([["demo", { id: "demo", name: me.name, color: me.color, avatar: me.avatar, tz: me.tz }]]);
  // First time in this browser: add the starter timetable (once, so deleted entries stay deleted).
  const seed = await import("./seed-demo.js");
  if (!seeded.includes(seed.SEED_ID)) {
    for (const [id, e] of raw.events) if (seed.seriesIds.includes(e.seriesId)) raw.events.delete(id);
    for (const p of seed.papers) if (!raw.papers.has(p.id)) raw.papers.set(p.id, { ...p, owner: "demo" });
    for (const e of seed.events) if (!raw.events.has(e.id)) raw.events.set(e.id, { ...e, by: "demo" });
    seeded.push(seed.SEED_ID);
    saveDemo();
  }
  data.deadlineCols = true; data.todosReady = true;
  view.owner = "demo";
  project();
}
function saveDemo() {
  const own = raw.settings.find((s) => s.id === "demo") || {};
  const { id, ...settings } = own;
  try {
    localStorage.setItem(DKEY, JSON.stringify({ events: Object.fromEntries(raw.events), papers: Object.fromEntries(raw.papers),
      categories: Object.fromEntries(raw.categories.map((c) => [c.id, c])), groups: Object.fromEntries(raw.groups.map((g) => [g.id, g])),
      marks: Object.fromEntries(raw.marks), todos: Object.fromEntries(raw.todos), messages: data.messages, savedPlans: data.savedPlans, settings, name: me.name, color: me.color, avatar: me.avatar, tz: me.tz, seeded }));
  } catch {}
}

export async function load() {
  if (DEMO) { await loadDemo(); return; }
  const user = await currentUser();
  me.id = user?.id ?? null;
  const [ev, pa, se, mem, cat, mk, grp, sh, td, cols, tdc, lk, ms, tdn, sp, f2] = await Promise.all([
    sb.from("events").select("*").order("date"),
    sb.from("papers").select("*").order("name"),
    sb.from("settings").select("*"),
    sb.from("members").select("*"),
    sb.from("categories").select("*").order("name"),
    sb.from("marks").select("date, color, note"),
    sb.from("groups").select("*"),
    sb.from("shares").select("owner, viewer"),
    sb.from("todos").select("*").order("created_at"),
    sb.from("events").select("kind").limit(1),
    sb.from("todos").select("done_at").limit(1),
    sb.from("settings").select("look").limit(1),
    sb.from("messages").select("*").order("created_at", { ascending: false }).limit(300),
    sb.from("todos").select("notes, remind").limit(1),
    sb.from("saved_plans").select("*").order("created_at", { ascending: false }),
    sb.from("settings").select("folder2").limit(1),
  ]);
  for (const r of [ev, pa, se, mem]) if (r.error) throw r.error;
  data.members = new Map(mem.data.map((m) => [m.user_id, { id: m.user_id, name: m.display_name, color: m.color ?? null, avatar: m.avatar || "", tz: m.tz ?? null }]));
  if (!data.members.has(me.id)) { const err = new Error("not_member"); err.code = "not_member"; throw err; }
  me.name = data.members.get(me.id).name; me.color = data.members.get(me.id).color; me.avatar = data.members.get(me.id).avatar; me.tz = data.members.get(me.id).tz;
  data.colorReady = mem.data.length ? "color" in mem.data[0] : false;
  data.avatarReady = mem.data.length ? "avatar" in mem.data[0] : false;
  data.tzReady = mem.data.length ? "tz" in mem.data[0] : false;

  raw.events = new Map(ev.data.map((r) => [r.id, fromRow(r)]));
  raw.papers = new Map(pa.data.map((p) => [p.id, { id: p.id, owner: p.owner, name: p.name, short: p.short, folder: p.folder, color: p.color, mine: p.mine }]));
  // Before accounts.sql has been run, settings live in one shared "main" row: treat it as yours.
  raw.settings = se.data.map((s) => (s.id === "main" && !se.data.some((x) => x.id === me.id) ? { ...s, id: me.id } : s));
  raw.categories = cat.error ? [] : cat.data.map((c) => ({ id: c.id, owner: c.owner, name: c.name, color: c.color, emoji: c.emoji || "", parents: Array.isArray(c.parents) ? c.parents : null }));
  raw.groups = grp.error ? [] : grp.data.map((g) => ({ id: g.id, owner: g.owner, name: g.name, position: g.position }));
  raw.marks = new Map(mk.error ? [] : mk.data.map((m) => [m.date, { date: m.date, color: m.color, note: m.note || "" }]));
  data.categoriesReady = !cat.error; data.marksReady = !mk.error; data.groupsReady = !grp.error;
  data.sharingReady = !sh.error;
  data.todosReady = !td.error; data.deadlineCols = !cols.error; data.doneAtCol = !tdc.error; data.lookCol = !lk.error; data.todoExtraCols = !tdn.error;
  data.savedReady = !sp.error; data.drive2Col = !f2.error;
  data.savedPlans = sp.error ? [] : sp.data.filter((x) => x.owner === me.id).map((x) => ({ id: x.id, name: x.name, start: x.start_date, weeks: x.weeks, blocks: x.blocks || [], at: x.created_at }));
  data.msgsReady = !ms.error;
  data.messages = ms.error ? [] : ms.data.map((m) => ({ id: m.id, from: m.sender, to: m.recipient, text: m.text, at: m.created_at, seen: m.seen_at || "" }));
  raw.todos = new Map(td.error ? [] : td.data.map((t) => [t.id, { id: t.id, text: t.text, done: !!t.done, date: t.date || "", time: t.time || "", created: t.created_at, doneAt: t.done_at || "", notes: t.notes || "", remind: +t.remind || 0 }]));
  data.sharesOut = new Set(sh.error ? [] : sh.data.filter((s) => s.owner === me.id).map((s) => s.viewer));
  data.sharesIn = new Set(sh.error ? [] : sh.data.filter((s) => s.viewer === me.id).map((s) => s.owner));

  if (!view.owner || !viewables().includes(view.owner)) view.owner = me.id;
  project();
}

let channel = null, reloadT = null;
export function subscribe() {
  if (DEMO || channel) return;
  const again = () => { clearTimeout(reloadT); reloadT = setTimeout(async () => { try { await load(); listener(); } catch {} }, 250); };
  channel = sb.channel("diary");
  for (const table of ["events", "papers", "settings", "categories", "marks", "groups", "shares", "members", "todos", "messages"])
    channel.on("postgres_changes", { event: "*", schema: "public", table }, again);
  channel.subscribe();
  // Catch up after the laptop wakes or the tab comes back.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) again(); });
}
export function unsubscribe() { if (channel) { sb.removeChannel(channel); channel = null; } }

/* ---------- writes (optimistic: update locally, then save). Only ever to your own calendar. ---------- */
async function run(q) { const { error } = await q; if (error) throw error; }
function mustBeMine() { if (readOnly()) throw Object.assign(new Error("read_only"), { code: "read_only" }); }
const changed = () => { project(); listener(); };

export async function putEvent(e) {
  mustBeMine();
  const ev = { ...e, by: me.id };
  raw.events.set(ev.id, ev); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("events").upsert(toRow(ev)));
}
// Several entries in one request (a repeating series, or "this and later" edits).
export async function putEvents(list) {
  mustBeMine();
  const evs = list.map((e) => ({ ...e, by: me.id }));
  for (const ev of evs) raw.events.set(ev.id, ev);
  changed();
  if (DEMO) return saveDemo();
  await run(sb.from("events").upsert(evs.map(toRow)));
}
export async function removeEvents(ids) {
  mustBeMine();
  for (const id of ids) raw.events.delete(id);
  changed();
  if (DEMO) return saveDemo();
  await run(sb.from("events").delete().eq("owner", me.id).in("id", ids));
}
export async function removeEvent(id) { return removeEvents([id]); }
export async function putPaper(p) {
  mustBeMine();
  const row = { id: p.id, owner: me.id, name: p.name, short: p.short || "", folder: p.folder || "", color: +p.color || 0, mine: !!p.mine };
  raw.papers.set(p.id, row); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("papers").upsert(row));
}
export async function removePaper(id) {
  mustBeMine();
  raw.papers.delete(id);
  for (const e of raw.events.values()) if (e.paper === id) e.paper = "";
  changed();
  if (DEMO) return saveDemo();
  await run(sb.from("papers").delete().eq("owner", me.id).eq("id", id));
}
// Categories and headers are per person; after accounts.sql their key is (owner, id).
const upsertKey = () => (data.sharingReady ? "owner,id" : "id");
export async function putCategory(c) {
  mustBeMine();
  const row = { id: c.id, owner: me.id, name: c.name, color: +c.color || 0, emoji: c.emoji || "" };
  if (Array.isArray(c.parents)) row.parents = c.parents;
  raw.categories = [...raw.categories.filter((x) => !(x.owner === me.id && x.id === c.id)), row]; changed();
  if (DEMO) return saveDemo();
  await run(sb.from("categories").upsert(row, { onConflict: upsertKey() }));
}
export async function removeCategory(id) {
  mustBeMine();
  raw.categories = raw.categories.filter((x) => !(x.owner === me.id && x.id === id)); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("categories").delete().eq("owner", me.id).eq("id", id));
}
export async function putGroup(g) {
  mustBeMine();
  const row = { id: g.id, owner: me.id, name: g.name, position: +g.position || 0 };
  raw.groups = [...raw.groups.filter((x) => !(x.owner === me.id && x.id === g.id)), row]; changed();
  if (DEMO) return saveDemo();
  await run(sb.from("groups").upsert(row, { onConflict: upsertKey() }));
}
export async function removeGroup(id) {
  mustBeMine();
  raw.groups = raw.groups.filter((x) => !(x.owner === me.id && x.id === id)); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("groups").delete().eq("owner", me.id).eq("id", id));
}
export async function putMark(m) {
  mustBeMine();
  const row = { date: m.date, color: +m.color || 0, note: m.note || "" };
  raw.marks.set(m.date, row); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("marks").upsert({ owner: me.id, ...row }, { onConflict: "owner,date" }));
}
export async function removeMark(date) {
  mustBeMine();
  raw.marks.delete(date); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("marks").delete().eq("owner", me.id).eq("date", date));
}
export async function putSettings(s) {
  mustBeMine();
  const own = { ...(raw.settings.find((x) => x.id === me.id) || {}), ...s, id: me.id };
  raw.settings = [...raw.settings.filter((x) => x.id !== me.id), own]; changed();
  if (DEMO) return saveDemo();
  await run(sb.from("settings").upsert({ id: me.id, folder: own.folder || "", cycle_flip: !!own.cycle_flip,
    ...(data.drive2Col ? { folder2: own.folder2 || "", folder_name: own.folder_name || "", folder2_name: own.folder2_name || "" } : {}) }));
}

// Your appearance. Saved on your own settings row, even while you're looking at someone else's calendar.
export const myLook = () => (raw.settings.find((x) => x.id === me.id) || {}).look || null;
export async function putLook(look) {
  const own = { ...(raw.settings.find((x) => x.id === me.id) || {}), look, id: me.id };
  raw.settings = [...raw.settings.filter((x) => x.id !== me.id), own];
  if (DEMO) return saveDemo();
  if (!data.lookCol) return;
  await run(sb.from("settings").upsert({ id: me.id, folder: own.folder || "", cycle_flip: !!own.cycle_flip, look }));
}

/* ---------- notes to each other ---------- */
export async function sendMessage(to, text, id) {
  const m = { id, from: me.id, to, text, at: new Date().toISOString(), seen: "" };
  data.messages = [m, ...data.messages]; listener();
  if (DEMO) return saveDemo();
  await run(sb.from("messages").insert({ id, sender: me.id, recipient: to, text }));
}
export async function markSeen(ids) {
  if (!ids.length) return;
  const now = new Date().toISOString();
  data.messages = data.messages.map((m) => (ids.includes(m.id) ? { ...m, seen: now } : m)); listener();
  if (DEMO) return saveDemo();
  await run(sb.from("messages").update({ seen_at: now }).eq("recipient", me.id).in("id", ids));
}
/* ---------- saved study plans (private) ---------- */
export async function savePlan(p) {
  data.savedPlans = [p, ...data.savedPlans.filter((x) => x.id !== p.id)]; listener();
  if (DEMO) return saveDemo();
  await run(sb.from("saved_plans").upsert({ id: p.id, owner: me.id, name: p.name, start_date: p.start, weeks: p.weeks, blocks: p.blocks }));
}
export async function removeSavedPlan(id) {
  data.savedPlans = data.savedPlans.filter((x) => x.id !== id); listener();
  if (DEMO) return saveDemo();
  await run(sb.from("saved_plans").delete().eq("id", id));
}

export async function deleteMessage(id) {
  data.messages = data.messages.filter((m) => m.id !== id); listener();
  if (DEMO) return saveDemo();
  await run(sb.from("messages").delete().eq("id", id));
}

/* ---------- to-dos (private) ---------- */
export async function putTodo(t) {
  mustBeMine();
  const row = { id: t.id, text: t.text, done: !!t.done, date: t.date || "", time: t.date ? t.time || "" : "", created: t.created || new Date().toISOString(),
    doneAt: t.done ? t.doneAt || new Date().toISOString() : "", notes: t.notes || "", remind: t.date && t.time ? +t.remind || 0 : 0 };
  raw.todos.set(t.id, row); changed();
  if (DEMO) return saveDemo();
  await run(sb.from("todos").upsert({ id: row.id, owner: me.id, text: row.text, done: row.done, date: row.date || null, time: row.time,
    ...(data.doneAtCol ? { done_at: row.doneAt || null } : {}), ...(data.todoExtraCols ? { notes: row.notes, remind: row.remind } : {}) }));
}
export async function removeTodos(ids) {
  mustBeMine();
  for (const id of ids) raw.todos.delete(id);
  changed();
  if (DEMO) return saveDemo();
  await run(sb.from("todos").delete().eq("owner", me.id).in("id", ids));
}

/* ---------- profile and sharing ---------- */
export async function setProfile({ name, color, avatar, tz }) {
  me.name = name; if (color !== undefined) me.color = color; if (avatar !== undefined) me.avatar = avatar; if (tz !== undefined) me.tz = tz;
  data.members.set(me.id, { id: me.id, name, color: me.color, avatar: me.avatar || "", tz: me.tz ?? null }); listener();
  if (DEMO) return saveDemo();
  const row = { display_name: name };
  if (data.colorReady && color !== undefined) row.color = color;
  if (data.avatarReady && avatar !== undefined) row.avatar = avatar || null;
  if (data.tzReady && tz !== undefined) row.tz = tz;
  await run(sb.from("members").update(row).eq("user_id", me.id));
}
export async function setMyName(name) { return setProfile({ name }); }
export async function setShare(viewerId, on) {
  if (DEMO) return;
  if (on) { data.sharesOut.add(viewerId); listener(); await run(sb.from("shares").upsert({ owner: me.id, viewer: viewerId })); }
  else { data.sharesOut.delete(viewerId); listener(); await run(sb.from("shares").delete().eq("owner", me.id).eq("viewer", viewerId)); }
}
export async function feedToken() {
  if (DEMO) return null;
  let { data: row, error } = await sb.from("feed_tokens").select("token").eq("user_id", me.id).maybeSingle();
  if (error) throw error;
  if (!row) {
    const r = await sb.from("feed_tokens").insert({ user_id: me.id }).select("token").single();
    if (r.error) throw r.error;
    row = r.data;
  }
  return row.token;
}
