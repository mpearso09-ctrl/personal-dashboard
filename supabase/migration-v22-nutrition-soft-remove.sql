-- v22: soft-remove for nutrition_items.
-- Run this in the Supabase SQL Editor. Safe to re-run. Does not delete rows.
--
-- removed_at marks a food that stays in the table and is left out of every
-- read and total. removed_reason is a short note (duplicate, coach remove, ...).
--
-- RLS is already on. These columns do not change who can see or change a row:
--   SELECT (v17): owner, or shares_household_with(user_id)
--   INSERT: user_id = auth.uid()
--   UPDATE: user_id = auth.uid()
--     Soft-remove is an update. Postgres uses that USING expression as the
--     WITH CHECK too, so the owner cannot reassign user_id while removing.
--   DELETE: owner-only. The app does not delete nutrition_items rows.
-- New columns inherit the table's grants. Policies do not name columns.
--
-- SELECT still returns removed rows to the owner. The fitness sync needs to
-- see them so a day whose foods were all removed is written as zero, while a
-- day that was never logged through the food log is left alone. Every app
-- read, the coach list, and the daily email add `removed_at is null`.
-- The coach bot and the daily email use the service role, which bypasses RLS,
-- and they filter in code. There is no view or RPC in this project that
-- sums nutrition_items.

alter table public.nutrition_items
  add column if not exists removed_at timestamptz;

alter table public.nutrition_items
  add column if not exists removed_reason text;

-- Soft-remove needs the existing owner update policy. Fail closed if it is gone.
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'nutrition_items'
      and cmd = 'UPDATE'
      and (qual is not null or with_check is not null)
  ) then
    raise exception 'nutrition_items update policy is missing; soft-remove would not be allowed for the owner';
  end if;
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'nutrition_items'
      and cmd = 'SELECT'
  ) then
    raise exception 'nutrition_items select policy is missing';
  end if;
end $$;

notify pgrst, 'reload schema';
