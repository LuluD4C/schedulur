// GET /api/feed?t=<secret> → an .ics calendar your phone can subscribe to, with reminders built in.
// Needs SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in Vercel's environment variables.
import { createClient } from "@supabase/supabase-js";
import { buildIcs } from "../src/ics.js";

export default async function handler(req, res) {
  const token = String(req.query.t || "");
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return res.status(501).send("The calendar feed isn't set up yet.");
  if (!/^[a-f0-9]{32,128}$/.test(token)) return res.status(404).send("Not found");

  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: owner } = await db.from("feed_tokens").select("user_id").eq("token", token).maybeSingle();
  if (!owner) return res.status(404).send("Not found");
  const { data: member } = await db.from("members").select("display_name").eq("user_id", owner.user_id).maybeSingle();
  if (!member) return res.status(404).send("Not found");

  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const [{ data: rows, error }, { data: papers }, { data: todos }] = await Promise.all([
    db.from("events").select("*").gte("date", since).eq("owner", owner.user_id),
    db.from("papers").select("id, name, mine, owner").eq("owner", owner.user_id),
    db.from("todos").select("*").eq("owner", owner.user_id).not("date", "is", null).gte("date", since),
  ]);
  if (error) return res.status(500).send("Couldn't read the diary.");

  const events = rows.map((r) => ({ id: r.id, title: r.title, type: r.type, date: r.date, time: r.time, endTime: r.end_time,
    location: r.location, notes: r.notes, links: r.links, remind: r.remind, done: r.done, paper: r.paper }));
  for (const t of todos || []) events.push({ id: "todo-" + t.id, title: t.text, type: "todo", date: t.date, time: t.time || "", endTime: "",
    location: "", notes: t.notes || "", links: [], remind: t.time ? +t.remind || 0 : 0, done: t.done, paper: null });
  const visiblePapers = Object.fromEntries((papers || []).filter((p) => !p.mine || p.owner === owner.user_id).map((p) => [p.id, p]));

  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", 'inline; filename="schedulu.ics"');
  res.setHeader("Cache-Control", "private, max-age=300");
  res.status(200).send(buildIcs(events, { name: "Schedulur", papers: visiblePapers }));
}
