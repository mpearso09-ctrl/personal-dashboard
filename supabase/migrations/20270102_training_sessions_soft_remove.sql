-- Soft-remove for training_sessions, plus a durable copy of coach notes.
-- Run this in the Supabase SQL Editor. Safe to re-run. Does not delete rows.
--
-- removed_at marks a session that stays in the table and is left out of every
-- Fitness page, list, coach list, summary, email, and insight read.
-- removed_reason is a short note (merged into a synced session, duplicate, ...).
-- coach_notes keeps the Fitness Coach text when a Google Health row is the
-- surviving session. The sync upsert never writes exercises, notes, or coach_notes.
--
-- RLS is already on. These columns do not change who can see or change a row:
--   SELECT / INSERT / UPDATE / DELETE: owner (auth.uid() = user_id)
-- Soft-remove is an update. The app never hard-deletes training_sessions.
-- SELECT still returns removed rows to the owner. App reads filter them out
-- so a later Google Health sync can still find the row by source_id.

alter table public.training_sessions
  add column if not exists removed_at timestamptz;

alter table public.training_sessions
  add column if not exists removed_reason text;

alter table public.training_sessions
  add column if not exists coach_notes text;

comment on column public.training_sessions.removed_at is
  'When set, the session is hidden from every read. The row is not deleted.';

comment on column public.training_sessions.removed_reason is
  'Why the session was soft-removed (merged into a synced session, duplicate, ...).';

comment on column public.training_sessions.coach_notes is
  'Coach-logged notes. Google Health sync does not overwrite this column.';

comment on column public.training_sessions.exercises is
  'Strength detail: [{name, sets:[{reps, weight_lb, notes?}], notes?, muscle_groups:[{group, role}]}]. Google Health sync does not overwrite this column.';

create index if not exists training_sessions_user_date_active
  on public.training_sessions (user_id, date desc)
  where removed_at is null;

notify pgrst, 'reload schema';
