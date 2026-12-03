-- Schedulur: short notes to each other, shown by the greeting with the sender's photo.
-- Paste into Supabase → SQL Editor and press Run. Safe to run more than once.

create table if not exists public.messages (
  id text primary key,
  sender uuid not null default auth.uid() references auth.users on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  text text not null check (char_length(text) between 1 and 140),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
alter table public.messages enable row level security;

drop policy if exists "read my messages" on public.messages;
create policy "read my messages" on public.messages for select
  using (public.is_member() and (sender = auth.uid() or recipient = auth.uid()));
drop policy if exists "send messages" on public.messages;
create policy "send messages" on public.messages for insert
  with check (sender = auth.uid() and recipient <> auth.uid() and public.is_member()
    and exists (select 1 from public.members m where m.user_id = recipient));
drop policy if exists "mark seen" on public.messages;
create policy "mark seen" on public.messages for update using (recipient = auth.uid()) with check (recipient = auth.uid());
drop policy if exists "delete my messages" on public.messages;
create policy "delete my messages" on public.messages for delete using (sender = auth.uid() or recipient = auth.uid());

-- The person a note is for can only tick it as seen, not change what it says.
revoke update on public.messages from authenticated, anon;
grant update (seen_at) on public.messages to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
