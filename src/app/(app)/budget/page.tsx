'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useHousehold } from '@/components/household-provider';
import { createClient } from '@/lib/supabase-browser';
import {
  AUTOMATIC_BUDGET_START,
  ENTITY_FILTERS,
  MELISSA_ALLOWANCE_LAST4,
  MIKE_ALLOWANCE_LAST4,
  PERSONAL_CHEQUING_LAST4,
  SHORT_SAVINGS_LAST4,
  WAITING_FOR_ACCOUNTANT,
  formatMonthTitle,
  halifaxMonthStart,
  halifaxToday,
  isActiveStatus,
  monthEnd,
  shiftMonth,
  type EntityFilter,
} from '@/lib/budget';
import { buildBudgetStory, type BudgetStoryInput, type StoryAccount, type StoryBalance, type StoryBill, type StoryCategory, type StoryCharge, type StoryDebt, type StoryGoal, type StoryMonthRow, type StoryReimbursement, type StorySnapshot, type StoryTxn } from '@/lib/budget-story';
import type { CuratedNetWorthEntry } from '@/lib/budget';
import { cn } from '@/lib/utils';
import { AccountBalances } from './account-balances';
import { BudgetStoryView } from './story';

const BALANCE_LAST4 = [SHORT_SAVINGS_LAST4, MIKE_ALLOWANCE_LAST4, MELISSA_ALLOWANCE_LAST4, ...PERSONAL_CHEQUING_LAST4];

type NetItem = { id: string; type: string | null; entity: string | null; status: string | null };
type NetEntryRow = { month: string; value: unknown; is_estimate: boolean | null; source: string | null; status: string | null; item_id: string };

async function loadPages<T>(
  make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: string | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) return { data: [], error: error.message };
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return { data: all, error: null };
}

