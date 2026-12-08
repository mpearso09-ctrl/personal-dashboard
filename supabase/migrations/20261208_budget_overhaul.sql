-- Budget overhaul, 2026-12-08.
-- Run once in the Supabase SQL editor. Safe to re-run.
-- Apply this before deploying the app change that reads these columns.
--
-- The Accountant bot writes with the service role (it bypasses RLS).
-- The dashboard reads and, where a screen is still editable, writes as the
-- signed-in user. There are no DELETE policies on the new tables.
-- Do not hard-delete rows. Set status to archived (or paused, cancelled,
-- void, achieved) instead.
--
-- The Accountant must never write public.budget_daily or public.income_daily.
-- The Accountant must never overwrite public.net_worth_entries where source = 'estimate'.

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public;
revoke all on function public.set_updated_at() from anon;
revoke all on function public.set_updated_at() from authenticated;

do $body$
begin
  if to_regprocedure('public.brain_default_owner()') is null then
    raise exception
      'public.brain_default_owner() is missing. It must exist before this migration. It fills user_id and household_id on insert when they are null.';
  end if;
end
$body$;

-- ---------------------------------------------------------------------------
-- budget_categories
-- ---------------------------------------------------------------------------

alter table public.budget_categories
  add column if not exists entity text not null default 'personal',
  add column if not exists kind text not null default 'spending',
  add column if not exists is_fixed boolean not null default false,
  add column if not exists due_day integer,
  add column if not exists status text not null default 'active',
  add column if not exists archived_at timestamptz,
  add column if not exists external_key text;

