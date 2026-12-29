-- Weekly insights, 2026-12-29.
-- Run once in the Supabase SQL editor. Safe to re-run.
-- Apply this before deploying the app change that reads these tables.
--
-- Private time-and-AI log for Mike only
-- (auth uid ef7d8079-ded2-486a-b0c8-d0812f890c07).
-- Other household members must not read or write these rows.
--
-- Policies check auth.uid() and that owner id. They do not query
-- household_members. Querying that table from a policy raises 42P17
-- (infinite recursion) once household_members itself has RLS.
--
-- The nightly job writes with admin SQL (it bypasses RLS).
-- Claude and OpenAI submit through public.insights_ingest, or through
-- POST /api/insights/ingest with a hashed, individually revocable key.
-- The dashboard reads and edits as the signed-in owner.
-- There are no DELETE policies. Soft-remove sets removed_at.
--
-- Submitted Claude/OpenAI items are stored with review_status = 'pending'
-- and still count in totals. The nightly job can mark them reviewed.

-- ---------------------------------------------------------------------------
-- owner check (no household_members)
-- ---------------------------------------------------------------------------

create or replace function public.is_insights_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() = 'ef7d8079-ded2-486a-b0c8-d0812f890c07'::uuid;
$$;

revoke all on function public.is_insights_owner() from public;
revoke all on function public.is_insights_owner() from anon;
grant execute on function public.is_insights_owner() to authenticated;
grant execute on function public.is_insights_owner() to service_role;

-- ---------------------------------------------------------------------------
-- insights_activities
-- ---------------------------------------------------------------------------

create table if not exists public.insights_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null,
  external_id text not null,
  activity_date date not null,
  started_at timestamptz,
  ended_at timestamptz,
  summary text not null,
  domain text not null default 'work',
  category text not null default 'uncategorized',
  suggested_category text,
  kind text not null,
  completed boolean not null default true,
  mike_minutes integer not null default 0,
  estimated_manual_minutes integer,
  task_type text,
  review_status text not null default 'reviewed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_reason text,
  constraint insights_activities_source_check
    check (source in ('grok', 'claude', 'openai', 'calendar', 'nextcloud', 'manual')),
  constraint insights_activities_domain_check
    check (domain in ('work', 'personal')),
  constraint insights_activities_category_check
    check (category in (
      'management_people',
      'business_operations',
      'customers_sales_marketing',
      'building_ai_software',
      'money_legal',
      'home_family_errands',
      'health_fitness',
      'leisure_curiosity',
      'uncategorized'
    )),
  constraint insights_activities_suggested_category_check
    check (
      suggested_category is null
      or suggested_category in (
        'management_people',
        'business_operations',
        'customers_sales_marketing',
        'building_ai_software',
        'money_legal',
        'home_family_errands',
        'health_fitness',
        'leisure_curiosity',
        'uncategorized'
      )
    ),
  constraint insights_activities_kind_check
    check (kind in ('human', 'ai_assisted', 'automated')),
  constraint insights_activities_review_status_check
    check (review_status in ('pending', 'reviewed')),
  constraint insights_activities_mike_minutes_check
    check (mike_minutes >= 0 and mike_minutes <= 1440),
  constraint insights_activities_estimated_manual_minutes_check
    check (
      estimated_manual_minutes is null
      or (estimated_manual_minutes >= 0 and estimated_manual_minutes <= 1440)
    ),
  constraint insights_activities_summary_len_check
    check (char_length(summary) between 1 and 280),
  constraint insights_activities_external_id_len_check
    check (char_length(external_id) between 1 and 200),
  constraint insights_activities_user_source_external_key
    unique (user_id, source, external_id)
);

comment on table public.insights_activities is
  'Categorized time and AI work for Weekly insights. Owner-only. Soft-remove with removed_at.';

comment on column public.insights_activities.kind is
  'human = Mike or calendar time; ai_assisted = AI task Mike initiated; automated = background AI work.';

comment on column public.insights_activities.review_status is
  'pending items still count in totals. The nightly job reviews suggested categories.';

comment on column public.insights_activities.mike_minutes is
  'Mike''s own minutes on this activity. Overlapping clock time is counted once in the dashboard.';

comment on column public.insights_activities.estimated_manual_minutes is
  'Estimated minutes the same task would take by hand. Null means use the task-type default.';

