-- Bot time saved, matching production public.bot_time_saved.
-- The table already exists in production. This file keeps the repo in sync.
-- Requires public.is_insights_owner() from 20261229_weekly_insights.sql.
-- Safe to re-run: create table if not exists, and policies are replaced in place.
-- Do not apply this to change the live table.

create table if not exists public.bot_time_saved (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default 'ef7d8079-ded2-486a-b0c8-d0812f890c07'::uuid references auth.users(id),
  activity_date date not null,
  bot text not null,
  task_type text not null,
  count integer not null,
  minutes_each numeric(6,1) not null,
  minutes_source text not null default 'default',
  minutes_saved numeric(10,1) generated always as ((count)::numeric * minutes_each) stored,
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint bot_time_saved_count_check
    check (count >= 0),
  constraint bot_time_saved_minutes_each_check
    check (minutes_each >= (0)::numeric),
  constraint bot_time_saved_minutes_source_check
    check (minutes_source = any (array['default'::text, 'mike'::text])),
  constraint bot_time_saved_user_id_activity_date_bot_task_type_key
    unique (user_id, activity_date, bot, task_type)
);

create index if not exists bot_time_saved_user_date
  on public.bot_time_saved (user_id, activity_date);

alter table public.bot_time_saved enable row level security;

grant select, insert, update, delete, truncate, references, trigger
  on table public.bot_time_saved to authenticated;
grant select, insert, update, delete, truncate, references, trigger
  on table public.bot_time_saved to service_role;

drop policy if exists "bot_time_saved_select" on public.bot_time_saved;
create policy "bot_time_saved_select" on public.bot_time_saved
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
