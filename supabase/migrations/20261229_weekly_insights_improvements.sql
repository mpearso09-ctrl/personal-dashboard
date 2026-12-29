-- Weekly insights improvements, 2026-12-29.
-- Run once in the Supabase SQL editor after 20261229_weekly_insights.sql.
-- If 20261229_insights_prompt_count.sql is already applied, this keeps prompt_count.
-- If it is not applied yet, this adds prompt_count as well so ingest stays intact.
-- Safe to re-run. Non-destructive: no tables or rows are dropped.
-- Apply this before deploying the app change that reads the new columns.
--
-- Adds:
--   insights_activities.tool_name
--   insights_intake_keys.tool_name
--   source value other_ai
--   insights_activities.prompt_count if it is still missing
-- Raises estimated_manual_minutes from 1440 to 60000.
-- Keeps mike_minutes capped at 1440.
-- Replaces public.insights_ingest(text, jsonb) in place. The signature
-- and existing Claude/OpenAI payloads stay the same.

-- ---------------------------------------------------------------------------
-- columns
-- ---------------------------------------------------------------------------

alter table public.insights_activities
  add column if not exists tool_name text;

alter table public.insights_intake_keys
  add column if not exists tool_name text;

alter table public.insights_activities
  add column if not exists prompt_count integer;

do $prompt_check$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'insights_activities_prompt_count_check'
  ) then
    alter table public.insights_activities
      add constraint insights_activities_prompt_count_check
      check (prompt_count is null or (prompt_count >= 0 and prompt_count <= 5000));
  end if;
end
$prompt_check$;

comment on column public.insights_activities.tool_name is
  'Short name of an extra AI tool when source = other_ai. Null for the built-in sources.';

comment on column public.insights_intake_keys.tool_name is
  'Short name of the extra AI tool this key may submit as. Required when source = other_ai.';

comment on column public.insights_activities.estimated_manual_minutes is
  'Estimated minutes the same task would take by hand. Null means use the task-type default. Cap is 60000.';

-- ---------------------------------------------------------------------------
-- checks: extra AI source, tool names, higher by-hand cap
-- ---------------------------------------------------------------------------

alter table public.insights_activities
  drop constraint if exists insights_activities_source_check;
alter table public.insights_activities
  add constraint insights_activities_source_check
  check (source in ('grok', 'claude', 'openai', 'calendar', 'nextcloud', 'manual', 'other_ai'));

alter table public.insights_activities
  drop constraint if exists insights_activities_tool_name_check;
alter table public.insights_activities
  add constraint insights_activities_tool_name_check
  check (
    (
      source = 'other_ai'
      and tool_name is not null
      and char_length(btrim(tool_name)) between 1 and 40
    )
    or (
      source <> 'other_ai'
      and tool_name is null
    )
  );

alter table public.insights_activities
  drop constraint if exists insights_activities_estimated_manual_minutes_check;
alter table public.insights_activities
  add constraint insights_activities_estimated_manual_minutes_check
  check (
    estimated_manual_minutes is null
    or (estimated_manual_minutes >= 0 and estimated_manual_minutes <= 60000)
  );

alter table public.insights_rules
  drop constraint if exists insights_rules_source_check;
alter table public.insights_rules
  add constraint insights_rules_source_check
  check (
    source is null
    or source in ('grok', 'claude', 'openai', 'calendar', 'nextcloud', 'manual', 'other_ai')
  );

alter table public.insights_intake_keys
  drop constraint if exists insights_intake_keys_source_check;
alter table public.insights_intake_keys
  add constraint insights_intake_keys_source_check
  check (source in ('claude', 'openai', 'other_ai'));

alter table public.insights_intake_keys
  drop constraint if exists insights_intake_keys_tool_name_check;
alter table public.insights_intake_keys
  add constraint insights_intake_keys_tool_name_check
  check (
    (
      source = 'other_ai'
      and tool_name is not null
      and char_length(btrim(tool_name)) between 1 and 40
    )
    or (
      source <> 'other_ai'
      and tool_name is null
    )
  );