create index if not exists insights_activities_user_date_idx
  on public.insights_activities (user_id, activity_date)
  where removed_at is null;

create index if not exists insights_activities_user_review_idx
  on public.insights_activities (user_id, review_status)
  where removed_at is null;

-- ---------------------------------------------------------------------------
-- insights_task_estimates
-- ---------------------------------------------------------------------------

create table if not exists public.insights_task_estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_type text not null,
  label text not null,
  manual_minutes integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint insights_task_estimates_minutes_check
    check (manual_minutes >= 0 and manual_minutes <= 1440),
  constraint insights_task_estimates_task_type_len_check
    check (char_length(task_type) between 1 and 80),
  constraint insights_task_estimates_user_task_key
    unique (user_id, task_type)
);

comment on table public.insights_task_estimates is
  'Editable per-task-type manual-minute estimates. Seeded with defaults for Mike.';

-- ---------------------------------------------------------------------------
-- insights_questions
-- ---------------------------------------------------------------------------

create table if not exists public.insights_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id uuid references public.insights_activities(id) on delete set null,
  external_id text,
  activity_date date,
  question text not null,
  options jsonb,
  answer text,
  answered_at timestamptz,
  answered_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint insights_questions_answered_by_check
    check (answered_by is null or answered_by in ('mike', 'nightly_job')),
  constraint insights_questions_question_len_check
    check (char_length(question) between 1 and 500)
);

comment on table public.insights_questions is
  'Clarifying questions about unclear activities. Mike answers on the page; the nightly job can record answers via SQL.';

create unique index if not exists insights_questions_user_external_uidx
  on public.insights_questions (user_id, external_id)
  where external_id is not null;

create index if not exists insights_questions_user_open_idx
  on public.insights_questions (user_id, created_at)
  where removed_at is null and answered_at is null;

-- ---------------------------------------------------------------------------
-- insights_rules
-- ---------------------------------------------------------------------------

create table if not exists public.insights_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  match_text text not null,
  source text,
  category text,
  domain text,
  kind text,
  task_type text,
  created_from_question_id uuid references public.insights_questions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint insights_rules_match_text_len_check
    check (char_length(match_text) between 1 and 200),
  constraint insights_rules_source_check
    check (
      source is null
      or source in ('grok', 'claude', 'openai', 'calendar', 'nextcloud', 'manual')
    ),
  constraint insights_rules_category_check
    check (
      category is null
      or category in (
        'management_people',
        'business_operations',
        'customers_sales_marketing',
        'building_ai_software',
        'money_legal',
        'home_family_errands',
        'health_fitness',
        'leisure_curiosity',
        'uncategorized'
      )
    ),
  constraint insights_rules_domain_check
    check (domain is null or domain in ('work', 'personal')),
  constraint insights_rules_kind_check
    check (kind is null or kind in ('human', 'ai_assisted', 'automated'))
);

comment on table public.insights_rules is
  'Learned categorization rules created from answered questions. The nightly job applies them.';

-- ---------------------------------------------------------------------------
-- insights_day_status
-- ---------------------------------------------------------------------------

create table if not exists public.insights_day_status (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status_date date not null,
  sources jsonb not null default '{}'::jsonb,
  sleep_minutes integer,
  processed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint insights_day_status_sleep_check
    check (sleep_minutes is null or (sleep_minutes >= 0 and sleep_minutes <= 1440)),
  constraint insights_day_status_user_date_key
    unique (user_id, status_date)
);

comment on table public.insights_day_status is
  'Per-day run status: which sources arrived or are missing, plus sleep minutes.';

comment on column public.insights_day_status.sources is
  'JSON object of source -> arrived|missing. Expected keys: grok, claude, openai, google_calendar, nextcloud.';

-- ---------------------------------------------------------------------------
-- insights_narratives
-- ---------------------------------------------------------------------------

create table if not exists public.insights_narratives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_kind text not null,
  period_start date not null,
  period_end date not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint insights_narratives_period_kind_check
    check (period_kind in ('day', 'week')),
  constraint insights_narratives_body_len_check
    check (char_length(body) between 1 and 8000),
  constraint insights_narratives_user_period_key
    unique (user_id, period_kind, period_start)
);

comment on table public.insights_narratives is
  'Stored narrative summaries for a day or a Monday-Sunday week. Share view uses the week body when present.';

