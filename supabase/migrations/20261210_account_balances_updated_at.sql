-- Accounts tab "as of" time.
-- The daily sync inserts today's account_balances row at 3:30 AM, then updates
-- that same (household_id, account_id, date) row at 9 AM, 1 PM, and 6 PM.
-- created_at stays on the first write. updated_at moves on each refresh.
-- Safe to re-run. Does not delete rows.
--
-- ADD COLUMN ... DEFAULT now() would stamp every existing row with the
-- migration time, because now() is volatile. Add the column first, copy
-- created_at, then set the default for future inserts.

alter table public.account_balances
  add column if not exists updated_at timestamptz;

update public.account_balances
set updated_at = created_at
where updated_at is null;

alter table public.account_balances
  alter column updated_at set default now();

-- Dedicated function so manual balance edits (authenticated) can fire the
-- trigger. public.set_updated_at() is not executable by authenticated.
create or replace function public.set_account_balances_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_account_balances_updated_at() from public;
revoke all on function public.set_account_balances_updated_at() from anon;
grant execute on function public.set_account_balances_updated_at() to authenticated;
grant execute on function public.set_account_balances_updated_at() to service_role;

drop trigger if exists account_balances_set_updated_at on public.account_balances;
create trigger account_balances_set_updated_at
  before update on public.account_balances
  for each row
  execute function public.set_account_balances_updated_at();

notify pgrst, 'reload schema';
