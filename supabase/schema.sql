-- Schedulu database. Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Only people listed in `members` can see anything, so a stranger who somehow signs up sees an empty diary.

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

-- ───────────────────────────────────────────────────────────────────────────────
-- After you've created your login (Authentication → Users → Add user), run this
-- with your own email and name to let yourself into the diary:
--
--   insert into public.members (user_id, display_name)
--   select id, 'Your name' from auth.users where email = 'you@example.com';
--
-- Do the same for your friend when you're ready to invite her.
