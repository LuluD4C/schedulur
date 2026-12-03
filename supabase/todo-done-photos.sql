-- Schedulur: remember when a to-do was ticked (it stays on the list for 3 days, then moves to Done),
-- and let everyone have a profile photo. Paste into Supabase → SQL Editor and press Run. Safe to run more than once.
-- (Run todos-deadlines.sql first if you haven't.)

alter table public.todos add column if not exists done_at timestamptz;
update public.todos set done_at = now() where done and done_at is null;

-- Small square photo (about 10 KB), stored as an image data URL.
alter table public.members add column if not exists avatar text
  check (avatar is null or (length(avatar) < 200000 and avatar ~ '^data:image/(jpeg|png|webp);base64,'));
