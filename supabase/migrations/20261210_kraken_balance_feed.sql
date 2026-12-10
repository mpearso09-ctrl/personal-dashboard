-- Kraken is fed by the daily sync, which writes account_balances rows with
-- source = 'feed'. This marks the account the same way as the other automatic
-- accounts. The Accounts tab still shows Update as an optional override.
-- No rows are deleted.

update public.accounts
set balance_source = 'feed'
where name ilike '%kraken%'
  and balance_source is distinct from 'feed';
