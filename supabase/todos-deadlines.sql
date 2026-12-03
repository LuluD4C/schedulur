-- Schedulu: to-do list, and type/status for deadlines (essay, application…).
-- Paste into Supabase → SQL Editor → New query and press Run. Safe to run more than once.

create table if not exists public.todos (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  text text not null,
  done boolean not null default false,
  date date,                                -- set it and the to-do also shows on the calendar
  time text not null default '',
  created_at timestamptz not null default now()
);
alter table public.todos enable row level security;
drop policy if exists "own todos" on public.todos;
create policy "own todos" on public.todos for all
  using (owner = auth.uid() and public.is_member()) with check (owner = auth.uid() and public.is_member());
do $$ begin
  alter publication supabase_realtime add table public.todos;
exception when duplicate_object then null; end $$;

-- Deadlines: what kind (essay / application / other) and how far along (not started / in progress; submitted = done)
alter table public.events add column if not exists kind text not null default '';
alter table public.events add column if not exists status text not null default '';

-- "Buy M&Ms for Aidan" was a deadline; it's really a to-do
insert into public.todos (id, owner, text, done, date, time)
  select 'todo-mms-aidan', owner, 'Buy M&Ms for Aidan', done, date, '' from public.events where id = 'todo-mms-aidan-2026-10-10'
  on conflict (id) do nothing;
delete from public.events where id = 'todo-mms-aidan-2026-10-10';