do $body$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'budget_categories_entity_check'
      and conrelid = 'public.budget_categories'::regclass
  ) then
    alter table public.budget_categories
      add constraint budget_categories_entity_check
      check (entity in ('personal', 'frameworks', 'mmp'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'budget_categories_kind_check'
      and conrelid = 'public.budget_categories'::regclass
  ) then
    alter table public.budget_categories
      add constraint budget_categories_kind_check
      check (kind in ('spending', 'bill', 'subscription', 'savings', 'debt', 'income', 'transfer'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'budget_categories_due_day_check'
      and conrelid = 'public.budget_categories'::regclass
  ) then
    alter table public.budget_categories
      add constraint budget_categories_due_day_check
      check (due_day is null or (due_day >= 1 and due_day <= 31));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'budget_categories_status_check'
      and conrelid = 'public.budget_categories'::regclass
  ) then
    alter table public.budget_categories
      add constraint budget_categories_status_check
      check (status in ('active', 'archived'));
  end if;
end
$body$;

create unique index if not exists budget_categories_household_external_key_uidx
  on public.budget_categories (household_id, external_key)
  where external_key is not null;

-- ---------------------------------------------------------------------------
-- net_worth_entries, net_worth_items, accounts
-- status on net_worth_items is what the Net Worth screen writes instead of
-- deleting a line. Archived lines stay in the table.
-- ---------------------------------------------------------------------------

alter table public.net_worth_entries
  add column if not exists source text not null default 'manual',
  add column if not exists is_estimate boolean not null default false,
  add column if not exists note text;

alter table public.net_worth_items
  add column if not exists entity text not null default 'personal',
  add column if not exists auto_source text,
  add column if not exists status text not null default 'active';

alter table public.accounts
  add column if not exists entity text not null default 'personal',
  add column if not exists last4 text,
  add column if not exists institution text,
  add column if not exists external_account_id text,
  add column if not exists status text not null default 'active';

do $body$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'net_worth_entries_source_check'
      and conrelid = 'public.net_worth_entries'::regclass
  ) then
    alter table public.net_worth_entries
      add constraint net_worth_entries_source_check
      check (source in ('manual', 'accountant', 'estimate'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'net_worth_items_entity_check'
      and conrelid = 'public.net_worth_items'::regclass
  ) then
    alter table public.net_worth_items
      add constraint net_worth_items_entity_check
      check (entity in ('personal', 'frameworks', 'mmp'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'net_worth_items_status_check'
      and conrelid = 'public.net_worth_items'::regclass
  ) then
    alter table public.net_worth_items
      add constraint net_worth_items_status_check
      check (status in ('active', 'archived'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'accounts_entity_check'
      and conrelid = 'public.accounts'::regclass
  ) then
    alter table public.accounts
      add constraint accounts_entity_check
      check (entity in ('personal', 'frameworks', 'mmp'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'accounts_last4_check'
      and conrelid = 'public.accounts'::regclass
  ) then
    alter table public.accounts
      add constraint accounts_last4_check
      check (last4 is null or last4 ~ '^[0-9]{4}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'accounts_status_check'
      and conrelid = 'public.accounts'::regclass
  ) then
    alter table public.accounts
      add constraint accounts_status_check
      check (status in ('active', 'archived'));
  end if;
end
$body$;

-- ---------------------------------------------------------------------------
-- New tables. Common columns: id, user_id, household_id, status, created_at,
-- updated_at. Money is numeric(12,2).
-- ---------------------------------------------------------------------------

create table if not exists public.budget_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  month date not null,
  category_id uuid not null references public.budget_categories(id),
  entity text not null default 'personal',
  budget_amount numeric(12,2),
  actual_amount numeric(12,2),
  actual_source text,
  constraint budget_months_status_check
    check (status in ('active', 'archived', 'void')),
  constraint budget_months_entity_check
    check (entity in ('personal', 'frameworks', 'mmp')),
  constraint budget_months_month_first
    check (month = date_trunc('month', month)::date),
  constraint budget_months_household_month_category_key
    unique (household_id, month, category_id)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  txn_date date not null,
  merchant text,
  description text,
  amount numeric(12,2) not null,
  currency text not null default 'CAD',
  category_id uuid references public.budget_categories(id),
  entity text not null default 'personal',
  account_last4 char(4),
  source text not null,
  source_txn_id text,
  dedupe_key text,
  is_transfer boolean not null default false,
  confidence numeric,
  constraint transactions_status_check
    check (status in ('active', 'archived', 'void')),
  constraint transactions_entity_check
    check (entity in ('personal', 'frameworks', 'mmp')),
  constraint transactions_source_check
    check (source in ('td', 'scotia', 'amex', 'quickbooks', 'email', 'manual', 'itrade', 'other')),
  constraint transactions_account_last4_check
    check (account_last4 is null or account_last4 ~ '^[0-9]{4}$'),
  constraint transactions_household_source_txn_key
    unique (household_id, source, source_txn_id)
);

create unique index if not exists transactions_household_dedupe_key_uidx
  on public.transactions (household_id, dedupe_key)
  where dedupe_key is not null;

create index if not exists transactions_household_txn_date_idx
  on public.transactions (household_id, txn_date);

create table if not exists public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  amount numeric(12,2),
  cadence text not null,
  next_due_date date,
  autopay boolean not null default false,
  category_id uuid references public.budget_categories(id),
  entity text not null default 'personal',
  account_last4 char(4),
  last_seen_on date,
  external_key text,
  constraint recurring_bills_status_check
    check (status in ('active', 'paused', 'cancelled', 'archived')),
  constraint recurring_bills_cadence_check
    check (cadence in ('weekly', 'biweekly', 'monthly', 'quarterly', 'annual')),
  constraint recurring_bills_entity_check
    check (entity in ('personal', 'frameworks', 'mmp')),
  constraint recurring_bills_account_last4_check
    check (account_last4 is null or account_last4 ~ '^[0-9]{4}$'),
  constraint recurring_bills_household_external_key_key
    unique (household_id, external_key)
);

create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  lender text,
  kind text not null default 'other',
  entity text not null default 'personal',
  balance numeric(12,2),
  apr numeric(6,3),
  min_payment numeric(12,2),
  planned_payment numeric(12,2),
  next_payment_date date,
  payoff_date date,
  net_worth_item_id uuid references public.net_worth_items(id),
  as_of date,
  external_key text,
  constraint debts_status_check
    check (status in ('active', 'archived', 'void')),
  constraint debts_kind_check
    check (kind in ('card', 'loan', 'loc', 'tax', 'other')),
  constraint debts_entity_check
    check (entity in ('personal', 'frameworks', 'mmp')),
  constraint debts_household_external_key_key
    unique (household_id, external_key)
);

create table if not exists public.debt_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  debt_id uuid not null references public.debts(id),
  as_of date not null,
  balance numeric(12,2) not null,
  constraint debt_snapshots_status_check
    check (status in ('active', 'archived', 'void')),
  constraint debt_snapshots_debt_as_of_key
    unique (debt_id, as_of)
);

