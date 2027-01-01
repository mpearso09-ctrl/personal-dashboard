# Weekly insights

Private day and week view of where Mike's time went, how much involved AI, and estimated man-hours of work AI completed. Only Mike (`ef7d8079-ded2-486a-b0c8-d0812f890c07`) can open `/insights`.

Apply `supabase/migrations/20261229_weekly_insights.sql`, then `supabase/migrations/20261229_insights_prompt_count.sql` if it is not already applied, then `supabase/migrations/20261229_weekly_insights_improvements.sql`. `public.bot_time_saved` already exists in production; `supabase/migrations/20270101_bot_time_saved.sql` keeps the repo in sync and is safe to re-run.

The nightly job (about 3 AM America/Halifax) writes with admin SQL. Claude, ChatGPT, and extra AI tools can submit a daily report through HTTP or SQL. Submitted items count in totals immediately with `review_status = 'pending'`. The nightly job can recategorize them and mark them reviewed.

## Nightly SQL upserts

Owner id: `ef7d8079-ded2-486a-b0c8-d0812f890c07`

### Activities

```sql
insert into public.insights_activities (
  user_id, source, external_id, activity_date, started_at, ended_at,
  summary, domain, category, suggested_category, kind, completed,
  mike_minutes, estimated_manual_minutes, task_type, review_status
) values (
  'ef7d8079-ded2-486a-b0c8-d0812f890c07',
  'calendar',
  'gcal:abc123',
  '2026-12-28',
  '2026-12-28 09:00:00 America/Halifax',
  '2026-12-28 10:00:00 America/Halifax',
  'Team standup',
  'work',
  'management_people',
  null,
  'human',
  true,
  60,
  null,
  null,
  'reviewed'
)
on conflict (user_id, source, external_id) do update set
  activity_date = excluded.activity_date,
  started_at = excluded.started_at,
  ended_at = excluded.ended_at,
  summary = excluded.summary,
  domain = excluded.domain,
  category = excluded.category,
  suggested_category = excluded.suggested_category,
  kind = excluded.kind,
  completed = excluded.completed,
  mike_minutes = excluded.mike_minutes,
  estimated_manual_minutes = excluded.estimated_manual_minutes,
  task_type = excluded.task_type,
  review_status = excluded.review_status,
  removed_at = null,
  removed_reason = null,
  updated_at = now();
```

`source`: `grok` | `claude` | `openai` | `calendar` | `nextcloud` | `manual` | `other_ai`  
`tool_name`: required short name when `source` is `other_ai`; otherwise null.  
Display labels: Grok, Claude, ChatGPT (`openai`), Google Calendar, Work calendar (`nextcloud`), Manual. Extra tools show `tool_name`.
`kind`: `human` | `ai_assisted` | `automated`  
`category`: `management_people` | `business_operations` | `customers_sales_marketing` | `building_ai_software` | `money_legal` | `home_family_errands` | `health_fitness` | `leisure_curiosity` | `uncategorized`

Soft-remove with `removed_at`. Do not delete.

### Day status

```sql
insert into public.insights_day_status (
  user_id, status_date, sources, sleep_minutes, processed_at, notes
) values (
  'ef7d8079-ded2-486a-b0c8-d0812f890c07',
  '2026-12-28',
  '{"grok":"arrived","claude":"arrived","openai":"missing","google_calendar":"arrived","nextcloud":"arrived"}'::jsonb,
  430,
  now(),
  null
)
on conflict (user_id, status_date) do update set
  sources = excluded.sources,
  sleep_minutes = excluded.sleep_minutes,
  processed_at = excluded.processed_at,
  notes = excluded.notes,
  removed_at = null,
  updated_at = now();
```

### Questions

```sql
insert into public.insights_questions (
  user_id, activity_id, external_id, activity_date, question, options
) values (
  'ef7d8079-ded2-486a-b0c8-d0812f890c07',
  null,
  'q:2026-12-28:1',
  '2026-12-28',
  'Was the afternoon block customer work or internal operations?',
  '["customers_sales_marketing","business_operations"]'::jsonb
)
on conflict (user_id, external_id) where external_id is not null do update set
  question = excluded.question,
  options = excluded.options,
  removed_at = null,
  updated_at = now();
```

Record an answer from the nightly job:

```sql
update public.insights_questions
set answer = 'business_operations',
    answered_at = now(),
    answered_by = 'nightly_job',
    updated_at = now()
where user_id = 'ef7d8079-ded2-486a-b0c8-d0812f890c07'
  and external_id = 'q:2026-12-28:1';
```

### Rules

