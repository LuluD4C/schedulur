-- Schedulu: separate calendars per person, read-only sharing, profile colours.
-- After this, everyone has their own calendar. You can let someone view yours (read-only) from Edit profile.
-- They only ever see entries set to "People I share with", never "Only me".
-- Paste into Supabase → SQL Editor → New query and press Run. Safe to run more than once.

-- Profile colour
alter table public.members add column if not exists color int;

-- Who can view whose calendar
create table if not exists public.shares (
  owner uuid not null references auth.users on delete cascade,
  viewer uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner, viewer)
);
alter table public.shares enable row level security;
drop policy if exists "see own shares" on public.shares;
create policy "see own shares" on public.shares for select using (owner = auth.uid() or viewer = auth.uid());
drop policy if exists "share mine" on public.shares;
create policy "share mine" on public.shares for insert
  with check (owner = auth.uid() and public.is_member() and exists (select 1 from public.members m where m.user_id = viewer));
drop policy if exists "unshare mine" on public.shares;
create policy "unshare mine" on public.shares for delete using (owner = auth.uid());

create or replace function public.can_view(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select o = auth.uid() or exists (select 1 from public.shares s where s.owner = o and s.viewer = auth.uid())
$$;

-- Entries: you edit only your own; people you share with can read your non-private ones
drop policy if exists "events read" on public.events;
create policy "events read" on public.events for select
  using (public.is_member() and (owner = auth.uid() or (scope = 'shared' and public.can_view(owner))));
drop policy if exists "events add" on public.events;
create policy "events add" on public.events for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "events change" on public.events;
create policy "events change" on public.events for update using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "events remove" on public.events;
create policy "events remove" on public.events for delete using (owner = auth.uid());

-- Papers: the same
drop policy if exists "papers read" on public.papers;
create policy "papers read" on public.papers for select
  using (public.is_member() and (owner = auth.uid() or (not mine and public.can_view(owner))));
drop policy if exists "papers add" on public.papers;
create policy "papers add" on public.papers for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "papers change" on public.papers;
create policy "papers change" on public.papers for update using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "papers remove" on public.papers;
create policy "papers remove" on public.papers for delete using (owner = auth.uid());

-- Categories and headers belong to each person (ids only need to be unique per person)
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'categories_pkey' and conrelid = 'public.categories'::regclass and array_length(conkey, 1) = 1) then
    alter table public.categories drop constraint categories_pkey;
    alter table public.categories add primary key (owner, id);
  end if;
  if exists (select 1 from pg_constraint where conname = 'groups_pkey' and conrelid = 'public.groups'::regclass and array_length(conkey, 1) = 1) then
    alter table public.groups drop constraint groups_pkey;
    alter table public.groups add primary key (owner, id);
  end if;
end $$;
drop policy if exists "categories read" on public.categories;
create policy "categories read" on public.categories for select using (public.is_member() and public.can_view(owner));
drop policy if exists "categories write" on public.categories;
create policy "categories write" on public.categories for all using (owner = auth.uid()) with check (owner = auth.uid() and public.is_member());
drop policy if exists "groups read" on public.groups;
create policy "groups read" on public.groups for select using (public.is_member() and public.can_view(owner));
drop policy if exists "groups write" on public.groups;
create policy "groups write" on public.groups for all using (owner = auth.uid()) with check (owner = auth.uid() and public.is_member());

-- Settings (Drive folder, which weeks are Week 1) become per person: the old shared row becomes the first user's
do $$
declare first uuid;
begin
  select id into first from auth.users order by created_at limit 1;
  if first is not null and exists (select 1 from public.settings where id = 'main') then
    insert into public.settings (id, folder, cycle_flip) select first::text, folder, cycle_flip from public.settings where id = 'main'
      on conflict (id) do nothing;
    delete from public.settings where id = 'main';
  end if;
end $$;
drop policy if exists "settings read" on public.settings;
create policy "settings read" on public.settings for select using (public.is_member() and
  (id = auth.uid()::text or case when id ~ '^[0-9a-f-]{36}$' then public.can_view(id::uuid) else false end));
drop policy if exists "settings write" on public.settings;
create policy "settings write" on public.settings for all using (id = auth.uid()::text) with check (id = auth.uid()::text and public.is_member());

-- Planner blocks no longer say "Supo work": name them after their place
update public.events set title = case location
    when 'Maitland Robinson Library' then 'Mait Rob'
    when 'Squire Law Library' then 'Squire'
    when 'Marshall Library' then 'Marshall'
    when 'Radzinowicz Library (Criminology)' then 'Crim Fac'
    when 'Sidgwick Site' then 'Sidgwick'
    when 'College library' then 'Other college library'
    when 'Coffee shop' then 'Coffee shop'
    when 'Home' then 'Home'
    else 'Study' end
  where type = 'plan' and title = 'Supo work';
update public.categories set parents = array[parents[1], name, coalesce(parents[3], '')]
  where id like 'block:%' and parents[2] = 'Supo work';

do $$ begin
  alter publication supabase_realtime add table public.shares;
exception when duplicate_object then null; end $$;