-- ---------------------------------------------------------------------------
-- insights_intake_keys
-- Hashes only. The plaintext key is shown once in the dashboard.
-- ---------------------------------------------------------------------------

create table if not exists public.insights_intake_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null,
  key_hash text not null,
  key_prefix text not null,
  label text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  constraint insights_intake_keys_source_check
    check (source in ('claude', 'openai')),
  constraint insights_intake_keys_hash_key
    unique (key_hash)
);

comment on table public.insights_intake_keys is
  'SHA-256 hashes of write-only intake keys for Claude and OpenAI. Bound to Mike and one source. Revoke with revoked_at.';

create index if not exists insights_intake_keys_user_idx
  on public.insights_intake_keys (user_id, source)
  where revoked_at is null;

-- ---------------------------------------------------------------------------
-- updated_at triggers (reuse public.set_updated_at from the budget overhaul)
-- ---------------------------------------------------------------------------

do $body$
begin
  if to_regprocedure('public.set_updated_at()') is null then
    raise exception 'public.set_updated_at() is missing. Apply the budget overhaul migration first.';
  end if;
end
$body$;

drop trigger if exists insights_activities_set_updated_at on public.insights_activities;
create trigger insights_activities_set_updated_at
  before update on public.insights_activities
  for each row
  execute function public.set_updated_at();

drop trigger if exists insights_task_estimates_set_updated_at on public.insights_task_estimates;
create trigger insights_task_estimates_set_updated_at
  before update on public.insights_task_estimates
  for each row
  execute function public.set_updated_at();

drop trigger if exists insights_questions_set_updated_at on public.insights_questions;
create trigger insights_questions_set_updated_at
  before update on public.insights_questions
  for each row
  execute function public.set_updated_at();

drop trigger if exists insights_rules_set_updated_at on public.insights_rules;
create trigger insights_rules_set_updated_at
  before update on public.insights_rules
  for each row
  execute function public.set_updated_at();

drop trigger if exists insights_day_status_set_updated_at on public.insights_day_status;
create trigger insights_day_status_set_updated_at
  before update on public.insights_day_status
  for each row
  execute function public.set_updated_at();

drop trigger if exists insights_narratives_set_updated_at on public.insights_narratives;
create trigger insights_narratives_set_updated_at
  before update on public.insights_narratives
  for each row
  execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: Mike only. No household helpers. No DELETE policies.
-- ---------------------------------------------------------------------------

alter table public.insights_activities enable row level security;
alter table public.insights_task_estimates enable row level security;
alter table public.insights_questions enable row level security;
alter table public.insights_rules enable row level security;
alter table public.insights_day_status enable row level security;
alter table public.insights_narratives enable row level security;
alter table public.insights_intake_keys enable row level security;

revoke all on table public.insights_activities from anon, authenticated;
revoke all on table public.insights_task_estimates from anon, authenticated;
revoke all on table public.insights_questions from anon, authenticated;
revoke all on table public.insights_rules from anon, authenticated;
revoke all on table public.insights_day_status from anon, authenticated;
revoke all on table public.insights_narratives from anon, authenticated;
revoke all on table public.insights_intake_keys from anon, authenticated;

grant select, insert, update on table public.insights_activities to authenticated;
grant select, insert, update on table public.insights_task_estimates to authenticated;
grant select, insert, update on table public.insights_questions to authenticated;
grant select, insert, update on table public.insights_rules to authenticated;
grant select, insert, update on table public.insights_day_status to authenticated;
grant select, insert, update on table public.insights_narratives to authenticated;

-- Browser may list keys and revoke them. It must not read key_hash.
grant select (
  id, user_id, source, key_prefix, label, created_at, last_used_at, revoked_at
) on table public.insights_intake_keys to authenticated;
grant insert (
  user_id, source, key_hash, key_prefix, label
) on table public.insights_intake_keys to authenticated;
grant update (revoked_at, last_used_at, label) on table public.insights_intake_keys to authenticated;

grant select, insert, update, delete on table public.insights_activities to service_role;
grant select, insert, update, delete on table public.insights_task_estimates to service_role;
grant select, insert, update, delete on table public.insights_questions to service_role;
grant select, insert, update, delete on table public.insights_rules to service_role;
grant select, insert, update, delete on table public.insights_day_status to service_role;
grant select, insert, update, delete on table public.insights_narratives to service_role;
grant select, insert, update, delete on table public.insights_intake_keys to service_role;

