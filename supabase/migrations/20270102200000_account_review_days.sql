create table public.account_review_days (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 account_id uuid not null references public.accounts(id) on delete cascade,
 reviewed_on date not null default (now() at time zone 'America/Halifax')::date,
 recorded_at timestamptz not null default now(),
 primary key(user_id, reviewed_on, account_id)
);
create index account_review_days_account on public.account_review_days(account_id);
alter table public.account_review_days enable row level security;
revoke all on public.account_review_days from public,anon,authenticated;
grant select,delete,insert(account_id) on public.account_review_days to authenticated;
create policy review_read on public.account_review_days for select to authenticated using(user_id=(select auth.uid()));
create policy review_today on public.account_review_days for insert to authenticated with check(user_id=(select auth.uid()) and reviewed_on=(now() at time zone 'America/Halifax')::date and exists(select 1 from public.accounts a where a.id=account_id and a.user_id=(select auth.uid()) and a.status='active'));
create policy undo_today on public.account_review_days for delete to authenticated using(user_id=(select auth.uid()) and reviewed_on=(now() at time zone 'America/Halifax')::date);