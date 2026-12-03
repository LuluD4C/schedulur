-- Schedulur: saved study plans (a named snapshot of the planner, to compare against later).
-- Paste into Supabase → SQL Editor and press Run. Safe to run more than once.
create table if not exists public.saved_plans (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  start_date date not null,
  weeks int not null default 1,
  blocks jsonb not null default '[]',
  created_at timestamptz not null default now()
);
alter table public.saved_plans enable row level security;
drop policy if exists "own saved plans" on public.saved_plans;
create policy "own saved plans" on public.saved_plans for all
  using (owner = auth.uid() and public.is_member()) with check (owner = auth.uid() and public.is_member());
