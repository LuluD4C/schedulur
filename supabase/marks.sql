-- Schedulu: highlighted days (a coloured star and note on a date). Private to each person.
-- Paste into Supabase → SQL Editor → New query and press Run. Safe to run more than once.

create table if not exists public.marks (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  color int not null default 0,
  note text not null default '',
  primary key (owner, date)
);
alter table public.marks enable row level security;
drop policy if exists "own marks" on public.marks;
create policy "own marks" on public.marks for all
  using (owner = auth.uid() and public.is_member()) with check (owner = auth.uid() and public.is_member());
do $$ begin
  alter publication supabase_realtime add table public.marks;
exception when duplicate_object then null; end $$;