-- DreamBoard owns this table. The dashboard only reads active goals.
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  household_id uuid not null references public.households(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null,
  kind text,
  target_amount numeric(12,2),
  current_amount numeric(12,2),
  target_date date,
  monthly_contribution numeric(12,2),
  linked_budget_category_id uuid references public.budget_categories(id),
  is_private boolean not null default false,
  external_key text,
  source text,
  constraint goals_status_check
    check (status in ('active', 'achieved', 'paused', 'archived')),
  constraint goals_household_external_key_key
    unique (household_id, external_key)
);

-- ---------------------------------------------------------------------------
-- reimbursements stay hand-edited in the app. The Accountant may set
-- paid_source = 'accountant' when it matches a transaction.
-- ---------------------------------------------------------------------------

alter table public.reimbursements
  add column if not exists paid_at timestamptz,
  add column if not exists paid_source text,
  add column if not exists matched_transaction_id uuid,
  add column if not exists receipt_ref text;

do $body$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reimbursements_paid_source_check'
      and conrelid = 'public.reimbursements'::regclass
  ) then
    alter table public.reimbursements
      add constraint reimbursements_paid_source_check
      check (paid_source is null or paid_source in ('manual', 'accountant'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'reimbursements_matched_transaction_id_fkey'
      and conrelid = 'public.reimbursements'::regclass
  ) then
    alter table public.reimbursements
      add constraint reimbursements_matched_transaction_id_fkey
      foreign key (matched_transaction_id) references public.transactions(id);
  end if;
end
$body$;

-- ---------------------------------------------------------------------------
-- Foreign-key and lookup indexes. Postgres does not index foreign keys.
-- ---------------------------------------------------------------------------

create index if not exists budget_months_category_id_idx
  on public.budget_months (category_id);
create index if not exists budget_months_user_id_idx
  on public.budget_months (user_id);

create index if not exists transactions_category_id_idx
  on public.transactions (category_id);
create index if not exists transactions_user_id_idx
  on public.transactions (user_id);

create index if not exists recurring_bills_category_id_idx
  on public.recurring_bills (category_id);
create index if not exists recurring_bills_user_id_idx
  on public.recurring_bills (user_id);
create index if not exists recurring_bills_due_idx
  on public.recurring_bills (household_id, next_due_date)
  where status = 'active';

create index if not exists debts_net_worth_item_id_idx
  on public.debts (net_worth_item_id);
create index if not exists debts_user_id_idx
  on public.debts (user_id);

create index if not exists debt_snapshots_household_id_idx
  on public.debt_snapshots (household_id);
create index if not exists debt_snapshots_user_id_idx
  on public.debt_snapshots (user_id);

create index if not exists goals_linked_budget_category_id_idx
  on public.goals (linked_budget_category_id);
create index if not exists goals_user_id_idx
  on public.goals (user_id);

create index if not exists reimbursements_matched_transaction_id_idx
  on public.reimbursements (matched_transaction_id);

-- ---------------------------------------------------------------------------
-- Owner default on insert, and updated_at on update.
-- ---------------------------------------------------------------------------

do $body$
declare
  t text;
begin
  foreach t in array array[
    'budget_months',
    'transactions',
    'recurring_bills',
    'debts',
    'debt_snapshots',
    'goals'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_default_owner', t);
    execute format(
      'create trigger %I before insert on public.%I for each row execute function public.brain_default_owner()',
      t || '_default_owner',
      t
    );
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at',
      t
    );
  end loop;
end
$body$;

-- ---------------------------------------------------------------------------
-- RLS. Every household member, including view-only, can read. The same
-- predicate allows insert and update. No delete policy, and DELETE is not
-- granted to anon, authenticated, or service_role.
-- ---------------------------------------------------------------------------

do $body$
declare
  t text;
begin
  foreach t in array array[
    'budget_months',
    'transactions',
    'recurring_bills',
    'debts',
    'debt_snapshots',
    'goals'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'revoke all on table public.%I from public, anon, authenticated, service_role',
      t
    );
    execute format(
      'grant select, insert, update on table public.%I to authenticated, service_role',
      t
    );

    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);

    execute format(
      'create policy %I on public.%I for select to authenticated using (
         public.is_household_member(household_id)
         or public.is_household_owner(household_id)
         or public.shares_household_with(user_id)
       )',
      t || '_select',
      t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
         public.is_household_member(household_id)
         or public.is_household_owner(household_id)
         or public.shares_household_with(user_id)
       )',
      t || '_insert',
      t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
         public.is_household_member(household_id)
         or public.is_household_owner(household_id)
         or public.shares_household_with(user_id)
       ) with check (
         public.is_household_member(household_id)
         or public.is_household_owner(household_id)
         or public.shares_household_with(user_id)
       )',
      t || '_update',
      t
    );
  end loop;
