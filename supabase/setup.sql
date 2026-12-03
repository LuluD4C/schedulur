-- Schedulu: complete setup in one go.
-- 1. First create your login: Supabase → Authentication → Users → Add user (tick "Auto Confirm User").
-- 2. Nothing to edit if that's the only login. (Otherwise change the email marked "← your sign-in email" below.)
-- 3. Paste this whole file into Supabase → SQL Editor → New query, and press Run.
-- It creates the tables and privacy rules, adds you as a member, and loads your Michaelmas 2026 supervisions.
-- Safe to run more than once.


create table if not exists public.members (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

-- Secret link for subscribing to your diary from a phone calendar. Each person can only read their own.
create table if not exists public.feed_tokens (
  user_id uuid primary key references auth.users on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);

create table if not exists public.papers (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  short text not null default '',
  folder text not null default '',
  color int not null default 0,
  mine boolean not null default false,          -- "just mine": hidden from the other person, with its entries
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  scope text not null default 'shared' check (scope in ('shared', 'mine')),
  title text not null,
  type text not null default 'other',
  date date not null,
  time text not null default '',
  end_time text not null default '',
  location text not null default '',
  paper text references public.papers(id) on delete set null,
  remind int not null default 60,
  links jsonb not null default '[]',
  notes text not null default '',
  done boolean not null default false,
  series_id text,                                -- entries created together as a weekly/fortnightly repeat
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id text primary key,
  folder text not null default '',
  cycle_flip boolean not null default false      -- false: odd term weeks are "Week 1"; true: even term weeks are
);

-- Safe to re-run on a database made from an earlier version of this file.
alter table public.events add column if not exists series_id text;
alter table public.settings add column if not exists cycle_flip boolean not null default false;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

alter table public.members enable row level security;
alter table public.feed_tokens enable row level security;
alter table public.papers enable row level security;
alter table public.events enable row level security;
alter table public.settings enable row level security;

drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select using (public.is_member());
drop policy if exists "members rename self" on public.members;
create policy "members rename self" on public.members for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own feed token" on public.feed_tokens;
create policy "own feed token" on public.feed_tokens for select using (user_id = auth.uid());
drop policy if exists "make own feed token" on public.feed_tokens;
create policy "make own feed token" on public.feed_tokens for insert with check (user_id = auth.uid() and public.is_member());

drop policy if exists "papers read" on public.papers;
create policy "papers read" on public.papers for select using (public.is_member() and (not mine or owner = auth.uid()));
drop policy if exists "papers add" on public.papers;
create policy "papers add" on public.papers for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "papers change" on public.papers;
create policy "papers change" on public.papers for update using (public.is_member() and (not mine or owner = auth.uid())) with check (not mine or owner = auth.uid());
drop policy if exists "papers remove" on public.papers;
create policy "papers remove" on public.papers for delete using (public.is_member() and (not mine or owner = auth.uid()));

drop policy if exists "events read" on public.events;
create policy "events read" on public.events for select using (public.is_member() and (scope = 'shared' or owner = auth.uid()));
drop policy if exists "events add" on public.events;
create policy "events add" on public.events for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "events change" on public.events;
create policy "events change" on public.events for update using (public.is_member() and (scope = 'shared' or owner = auth.uid())) with check (scope = 'shared' or owner = auth.uid());
drop policy if exists "events remove" on public.events;
create policy "events remove" on public.events for delete using (public.is_member() and (scope = 'shared' or owner = auth.uid()));

drop policy if exists "settings read" on public.settings;
create policy "settings read" on public.settings for select using (public.is_member());
drop policy if exists "settings write" on public.settings;
create policy "settings write" on public.settings for all using (public.is_member()) with check (public.is_member());

-- Custom categories (your own tickboxes).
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

-- Highlighted days (private to each person).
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

-- Main headers (groups) for categories.
create table if not exists public.groups (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.groups enable row level security;
drop policy if exists "groups read" on public.groups;
create policy "groups read" on public.groups for select using (public.is_member());
drop policy if exists "groups write" on public.groups;
create policy "groups write" on public.groups for all using (public.is_member()) with check (public.is_member());
do $$ begin
  alter publication supabase_realtime add table public.groups;
exception when duplicate_object then null; end $$;
alter table public.categories add column if not exists parents text[];

-- Live updates between your two browsers.
do $$ begin
  alter publication supabase_realtime add table public.events, public.papers, public.settings;
exception when duplicate_object then null; end $$;

-- ───────── you + your supervisions ─────────
do $$
declare me uuid;
begin
  select id into me from auth.users where email = 'you@example.com';   -- ← your sign-in email
  -- No match: use the first (usually only) login.
  if me is null then select id into me from auth.users order by created_at limit 1; end if;
  if me is null then raise exception 'No login found. Create one first: Authentication → Users → Add user.'; end if;

  -- Let yourself into the diary (the app asks for your name the first time you sign in).
  insert into public.members (user_id, display_name) values (me, '') on conflict (user_id) do nothing;

  insert into public.papers (id, owner, name, short, color) values
    ('p-eu', me, 'EU Law', 'EU', 0),
    ('p-equity', me, 'Equity', '', 3),
    ('p-company', me, 'Company Law', 'Company', 1),
    ('p-ccjc', me, 'CCJC', '', 5)
  on conflict (id) do nothing;

  insert into public.events (id, owner, scope, title, type, date, time, end_time, location, paper, remind, series_id) values
    ('sup-eu-2026-10-13', me, 'shared', 'EU Law supervision', 'supervision', '2026-10-13', '16:40', '17:40', 'Hughes Hall (room TBC)', 'p-eu', 60, 's-eu-mich26'),
    ('sup-eu-2026-10-27', me, 'shared', 'EU Law supervision', 'supervision', '2026-10-27', '16:40', '17:40', 'Hughes Hall (room TBC)', 'p-eu', 60, 's-eu-mich26'),
    ('sup-eu-2026-11-10', me, 'shared', 'EU Law supervision', 'supervision', '2026-11-10', '16:40', '17:40', 'Hughes Hall (room TBC)', 'p-eu', 60, 's-eu-mich26'),
    ('sup-eu-2026-11-24', me, 'shared', 'EU Law supervision', 'supervision', '2026-11-24', '16:40', '17:40', 'Hughes Hall (room TBC)', 'p-eu', 60, 's-eu-mich26'),
    ('sup-equity-2026-10-15', me, 'shared', 'Equity supervision', 'supervision', '2026-10-15', '15:00', '16:00', 'Master''s Lodge', 'p-equity', 60, 's-equity-mich26'),
    ('sup-equity-2026-10-29', me, 'shared', 'Equity supervision', 'supervision', '2026-10-29', '15:00', '16:00', 'Master''s Lodge', 'p-equity', 60, 's-equity-mich26'),
    ('sup-equity-2026-11-12', me, 'shared', 'Equity supervision', 'supervision', '2026-11-12', '15:00', '16:00', 'Master''s Lodge', 'p-equity', 60, 's-equity-mich26'),
    ('sup-equity-2026-11-26', me, 'shared', 'Equity supervision', 'supervision', '2026-11-26', '15:00', '16:00', 'Master''s Lodge', 'p-equity', 60, 's-equity-mich26'),
    ('sup-company-2026-10-16', me, 'shared', 'Company Law supervision', 'supervision', '2026-10-16', '16:00', '17:00', 'T6', 'p-company', 60, 's-company-mich26'),
    ('sup-company-2026-10-30', me, 'shared', 'Company Law supervision', 'supervision', '2026-10-30', '16:00', '17:00', 'T6', 'p-company', 60, 's-company-mich26'),
    ('sup-company-2026-11-13', me, 'shared', 'Company Law supervision', 'supervision', '2026-11-13', '16:00', '17:00', 'T6', 'p-company', 60, 's-company-mich26'),
    ('sup-company-2026-11-27', me, 'shared', 'Company Law supervision', 'supervision', '2026-11-27', '16:00', '17:00', 'T6', 'p-company', 60, 's-company-mich26'),
    ('sup-ccjc-2026-10-15', me, 'shared', 'CCJC supervision', 'supervision', '2026-10-15', '11:00', '12:00', 'Pembroke, room 9a', 'p-ccjc', 60, 's-ccjc-mich26'),
    ('sup-ccjc-2026-10-29', me, 'shared', 'CCJC supervision', 'supervision', '2026-10-29', '11:00', '12:00', 'Pembroke, room 9a', 'p-ccjc', 60, 's-ccjc-mich26'),
    ('sup-ccjc-2026-11-12', me, 'shared', 'CCJC supervision', 'supervision', '2026-11-12', '11:00', '12:00', 'Pembroke, room 9a', 'p-ccjc', 60, 's-ccjc-mich26'),
    ('sup-ccjc-2026-11-26', me, 'shared', 'CCJC supervision', 'supervision', '2026-11-26', '11:00', '12:00', 'Pembroke, room 9a', 'p-ccjc', 60, 's-ccjc-mich26')
  on conflict (id) do nothing;
end $$;
