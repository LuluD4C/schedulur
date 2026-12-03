-- Schedulur: your colours and background pattern, kept on your account so they follow you to every device.
-- Paste into Supabase → SQL Editor and press Run. Safe to run more than once.
alter table public.settings add column if not exists look jsonb;
