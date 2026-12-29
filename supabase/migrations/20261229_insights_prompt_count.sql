-- Prompt count per activity, accepted by insights_ingest as "prompt_count".
-- Null means the source did not send a count. It is never guessed.
alter table public.insights_activities
  add column if not exists prompt_count integer
  constraint insights_activities_prompt_count_check check (prompt_count between 0 and 5000);

comment on column public.insights_activities.prompt_count is
  'Messages Mike sent on this task. Null when the source did not send a count.';

do $migrate$
declare
  d text := pg_get_functiondef('public.insights_ingest(text, jsonb)'::regprocedure);
  edits text[][] := array[
    ['  v_task_type text;',
     E'  v_task_type text;\n  v_prompts integer;'],
    ['    v_task_type := nullif(btrim(',
     E'    begin\n      v_prompts := greatest(0, least(5000, (v_item->>''prompt_count'')::integer));\n    exception when others then\n      v_prompts := null;\n    end;\n    if v_item->>''prompt_count'' is null then v_prompts := null; end if;\n    v_task_type := nullif(btrim('],
    ['estimated_manual_minutes, task_type, review_status',
     'estimated_manual_minutes, task_type, prompt_count, review_status'],
    ['v_mike_minutes, v_estimated, v_task_type,',
     'v_mike_minutes, v_estimated, v_task_type, v_prompts,'],
    ['          task_type = v_task_type,',
     E'          task_type = v_task_type,\n          prompt_count = coalesce(v_prompts, a.prompt_count),']
  ];
  i integer;
begin
  if position('v_prompts' in d) > 0 then return; end if;
  for i in 1 .. array_length(edits, 1) loop
    if position(edits[i][1] in d) = 0 then
      raise exception 'insights_ingest has changed; edit % not found', i;
    end if;
    d := replace(d, edits[i][1], edits[i][2]);
  end loop;
  execute d;
end
$migrate$;