drop policy if exists "insights_activities_select" on public.insights_activities;
drop policy if exists "insights_activities_insert" on public.insights_activities;
drop policy if exists "insights_activities_update" on public.insights_activities;
create policy "insights_activities_select" on public.insights_activities
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_activities_insert" on public.insights_activities
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_activities_update" on public.insights_activities
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_task_estimates_select" on public.insights_task_estimates;
drop policy if exists "insights_task_estimates_insert" on public.insights_task_estimates;
drop policy if exists "insights_task_estimates_update" on public.insights_task_estimates;
create policy "insights_task_estimates_select" on public.insights_task_estimates
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_task_estimates_insert" on public.insights_task_estimates
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_task_estimates_update" on public.insights_task_estimates
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_questions_select" on public.insights_questions;
drop policy if exists "insights_questions_insert" on public.insights_questions;
drop policy if exists "insights_questions_update" on public.insights_questions;
create policy "insights_questions_select" on public.insights_questions
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_questions_insert" on public.insights_questions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_questions_update" on public.insights_questions
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_rules_select" on public.insights_rules;
drop policy if exists "insights_rules_insert" on public.insights_rules;
drop policy if exists "insights_rules_update" on public.insights_rules;
create policy "insights_rules_select" on public.insights_rules
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_rules_insert" on public.insights_rules
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_rules_update" on public.insights_rules
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_day_status_select" on public.insights_day_status;
drop policy if exists "insights_day_status_insert" on public.insights_day_status;
drop policy if exists "insights_day_status_update" on public.insights_day_status;
create policy "insights_day_status_select" on public.insights_day_status
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_day_status_insert" on public.insights_day_status
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_day_status_update" on public.insights_day_status
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_narratives_select" on public.insights_narratives;
drop policy if exists "insights_narratives_insert" on public.insights_narratives;
drop policy if exists "insights_narratives_update" on public.insights_narratives;
create policy "insights_narratives_select" on public.insights_narratives
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_narratives_insert" on public.insights_narratives
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_narratives_update" on public.insights_narratives
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

drop policy if exists "insights_intake_keys_select" on public.insights_intake_keys;
drop policy if exists "insights_intake_keys_insert" on public.insights_intake_keys;
drop policy if exists "insights_intake_keys_update" on public.insights_intake_keys;
create policy "insights_intake_keys_select" on public.insights_intake_keys
  for select to authenticated
  using (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_intake_keys_insert" on public.insights_intake_keys
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_insights_owner());
create policy "insights_intake_keys_update" on public.insights_intake_keys
  for update to authenticated
  using (user_id = auth.uid() and public.is_insights_owner())
  with check (user_id = auth.uid() and public.is_insights_owner());

-- ---------------------------------------------------------------------------
-- seed default task estimates for Mike
-- ---------------------------------------------------------------------------

insert into public.insights_task_estimates (user_id, task_type, label, manual_minutes)
values
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'find_email', 'Find an email', 10),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'draft_email', 'Draft an email', 15),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'reply_email', 'Reply to an email', 12),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'read_email', 'Read and triage email', 5),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'research_purchase', 'Research a purchase', 45),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'review_contract', 'Review a contract', 90),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'schedule_meeting', 'Schedule a meeting', 15),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'summarize_document', 'Summarize a document', 30),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'write_report', 'Write a report', 60),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'code_change', 'Make a software change', 45),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'debug_issue', 'Debug an issue', 40),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'research_topic', 'Research a topic', 40),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'prepare_meeting', 'Prepare for a meeting', 30),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'customer_followup', 'Customer follow-up', 20),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'file_expense', 'File an expense', 15),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'data_entry', 'Data entry', 20),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'calendar_review', 'Review the calendar', 10),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'plan_day', 'Plan the day', 15),
  ('ef7d8079-ded2-486a-b0c8-d0812f890c07', 'other', 'Other task', 20)
on conflict (user_id, task_type) do nothing;

-- ---------------------------------------------------------------------------
-- category helper used by ingest
-- ---------------------------------------------------------------------------

