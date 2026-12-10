'use server';

import { revalidatePath } from 'next/cache';
import { allowsManualBalanceOverride } from '@/lib/finance-accounts';
import { halifaxToday, isActiveStatus } from '@/lib/budget';
import { parseBalanceInput } from '@/lib/account-balances';
import { createClient } from '@/lib/supabase-server';

export type UpdateBalanceResult =
  | { ok: true; balance: number; date: string }
  | { ok: false; error: string };

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Upsert today's balance for one account that still accepts a hand entry.
 * Manual accounts, and Kraken (a feed that keeps an optional override).
 * household_id comes from the account row. user_id is the signed-in user.
 * RLS still has to allow the write; view-only members are rejected here as well.
 */
export async function updateManualBalance(accountId: string, rawBalance: string): Promise<UpdateBalanceResult> {
  const parsed = parseBalanceInput(rawBalance);
  if (!parsed.ok) return parsed;
  if (!ACCOUNT_ID.test(accountId)) return { ok: false, error: 'Account not found.' };

  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData.user;
    if (authError || !user) return { ok: false, error: 'Please sign in again.' };

    const { data: account, error: accountError } = await supabase
      .from('accounts')
      .select('id, name, household_id, balance_source, status')
      .eq('id', accountId)
      .maybeSingle();
    if (accountError || !account?.household_id) return { ok: false, error: 'Account not found.' };
    if (!isActiveStatus(account.status)) return { ok: false, error: 'This account is archived.' };
    const name = typeof account.name === 'string' ? account.name : '';
    const balanceSource = typeof account.balance_source === 'string' ? account.balance_source : null;
    if (!allowsManualBalanceOverride({ name, balanceSource })) {
      return { ok: false, error: 'This account is updated from its feed.' };
    }

    const { data: member, error: memberError } = await supabase
      .from('household_members')
      .select('finance_role')
      .eq('household_id', account.household_id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (memberError) return { ok: false, error: 'Could not save that balance.' };
    if (member?.finance_role !== 'full_access') {
      return { ok: false, error: 'You can view balances, but you cannot update them.' };
    }

    const date = halifaxToday();
    const { error } = await supabase.from('account_balances').upsert(
      {
        account_id: account.id,
        household_id: account.household_id,
        user_id: user.id,
        date,
        balance: parsed.value,
        source: 'manual',
      },
      { onConflict: 'household_id,account_id,date' },
    );
    if (error) {
      const denied = /row-level security/i.test(error.message);
      return { ok: false, error: denied ? 'You can view balances, but you cannot update them.' : 'Could not save that balance.' };
    }

    revalidatePath('/finance', 'layout');
    return { ok: true, balance: parsed.value, date };
  } catch {
    return { ok: false, error: 'Could not save that balance.' };
  }
}