```sql
insert into public.insights_rules (
  user_id, match_text, source, category, domain, kind, task_type, created_from_question_id
) values (
  'ef7d8079-ded2-486a-b0c8-d0812f890c07',
  'standup',
  'calendar',
  'management_people',
  'work',
  'human',
  null,
  null
);
```

### Narratives

```sql
insert into public.insights_narratives (
  user_id, period_kind, period_start, period_end, body
) values (
  'ef7d8079-ded2-486a-b0c8-d0812f890c07',
  'week',
  '2026-12-21',
  '2026-12-27',
  'Most recorded time went to operations and building software...'
)
on conflict (user_id, period_kind, period_start) do update set
  period_end = excluded.period_end,
  body = excluded.body,
  removed_at = null,
  updated_at = now();
```

Week narratives must stay generic: no names, no individual activity details, no private specifics. Leave out Russell and special-moment material.

## HTTP intake

`POST /api/insights/ingest`

Headers:

```
Authorization: Bearer idk_...
Content-Type: application/json
```

```json
{
  "report_date": "2026-12-28",
  "activities": [
    {
      "external_id": "claude-2026-12-28-1",
      "date": "2026-12-28",
      "started_at": "2026-12-28T14:00:00-04:00",
      "ended_at": "2026-12-28T14:20:00-04:00",
      "summary": "Drafted a customer follow-up",
      "domain": "work",
      "suggested_category": "Customers, sales & marketing",
      "kind": "ai_assisted",
      "completed": true,
      "mike_minutes": 8,
      "prompt_count": 4,
      "estimated_manual_minutes": 15,
      "task_type": "draft_email"
    }
  ]
}
```

The response is a receipt only: `{ "ok": true, "accepted": 1, "updated": 0, "skipped": 0, "source": "claude", "report_date": "2026-12-28" }`. GET is rejected. Coach `pdk_` keys are rejected.

Create keys on `/insights`. Each key is bound to Mike and one source (`claude`, `openai`, or `other_ai`). An `other_ai` key also stores a short `tool_name`. Revoke sets `revoked_at`. The plaintext key is shown once.

Extra AI tools can keep using the same HTTP payload. Bind the key to `other_ai` and send `tool_name` if you want it in the body; the key's tool name is what gets stored.

## SQL intake (Claude)

```sql
select public.insights_ingest(
  'claude',
  '{
    "report_date": "2026-12-28",
    "activities": [
      {
        "external_id": "claude-2026-12-28-1",
        "summary": "Drafted a customer follow-up",
        "domain": "work",
        "suggested_category": "Customers, sales & marketing",
        "kind": "ai_assisted",
        "completed": true,
        "mike_minutes": 8,
        "task_type": "draft_email"
      }
    ]
  }'::jsonb
);
```

ChatGPT should use the HTTP intake. A separate MCP server is not warranted: scheduled ChatGPT tasks and custom actions can POST JSON with a bearer key, and Claude already has SQL.

An extra AI tool can use the same SQL function:

```sql
select public.insights_ingest(
  'other_ai',
  '{
    "report_date": "2026-12-28",
    "tool_name": "Gemini",
    "activities": [
      {
        "external_id": "gemini-2026-12-28-1",
        "summary": "Compared vendors",
        "kind": "ai_assisted",
        "mike_minutes": 8,
        "estimated_manual_minutes": 40
      }
    ]
  }'::jsonb
);
```

`insights_ingest(text, jsonb)` is unchanged for Claude and ChatGPT. Extra tools are optional: unused extra tools are not treated as missing sources.

`prompt_count` is the number of messages Mike sent on the task. Leave it out when it isn't known; don't guess it. Send one activity per distinct task.

## Metrics

All figures are estimates. Overlapping minutes of Mike's own time count once; AI-assisted time wins over calendar. Unrecorded time is waking time not covered. Leisure & curiosity saves nothing. Automated background work is shown separately.

Time saved on a completed AI-assisted task is `max(0, by-hand minutes − prompting minutes)`. By-hand minutes are `estimated_manual_minutes` when set, otherwise the matching task-type default. Tasks with neither value save nothing. Day and week totals add those same per-task figures. `estimated_manual_minutes` may be up to 60000. `mike_minutes` stays capped at 1440.

Bot time saved is a separate tally of work bots do on their own, such as sorting email and syncing accounts. It is shown on `/insights` only and is not added to AI time saved, weekly KPIs, or the shareable summary. Soft-removed rows (`removed_at` set) are left out.

If a stored weekly narrative is older than any activity in that week, the share view uses the generated summary instead.