create or replace function public.insights_normalize_category(raw text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
begin
  if raw is null or btrim(raw) = '' then
    return 'uncategorized';
  end if;
  v := lower(btrim(raw));
  v := replace(v, '&', ' ');
  v := regexp_replace(v, '[^a-z0-9]+', '_', 'g');
  v := trim(both '_' from v);
  if v in (
    'management_people',
    'business_operations',
    'customers_sales_marketing',
    'building_ai_software',
    'money_legal',
    'home_family_errands',
    'health_fitness',
    'leisure_curiosity',
    'uncategorized'
  ) then
    return v;
  end if;
  if v in ('management', 'people', 'management_and_people') then
    return 'management_people';
  end if;
  if v in ('operations', 'business', 'business_ops') then
    return 'business_operations';
  end if;
  if v in ('customers', 'sales', 'marketing', 'customers_sales_and_marketing') then
    return 'customers_sales_marketing';
  end if;
  if v in ('building', 'software', 'ai', 'building_ai', 'building_ai_and_software') then
    return 'building_ai_software';
  end if;
  if v in ('money', 'legal', 'money_and_legal', 'finance') then
    return 'money_legal';
  end if;
  if v in ('home', 'family', 'errands', 'home_family', 'home_family_and_errands') then
    return 'home_family_errands';
  end if;
  if v in ('health', 'fitness', 'health_and_fitness') then
    return 'health_fitness';
  end if;
  if v in ('leisure', 'curiosity', 'leisure_and_curiosity') then
    return 'leisure_curiosity';
  end if;
  return 'uncategorized';
end;
$$;

revoke all on function public.insights_normalize_category(text) from public;
revoke all on function public.insights_normalize_category(text) from anon, authenticated;
grant execute on function public.insights_normalize_category(text) to service_role;

-- ---------------------------------------------------------------------------
-- insights_ingest: same payload as POST /api/insights/ingest.
-- Callable from SQL by admin / service role. Returns a receipt only.
-- ---------------------------------------------------------------------------

create or replace function public.insights_ingest(p_source text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid := 'ef7d8079-ded2-486a-b0c8-d0812f890c07';
  v_report_date date;
  v_activities jsonb;
  v_item jsonb;
  v_accepted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_ext text;
  v_summary text;
  v_domain text;
  v_category text;
  v_suggested text;
  v_kind text;
  v_completed boolean;
  v_mike_minutes integer;
  v_estimated integer;
  v_task_type text;
  v_started_at timestamptz;
  v_ended_at timestamptz;
  v_activity_date date;
  v_existing_id uuid;
  v_payload_bytes integer;
begin
  if p_source is null or p_source not in ('claude', 'openai', 'grok', 'calendar', 'nextcloud', 'manual') then
    return jsonb_build_object('ok', false, 'error', 'Unknown source.');
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Payload must be a JSON object.');
  end if;

  v_payload_bytes := octet_length(p_payload::text);
  if v_payload_bytes > 131072 then
    return jsonb_build_object('ok', false, 'error', 'Payload is too large.');
  end if;

  if p_payload ? 'report_date' then
    begin
      v_report_date := (p_payload->>'report_date')::date;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'report_date must be YYYY-MM-DD.');
    end;
  end if;

  v_activities := p_payload->'activities';
  if v_activities is null or jsonb_typeof(v_activities) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'activities must be an array.');
  end if;

  if jsonb_array_length(v_activities) > 200 then
    return jsonb_build_object('ok', false, 'error', 'At most 200 activities.');
  end if;

  for v_item in select value from jsonb_array_elements(v_activities)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_ext := nullif(btrim(coalesce(v_item->>'external_id', '')), '');
    v_summary := nullif(btrim(coalesce(v_item->>'summary', '')), '');
    if v_ext is null or v_summary is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if char_length(v_ext) > 200 or char_length(v_summary) > 280 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    begin
      v_activity_date := coalesce((v_item->>'date')::date, v_report_date);
    exception when others then
      v_skipped := v_skipped + 1;
      continue;
    end;
    if v_activity_date is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_domain := lower(coalesce(nullif(btrim(v_item->>'domain'), ''), 'work'));
    if v_domain not in ('work', 'personal') then
      v_domain := 'work';
    end if;

    v_suggested := public.insights_normalize_category(
      coalesce(v_item->>'suggested_category', v_item->>'category')
    );
    v_category := public.insights_normalize_category(v_item->>'category');
    if v_item->>'category' is null or btrim(v_item->>'category') = '' then
      v_category := v_suggested;
    end if;

    v_kind := lower(coalesce(nullif(btrim(v_item->>'kind'), ''), 'ai_assisted'));
    if v_kind in ('human', 'calendar', 'human_calendar') then
      v_kind := 'human';
    elsif v_kind in ('ai_assisted', 'ai', 'assisted') then
      v_kind := 'ai_assisted';
    elsif v_kind in ('automated', 'background', 'automated_background') then
      v_kind := 'automated';
    else
      v_kind := 'ai_assisted';
    end if;

    begin
      v_completed := coalesce((v_item->>'completed')::boolean, true);
    exception when others then
      v_completed := true;
    end;
    begin
      v_mike_minutes := greatest(0, least(1440, coalesce((v_item->>'mike_minutes')::integer, 0)));
    exception when others then
      v_mike_minutes := 0;
    end;
    if v_item ? 'estimated_manual_minutes' and v_item->>'estimated_manual_minutes' is not null then
      begin
        v_estimated := greatest(0, least(1440, (v_item->>'estimated_manual_minutes')::integer));
      exception when others then
        v_estimated := null;
      end;
    else
      v_estimated := null;
    end if;
    v_task_type := nullif(btrim(coalesce(v_item->>'task_type', '')), '');
    if v_task_type is not null and char_length(v_task_type) > 80 then
      v_task_type := left(v_task_type, 80);
    end if;

    begin
      v_started_at := nullif(v_item->>'started_at', '')::timestamptz;
    exception when others then
      v_started_at := null;
    end;
    begin
      v_ended_at := nullif(v_item->>'ended_at', '')::timestamptz;
    exception when others then
      v_ended_at := null;
    end;

    select a.id
      into v_existing_id
    from public.insights_activities a
    where a.user_id = owner
      and a.source = p_source
      and a.external_id = v_ext;

    if v_existing_id is null then
      insert into public.insights_activities (
        user_id, source, external_id, activity_date, started_at, ended_at,
        summary, domain, category, suggested_category, kind, completed,
        mike_minutes, estimated_manual_minutes, task_type, review_status
      ) values (
        owner, p_source, v_ext, v_activity_date, v_started_at, v_ended_at,
        v_summary, v_domain, v_category, v_suggested, v_kind, v_completed,
        v_mike_minutes, v_estimated, v_task_type,
        case when p_source in ('claude', 'openai') then 'pending' else 'reviewed' end
      );
      v_accepted := v_accepted + 1;
    else
      update public.insights_activities as a
      set activity_date = v_activity_date,
          started_at = v_started_at,
          ended_at = v_ended_at,
          summary = v_summary,
          domain = v_domain,
          category = v_category,
          suggested_category = v_suggested,
          kind = v_kind,
          completed = v_completed,
          mike_minutes = v_mike_minutes,
          estimated_manual_minutes = v_estimated,
          task_type = v_task_type,
          review_status = case
            when p_source in ('claude', 'openai') then 'pending'
            else a.review_status
          end,
          removed_at = null,
          removed_reason = null,
          updated_at = now()
      where a.id = v_existing_id;
      v_updated := v_updated + 1;
    end if;
  end loop;

  if v_report_date is not null and p_source in ('claude', 'openai', 'grok', 'calendar', 'nextcloud') then
    insert into public.insights_day_status (user_id, status_date, sources, processed_at)
    values (
      owner,
      v_report_date,
      jsonb_build_object(
        case
          when p_source = 'calendar' then 'google_calendar'
          else p_source
        end,
        'arrived'
      ),
      now()
    )
    on conflict (user_id, status_date) do update
      set sources = coalesce(public.insights_day_status.sources, '{}'::jsonb)
        || excluded.sources,
          processed_at = coalesce(public.insights_day_status.processed_at, excluded.processed_at),
          removed_at = null,
          updated_at = now();
  end if;

  return jsonb_build_object(
    'ok', true,
    'accepted', v_accepted,
    'updated', v_updated,
    'skipped', v_skipped,
    'source', p_source,
    'report_date', v_report_date
  );
end;
$$;

comment on function public.insights_ingest(text, jsonb) is
  'Write-only intake for Weekly insights. Same payload as POST /api/insights/ingest. Returns a receipt, never activity rows.';

revoke all on function public.insights_ingest(text, jsonb) from public;
revoke all on function public.insights_ingest(text, jsonb) from anon, authenticated;
grant execute on function public.insights_ingest(text, jsonb) to service_role;

notify pgrst, 'reload schema';