comment on table public.insights_intake_keys is
  'SHA-256 hashes of write-only intake keys for Claude, ChatGPT, and extra AI tools. Bound to Mike and one source. Revoke with revoked_at.';

-- Browser may list the extra tool name. Hash stays hidden.
grant select (tool_name) on table public.insights_intake_keys to authenticated;
grant insert (tool_name) on table public.insights_intake_keys to authenticated;

-- ---------------------------------------------------------------------------
-- insights_ingest: same signature and existing payloads.
-- other_ai needs a short tool_name on the payload or on each activity.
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
  v_prompts integer;
  v_started_at timestamptz;
  v_ended_at timestamptz;
  v_activity_date date;
  v_existing_id uuid;
  v_payload_bytes integer;
  v_payload_tool text;
  v_tool_name text;
  v_status_key text;
begin
  if p_source is null or p_source not in ('claude', 'openai', 'grok', 'calendar', 'nextcloud', 'manual', 'other_ai') then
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

  v_payload_tool := nullif(btrim(regexp_replace(coalesce(p_payload->>'tool_name', ''), '\s+', ' ', 'g')), '');
  if v_payload_tool is not null and char_length(v_payload_tool) > 40 then
    return jsonb_build_object('ok', false, 'error', 'tool_name must be a short name.');
  end if;
  if p_source = 'other_ai' and v_payload_tool is null then
    -- Each activity may still carry its own tool_name. Checked in the loop.
    null;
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

    v_tool_name := nullif(btrim(regexp_replace(coalesce(v_item->>'tool_name', ''), '\s+', ' ', 'g')), '');
    if v_tool_name is null then
      v_tool_name := v_payload_tool;
    end if;
    if v_tool_name is not null and char_length(v_tool_name) > 40 then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if p_source = 'other_ai' then
      if v_tool_name is null then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    else
      v_tool_name := null;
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
        v_estimated := greatest(0, least(60000, (v_item->>'estimated_manual_minutes')::integer));
      exception when others then
        v_estimated := null;
      end;
    else
      v_estimated := null;
    end if;
    begin
      v_prompts := greatest(0, least(5000, (v_item->>'prompt_count')::integer));
    exception when others then
      v_prompts := null;
    end;
    if v_item->>'prompt_count' is null then v_prompts := null; end if;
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
        user_id, source, tool_name, external_id, activity_date, started_at, ended_at,
        summary, domain, category, suggested_category, kind, completed,
        mike_minutes, estimated_manual_minutes, task_type, prompt_count, review_status
      ) values (
        owner, p_source, v_tool_name, v_ext, v_activity_date, v_started_at, v_ended_at,
        v_summary, v_domain, v_category, v_suggested, v_kind, v_completed,
        v_mike_minutes, v_estimated, v_task_type, v_prompts,
        case when p_source in ('claude', 'openai', 'other_ai') then 'pending' else 'reviewed' end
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
          prompt_count = coalesce(v_prompts, a.prompt_count),
          tool_name = v_tool_name,
          review_status = case
            when p_source in ('claude', 'openai', 'other_ai') then 'pending'
            else a.review_status
          end,
          removed_at = null,
          removed_reason = null,
          updated_at = now()
      where a.id = v_existing_id;
      v_updated := v_updated + 1;
    end if;
  end loop;

  if v_report_date is not null and p_source in ('claude', 'openai', 'grok', 'calendar', 'nextcloud', 'other_ai') then
    v_status_key := case
      when p_source = 'calendar' then 'google_calendar'
      when p_source = 'other_ai' and v_payload_tool is not null then 'other_ai:' || v_payload_tool
      else p_source
    end;
    insert into public.insights_day_status (user_id, status_date, sources, processed_at)
    values (
      owner,
      v_report_date,
      jsonb_build_object(v_status_key, 'arrived'),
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
  'Write-only intake for Weekly insights. Same payload as POST /api/insights/ingest. Accepts other_ai plus a short tool_name. Returns a receipt, never activity rows.';

revoke all on function public.insights_ingest(text, jsonb) from public;
revoke all on function public.insights_ingest(text, jsonb) from anon, authenticated;
grant execute on function public.insights_ingest(text, jsonb) to service_role;

notify pgrst, 'reload schema';
