# Pearson command centre

The owner can open /command or use the inline briefing on Dashboard, Brain, Fitness, Finance, Tasks or Insights. The existing pages remain available. This branch started from production 051006e and does not contain the separate Cursor fitness redesign.

## Deployment

- The additive command_reviews migration is already applied on the personal database. Do not reapply it. The SQL is specific to this owner and household. Approval creates one shared household task. A pending row is locked until the task insert and decision commit together. No external action or transfer is supported.
- The preview uses the configured Supabase database. Approving a proposal commits a real task. Use the private sample site for demos.
- In Vercel, set OPENAI_API_KEY as a server-only sensitive environment variable scoped to the trusted preview branch, then redeploy. Do not share this key with intake agents. Select OpenAI in the command centre to use Cedar with gpt-4o-mini-tts and GPT-4.1 mini for summary questions. Device speech, navigation, charts and approval work without this key. Speech recognition depends on browser support and can use the browser provider. A voice question submits immediately. Cloud mode transmits narration text, or a question with selected summaries and recent conversational context. The assistant cannot execute SQL or call actions.
- GET /api/command with an existing owner session returns dated source evidence only. Do not pass session cookies to bots. Unattended checks require separate limited credentials. Daily activity can be missing on quiet days. A manual ChatGPT export counts as evidence, never as evidence of a continuously connected account.
- ChatGPT export import is on Insights, Day. Dates use America/Halifax. Raw messages stay local. Direct reports supersede count-only imports.
- The coach log_workout interface remains the ingestion path. Keep the incoming Beyond the Whiteboard reference on the upstream record and reconcile with synced workouts before re-sending. The status indicator recognizes a source of btwb or source_id beginning with btwb. Workout coverage reads non-removed sessions regardless of source. Verify tagging on merged Fitbit records before considering BTWB monitoring complete.
- Training uses one primary point or half a supporting point per session per region. Biceps and triceps share the arm region. Weighted sets are separate. Missing detail prevents a red zero. The two-per-week threshold is a visual default, not a medical prescription.
- Groceries uses personal active CAD non-transfer transactions and the last three closed Halifax months. No budget rows are added. A forecast needs all active items in a month or a manually verified base. It compounds the chosen nominal rate monthly and deposits at month end. Estimates exclude tax and inflation. AI ROI excludes autonomous bot minutes.
- Roll back by reverting the branch deployment. Retain review history and any approved tasks.

## Database review, January 2, 2027

All existing regular public tables had RLS enabled. This does not certify all individual policies. No existing table was archived. Empty tables need both writer and reader dependency checks before retirement.

| Empty table | Inbound foreign keys | Custom triggers |
|---|---:|---:|
| action_items | 0 | 1 |
| app_secrets | 0 | 0 |
| budget_weekly | 0 | 0 |
| cashflow_daily | 0 | 0 |
| goals | 0 | 2 |
| google_calendar_tokens | 0 | 0 |
| investments | 0 | 0 |
| net_worth_monthly | 0 | 0 |
| saved_meals | 1 | 0 |
| training_exercises | 1 | 0 |
| training_sets | 0 | 0 |

## Verification

Run node --experimental-strip-types --test src/lib/command.test.mts src/lib/insights/aggregate.test.mts. Verify owner-only visibility, mobile speech support and approved task visibility from an authenticated preview. The migration was tested under the authenticated role inside a rolled-back transaction, including repeat approval and dismissal.