end
$body$;

-- ---------------------------------------------------------------------------
-- Net worth totals. security_invoker so the caller's RLS on the base tables
-- applies. household_id is included so a person who can see more than one
-- household does not get those households added together.
-- ---------------------------------------------------------------------------

create or replace view public.net_worth_totals
with (security_invoker = on) as
select
  e.household_id,
  e.month,
  coalesce(sum(e.value) filter (where i.type = 'asset'), 0)::numeric(14,2) as assets,
  coalesce(sum(e.value) filter (where i.type = 'liability'), 0)::numeric(14,2) as liabilities,
  (
    coalesce(sum(e.value) filter (where i.type = 'asset'), 0)
    - coalesce(sum(e.value) filter (where i.type = 'liability'), 0)
  )::numeric(14,2) as net
from public.net_worth_entries e
join public.net_worth_items i on i.id = e.item_id
group by e.household_id, e.month;

grant select on public.net_worth_totals to authenticated, service_role;

comment on view public.net_worth_totals is
  'Monthly assets, liabilities, and net from net_worth_entries joined to net_worth_items. security_invoker is on, so household RLS on those tables still applies. Includes estimate rows; it does not write them.';

comment on table public.budget_daily is
  'Legacy daily spending log. The Accountant must never write budget_daily. New actuals go to transactions and budget_months.';

comment on table public.income_daily is
  'Legacy daily income log. The Accountant must never write income_daily.';

comment on column public.net_worth_entries.source is
  'manual, accountant, or estimate. The Accountant must never overwrite a row where source = ''estimate''. Those figures belong to the person who entered them.';

comment on column public.net_worth_entries.is_estimate is
  'True when the figure is an estimate. The Accountant must never overwrite net_worth_entries where source = ''estimate''.';

comment on column public.transactions.amount is
  'Positive for spend. Negative for a refund or for income.';

comment on column public.reimbursements.paid_source is
  'manual when someone marks it paid in the app. accountant when the Accountant matched it to a transaction.';

comment on table public.goals is
  'Owned by the DreamBoard bot. The dashboard reads goals and does not create them.';
