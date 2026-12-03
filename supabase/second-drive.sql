-- Schedulur: room for a second Google Drive folder, and a name for each.
-- Paste into Supabase → SQL Editor and press Run. Safe to run more than once.
alter table public.settings add column if not exists folder2 text not null default '';
alter table public.settings add column if not exists folder_name text not null default '';
alter table public.settings add column if not exists folder2_name text not null default '';