export default function BudgetPage() {
  const { user, loading: authLoading } = useAuth();
  const { householdId } = useHousehold();
  const [month, setMonth] = useState(() => halifaxMonthStart());
  const [entity, setEntity] = useState<EntityFilter>('personal');
  const [showDividends, setShowDividends] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<Omit<BudgetStoryInput, 'month' | 'today' | 'entity' | 'showDividends' | 'viewerId'> | null>(null);

  const today = halifaxToday();
  const beforeStart = today < AUTOMATIC_BUDGET_START;
  const requestId = useRef(0);

  const load = useCallback(async (generation: number) => {
    if (!householdId) return;
    const current = () => requestId.current === generation;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const end = monthEnd(month);
    const historyStart = shiftMonth(month, -11);
    const [monthRes, catRes, billRes, debtRes, goalRes, accountRes, reimbRes, itemRes, txnPage, snapPage, netPage] = await Promise.all([
      supabase.from('budget_months').select('category_id, budget_amount, actual_amount, status').eq('household_id', householdId).eq('month', month),
      supabase.from('budget_categories').select('id, name, kind, entity, status, external_key, category_group, funded_from, group_sort, monthly_amount').eq('household_id', householdId),
      supabase.from('recurring_bills').select('id, name, amount, cadence, next_due_date, ends_on, direction, autopay, entity, status').eq('household_id', householdId),
      supabase.from('debts').select('id, name, lender, balance, apr, min_payment, planned_payment, entity, status').eq('household_id', householdId).order('name'),
      supabase.from('goals').select('id, user_id, title, target_amount, current_amount, target_date, monthly_contribution, is_private, status').eq('household_id', householdId).order('title'),
      supabase.from('accounts').select('id, name, last4, entity, status').eq('household_id', householdId).in('last4', BALANCE_LAST4),
      supabase.from('reimbursements').select('id, date, amount, reason, paid, paid_at, status, entity, reimbursed_by, linked_transaction_id, matched_transaction_id').eq('household_id', householdId).gte('date', month).lte('date', end),
      supabase.from('net_worth_items').select('id, type, entity, status').eq('household_id', householdId),
      loadPages<StoryTxn>((from, to) =>
        supabase.from('transactions').select('id, txn_date, amount, category_id, entity, is_transfer, status, merchant, description').eq('household_id', householdId).gte('txn_date', historyStart).lte('txn_date', end).order('txn_date').order('id').range(from, to),
      ),
      loadPages<StorySnapshot>((from, to) =>
        supabase.from('debt_snapshots').select('debt_id, as_of, balance, status').eq('household_id', householdId).order('as_of').order('id').range(from, to),
      ),
      loadPages<NetEntryRow>((from, to) =>
        supabase.from('net_worth_entries').select('month, value, is_estimate, source, status, item_id').eq('household_id', householdId).order('month').order('id').range(from, to),
      ),
    ]);
    const failed = [monthRes, catRes, billRes, debtRes, goalRes, accountRes, reimbRes, itemRes].find((result) => result.error);
    if (!current()) return;
    if (failed?.error || txnPage.error || snapPage.error || netPage.error) {
      setError('Budget data is not available yet.');
      setPayload(null);
      setLoading(false);
      return;
    }

    const accounts = ((accountRes.data ?? []) as StoryAccount[]).filter((account) => isActiveStatus(account.status));
    let balances: StoryBalance[] = [];
    if (accounts.length > 0) {
      const balancePage = await loadPages<StoryBalance>((from, to) =>
        supabase.from('account_balances').select('account_id, date, balance').eq('household_id', householdId).in('account_id', accounts.map((account) => account.id)).order('date').order('id').range(from, to),
      );
      if (!current()) return;
      if (balancePage.error) {
        setError('Budget data is not available yet.');
        setPayload(null);
        setLoading(false);
        return;
      }
      balances = balancePage.data;
    }

    const transactions = txnPage.data;
    const reimbursements = (reimbRes.data ?? []) as StoryReimbursement[];
    const wantedCharges = new Set(
      reimbursements.map((row) => row.linked_transaction_id).filter((id): id is string => !!id),
    );
    const charges: StoryCharge[] = [];
    for (const txn of transactions) {
      if (!txn.id || !wantedCharges.has(txn.id)) continue;
      charges.push({ id: txn.id, merchant: txn.merchant, description: txn.description, amount: txn.amount, txn_date: txn.txn_date });
      wantedCharges.delete(txn.id);
    }
    const missingChargeIds = [...wantedCharges];
    if (missingChargeIds.length > 0) {
      const chargeRes = await supabase.from('transactions').select('id, txn_date, amount, merchant, description').eq('household_id', householdId).in('id', missingChargeIds);
      if (!current()) return;
      if (chargeRes.error) {
        setError('Budget data is not available yet.');
        setPayload(null);
        setLoading(false);
        return;
      }
      charges.push(...((chargeRes.data ?? []) as StoryCharge[]));
    }

    const items = new Map(((itemRes.data ?? []) as NetItem[]).map((item) => [item.id, item]));
    const netEntries: CuratedNetWorthEntry[] = netPage.data.map((entry) => {
      const item = items.get(entry.item_id);
      return {
        month: String(entry.month),
        value: entry.value,
        isEstimate: entry.is_estimate === true || entry.source === 'estimate',
        itemType: item?.type ?? null,
        itemEntity: item?.entity ?? null,
        active: isActiveStatus(entry.status) && isActiveStatus(item?.status),
      };
    });

    if (!current()) return;
    setPayload({
      categories: (catRes.data ?? []) as StoryCategory[],
      months: (monthRes.data ?? []) as StoryMonthRow[],
      transactions,
      bills: (billRes.data ?? []) as StoryBill[],
      reimbursements,
      charges,
      debts: (debtRes.data ?? []) as StoryDebt[],
      snapshots: snapPage.data,
      netEntries,
      goals: (goalRes.data ?? []) as StoryGoal[],
      accounts,
      balances,
    });
    setLoading(false);
  }, [householdId, month]);

  useEffect(() => {
    const generation = ++requestId.current;
    let cancelled = false;
    async function run() {
      await Promise.resolve();
      if (!cancelled) await load(generation);
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const story = useMemo(() => {
    if (!payload) return null;
    return buildBudgetStory({
      ...payload,
      month,
      today,
      entity,
      showDividends,
      viewerId: user?.id ?? null,
    });
  }, [payload, month, today, entity, showDividends, user?.id]);

  if (authLoading || (user && !householdId)) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return <div className="text-center text-zinc-400 py-20">Please sign in to view the budget.</div>;
  }

  return (
    <div className="space-y-4">
      <AccountBalances />
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-white">Budget</h1>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous month" onClick={() => setMonth((value) => shiftMonth(value, -1))} className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-semibold text-white min-w-[150px] text-center">{formatMonthTitle(month)}</span>
          <button type="button" aria-label="Next month" onClick={() => setMonth((value) => shiftMonth(value, 1))} className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="sticky top-14 lg:top-0 z-30 -mx-4 px-4 py-3 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Entity">
          {ENTITY_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={entity === option.id}
              onClick={() => setEntity(option.id)}
              className={cn(
                'px-3 py-2 rounded-lg text-sm font-medium min-h-[44px] transition-colors',
                entity === option.id ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {entity === 'all' && (
          <label className="flex items-center gap-2 text-sm text-zinc-300 min-h-[44px]">
            <input
              type="checkbox"
              checked={showDividends}
              onChange={(event) => setShowDividends(event.target.checked)}
              className="rounded bg-zinc-800 border-zinc-700"
            />
            Show dividends between companies
          </label>
        )}
        {story?.dividendFootnote ? <p className="text-xs text-zinc-500">{story.dividendFootnote}</p> : null}
      </div>

      {beforeStart && (
        <p className="text-sm text-zinc-400">The automatic budget starts on January 1, 2027. Until then these sections stay empty on a fresh import.</p>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
        </div>
      ) : error || !story ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 text-center">
          <p className="text-sm text-zinc-400">{WAITING_FOR_ACCOUNTANT}</p>
          {beforeStart && <p className="text-xs text-zinc-500 mt-1">The automatic budget starts on January 1, 2027.</p>}
          {error && <p className="text-xs text-zinc-500 mt-2">{error}</p>}
        </div>
      ) : (
        <BudgetStoryView story={story} />
      )}
    </div>
  );
}
