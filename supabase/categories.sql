-- Schedulu: custom categories (your own tickboxes, e.g. Netball or Choir).
-- Paste into Supabase → SQL Editor → New query and press Run. Safe to run more than once.

create table if not exists public.categories (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  color int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.categories add column if not exists emoji text not null default '';
alter table public.categories enable row level security;
drop policy if exists "categories read" on public.categories;
create policy "categories read" on public.categories for select using (public.is_member());
drop policy if exists "categories write" on public.categories;
create policy "categories write" on public.categories for all using (public.is_member()) with check (public.is_member());
do $$ begin
  alter publication supabase_realtime add table public.categories;
exception when duplicate_object then null; end $$;
