-- Schedulur: notes and a reminder on each to-do. Paste into Supabase → SQL Editor and press Run. Safe to run more than once.
alter table public.todos add column if not exists notes text not null default '';
alter table public.todos add column if not exists remind int not null default 0;   -- minutes before; 0 = no reminder
