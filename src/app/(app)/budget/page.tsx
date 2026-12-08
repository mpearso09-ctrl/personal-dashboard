'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { useAuth } from '@/components/auth-provider';
import { useHousehold } from '@/components/household-provider';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrencyDecimal, formatDate, cn } from '@/lib/utils';
import {
  AUTOMATIC_BUDGET_START,
  ENTITY_FILTERS,
  WAITING_FOR_ACCOUNTANT,
  categorySpend,
  dueThrough,
  expectedPace,
  formatMonthTitle,
  halifaxMonthStart,
  halifaxToday,
  isActiveStatus,
  isCurrentMonth,
  isSpendKind,
  latestByAccount,
  matchesEntity,
  money,
  monthEnd,
  payoffMonth,
  paymentForDebt,
  shiftMonth,
  type EntityFilter,
} from '@/lib/budget';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

type Category = {
  id: string;
  name: string;
  kind: string | null;
  entity: string | null;
  status: string | null;
};

type BudgetMonth = {
  category_id: string;
  entity: string | null;
  budget_amount: unknown;
  actual_amount: unknown;
  status: string | null;
};

type Txn = {
  category_id: string | null;
  amount: unknown;
  is_transfer: boolean | null;
  status: string | null;
  entity: string | null;
};

type Bill = {
  id: string;
  name: string;
  amount: unknown;
  cadence: string;
  next_due_date: string | null;
  autopay: boolean | null;
  entity: string | null;
  status: string | null;
};

type SavingsAccount = {
  id: string;
  name: string;
  entity: string | null;
  status: string | null;
  account_type: string | null;
  currency: string | null;
  last4: string | null;
};

type Debt = {
  id: string;
  name: string;
  lender: string | null;
  balance: unknown;
  apr: unknown;
  min_payment: unknown;
  planned_payment: unknown;
  entity: string | null;
  status: string | null;
};

type Snapshot = {
  debt_id: string;
  as_of: string;
  balance: unknown;
  status: string | null;
};

type NetRow = {
  month: string;
  assets: unknown;
  liabilities: unknown;
  net: unknown;
};

type Goal = {
  id: string;
  user_id: string;
  title: string;
  kind: string | null;
  target_amount: unknown;
  current_amount: unknown;
  target_date: string | null;
  monthly_contribution: unknown;
  is_private: boolean | null;
  status: string | null;
};

function EmptyNote({ beforeStart }: { beforeStart: boolean }) {
  return (
    <div className="text-center py-4">
      <p className="text-sm text-zinc-400">{WAITING_FOR_ACCOUNTANT}</p>
      {beforeStart && (
        <p className="text-xs text-zinc-500 mt-1">The automatic budget starts on January 1, 2027.</p>
      )}
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 96;
  const height = 28;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 2) - 1;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="shrink-0">
      <polyline fill="none" stroke="#60a5fa" strokeWidth="2" points={points} />
    </svg>
  );
}

export default function BudgetPage() {
  const { user, loading: authLoading } = useAuth();
  const { householdId } = useHousehold();
  const [month, setMonth] = useState(() => halifaxMonthStart());
  const [entity, setEntity] = useState<EntityFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [months, setMonths] = useState<BudgetMonth[]>([]);
  const [transactions, setTransactions] = useState<Txn[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [savingsAccounts, setSavingsAccounts] = useState<SavingsAccount[]>([]);
  const [savingsBalances, setSavingsBalances] = useState<Map<string, number>>(new Map());
  const [debts, setDebts] = useState<Debt[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [netWorth, setNetWorth] = useState<NetRow[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);

  const today = halifaxToday();
  const beforeStart = today < AUTOMATIC_BUDGET_START;
  const viewingCurrent = isCurrentMonth(month, today);

  const load = useCallback(async () => {
    if (!householdId) return;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const end = monthEnd(month);
    const horizon = dueThrough(today, 30);
    const [monthRes, catRes, txnRes, billRes, accountRes, debtRes, snapRes, netRes, goalRes] = await Promise.all([
      supabase.from('budget_months').select('category_id, entity, budget_amount, actual_amount, status').eq('household_id', householdId).eq('month', month),
      supabase.from('budget_categories').select('id, name, kind, entity, status').eq('household_id', householdId),
      supabase.from('transactions').select('category_id, amount, is_transfer, status, entity').eq('household_id', householdId).gte('txn_date', month).lte('txn_date', end),
      supabase.from('recurring_bills').select('id, name, amount, cadence, next_due_date, autopay, entity, status').eq('household_id', householdId).eq('status', 'active').gte('next_due_date', today).lte('next_due_date', horizon).order('next_due_date'),
      supabase.from('accounts').select('id, name, entity, status, account_type, currency, last4').eq('household_id', householdId).eq('account_type', 'savings'),
      supabase.from('debts').select('id, name, lender, balance, apr, min_payment, planned_payment, entity, status').eq('household_id', householdId).eq('status', 'active').order('name'),
      supabase.from('debt_snapshots').select('debt_id, as_of, balance, status').eq('household_id', householdId).order('as_of'),
      supabase.from('net_worth_totals').select('month, assets, liabilities, net').eq('household_id', householdId).order('month'),
      supabase.from('goals').select('id, user_id, title, kind, target_amount, current_amount, target_date, monthly_contribution, is_private, status').eq('household_id', householdId).eq('status', 'active').order('title'),
    ]);
    const failed = [monthRes, catRes, txnRes, billRes, accountRes, debtRes, snapRes, netRes, goalRes].find((result) => result.error);
    if (failed?.error) {
      setError('Budget data is not available yet.');
      setLoading(false);
      return;
    }
    const accounts = ((accountRes.data ?? []) as SavingsAccount[]).filter((row) => isActiveStatus(row.status));
    let balances = new Map<string, number>();
    if (accounts.length > 0) {
      const balanceRes = await supabase
        .from('account_balances')
        .select('account_id, date, balance')
        .eq('household_id', householdId)
        .in('account_id', accounts.map((row) => row.id));
      if (balanceRes.error) {
        setError('Budget data is not available yet.');
        setLoading(false);
        return;
      }
      balances = latestByAccount(balanceRes.data ?? []);
    }
    setCategories((catRes.data ?? []) as Category[]);
    setMonths((monthRes.data ?? []) as BudgetMonth[]);
    setTransactions((txnRes.data ?? []) as Txn[]);
    setBills((billRes.data ?? []) as Bill[]);
    setSavingsAccounts(accounts);
    setSavingsBalances(balances);
    setDebts((debtRes.data ?? []) as Debt[]);
    setSnapshots((snapRes.data ?? []) as Snapshot[]);
    setNetWorth((netRes.data ?? []) as NetRow[]);
    setGoals((goalRes.data ?? []) as Goal[]);
    setLoading(false);
  }, [householdId, month, today]);

  useEffect(() => {
    load();
  }, [load]);

  const spendRows = useMemo(() => {
    return categories
      .filter((category) => isActiveStatus(category.status) && isSpendKind(category.kind) && matchesEntity(category.entity, entity))
      .map((category) => {
        const monthRow = months.find((row) => row.category_id === category.id && isActiveStatus(row.status));
        const txns = transactions.filter((row) => row.category_id === category.id);
        const budget = money(monthRow?.budget_amount);
        const spent = categorySpend(txns, monthRow?.actual_amount);
        const pace = expectedPace(budget, month, today);
        return { category, budget, spent, pace, over: budget > 0 && spent > budget };
      })
      .filter((row) => row.budget > 0 || row.spent !== 0)
      .sort((a, b) => a.category.name.localeCompare(b.category.name));
  }, [categories, months, transactions, entity, month, today]);

  const visibleBills = bills.filter((bill) => matchesEntity(bill.entity, entity));
  const savingsCategories = categories.filter(
    (category) => isActiveStatus(category.status) && category.kind === 'savings' && matchesEntity(category.entity, entity)
  );
  const visibleSavingsAccounts = savingsAccounts.filter((account) => matchesEntity(account.entity, entity));
  const visibleDebts = debts.filter((debt) => isActiveStatus(debt.status) && matchesEntity(debt.entity, entity));
  const visibleGoals = goals.filter(
    (goal) => isActiveStatus(goal.status) && (!goal.is_private || goal.user_id === user?.id)
  );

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
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-white">Budget</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth((value) => shiftMonth(value, -1))}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-semibold text-white min-w-[150px] text-center">{formatMonthTitle(month)}</span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((value) => shiftMonth(value, 1))}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {beforeStart && (
        <p className="text-sm text-zinc-400">The automatic budget starts on January 1, 2027. Until then these sections stay empty.</p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Entity">
        {ENTITY_FILTERS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={entity === option.id}
            onClick={() => setEntity(option.id)}
            className={cn(
              'px-3 py-2 rounded-lg text-sm font-medium min-h-[44px] transition-colors',
              entity === option.id ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
        </div>
      ) : error ? (
        <Card>
          <EmptyNote beforeStart={beforeStart} />
          <p className="text-center text-xs text-zinc-500">{error}</p>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>This month vs budget</CardTitle>
            </CardHeader>
            {spendRows.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="space-y-4">
                {spendRows.map((row) => {
                  const pct = row.budget > 0 ? Math.min((row.spent / row.budget) * 100, 100) : row.spent > 0 ? 100 : 0;
                  const ahead = viewingCurrent && row.pace > 0 && row.spent > row.pace;
                  return (
                    <div key={row.category.id}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-medium text-white truncate">{row.category.name}</span>
                        <span className={cn('text-sm font-semibold shrink-0', row.over ? 'text-red-400' : 'text-zinc-200')}>
                          {formatCurrencyDecimal(row.spent)} / {formatCurrencyDecimal(row.budget)}
                        </span>
                      </div>
                      <div className="w-full bg-zinc-700 rounded-full h-2.5">
                        <div
                          className={cn('h-2.5 rounded-full', row.over ? 'bg-red-500' : ahead ? 'bg-amber-500' : 'bg-emerald-500')}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1 text-xs text-zinc-500">
                        <span>
                          {viewingCurrent
                            ? `Pace ${formatCurrencyDecimal(row.pace)}`
                            : row.over
                              ? 'Over budget'
                              : 'Within budget'}
                        </span>
                        {row.over && <span className="text-red-400 font-medium">Over budget</span>}
                        {!row.over && ahead && <span className="text-amber-400 font-medium">Ahead of pace</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Bills due in the next 30 days</CardTitle>
            </CardHeader>
            {visibleBills.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="space-y-2">
                {visibleBills.map((bill) => (
                  <div key={bill.id} className="flex items-center justify-between gap-3 bg-zinc-800 rounded-lg p-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{bill.name}</div>
                      <div className="text-xs text-zinc-500">
                        {bill.next_due_date ? formatDate(bill.next_due_date) : 'No date'} · {bill.cadence}
                        {bill.autopay ? ' · Autopay' : ''}
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-white shrink-0">
                      {bill.amount == null ? '—' : formatCurrencyDecimal(money(bill.amount))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Savings</CardTitle>
            </CardHeader>
            {savingsCategories.length === 0 && visibleSavingsAccounts.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="space-y-3">
                {savingsCategories.map((category) => {
                  const monthRow = months.find((row) => row.category_id === category.id && isActiveStatus(row.status));
                  const txns = transactions.filter((row) => row.category_id === category.id);
                  const saved = categorySpend(txns, monthRow?.actual_amount);
                  return (
                    <div key={category.id} className="flex items-center justify-between gap-3 bg-zinc-800 rounded-lg p-3">
                      <div>
                        <div className="text-sm font-medium text-white">{category.name}</div>
                        <div className="text-xs text-zinc-500">Budget {formatCurrencyDecimal(money(monthRow?.budget_amount))}</div>
                      </div>
                      <span className="text-sm font-semibold text-emerald-400">{formatCurrencyDecimal(saved)}</span>
                    </div>
                  );
                })}
                {visibleSavingsAccounts.map((account) => (
                  <div key={account.id} className="flex items-center justify-between gap-3 bg-zinc-800 rounded-lg p-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {account.name}
                        {account.last4 ? ` · ${account.last4}` : ''}
                      </div>
                      <div className="text-xs text-zinc-500">Savings balance{account.currency ? ` · ${account.currency}` : ''}</div>
                    </div>
                    <span className="text-sm font-semibold text-white">{formatCurrencyDecimal(savingsBalances.get(account.id) ?? 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Debt payoff</CardTitle>
            </CardHeader>
            {visibleDebts.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="space-y-3">
                {visibleDebts.map((debt) => {
                  const balance = money(debt.balance);
                  const apr = money(debt.apr);
                  const payment = paymentForDebt(debt.planned_payment, debt.min_payment);
                  const usingPlanned = money(debt.planned_payment) > 0;
                  const payoff = payoffMonth(halifaxMonthStart(), balance, apr, payment);
                  const trend = snapshots
                    .filter((row) => row.debt_id === debt.id && isActiveStatus(row.status))
                    .map((row) => money(row.balance));
                  let payoffText = 'No payment set';
                  if (debt.balance == null) payoffText = 'No balance yet';
                  else if (!(balance > 0)) payoffText = 'Paid off';
                  else if (payment != null && payoff) payoffText = formatMonthTitle(payoff);
                  else if (payment != null) payoffText = 'Payment does not cover interest';
                  return (
                    <div key={debt.id} className="bg-zinc-800 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{debt.name}</div>
                          <div className="text-xs text-zinc-500">
                            {debt.lender ? `${debt.lender} · ` : ''}
                            {apr.toFixed(2)}% APR · {usingPlanned ? 'Planned' : 'Minimum'}{' '}
                            {payment == null ? '—' : formatCurrencyDecimal(payment)}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-semibold text-white">{formatCurrencyDecimal(balance)}</div>
                          <div className="text-xs text-zinc-400">{payoffText}</div>
                        </div>
                      </div>
                      {trend.length > 1 && (
                        <div className="mt-2 flex items-center justify-between gap-3">
                          <span className="text-xs text-zinc-500">Balance trend</span>
                          <Sparkline values={trend} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Net worth</CardTitle>
            </CardHeader>
            {netWorth.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={netWorth.map((row) => ({ month: String(row.month).slice(0, 7), net: money(row.net) }))}>
                    <XAxis dataKey="month" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} />
                    <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} tickFormatter={(value) => `$${Math.round(Number(value) / 1000)}k`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#18181b', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                      formatter={(value) => [formatCurrencyDecimal(Number(value)), 'Net']}
                    />
                    <Line type="monotone" dataKey="net" name="Net" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Goals</CardTitle>
            </CardHeader>
            {visibleGoals.length === 0 ? (
              <EmptyNote beforeStart={beforeStart} />
            ) : (
              <div className="space-y-4">
                {visibleGoals.map((goal) => {
                  const target = money(goal.target_amount);
                  const current = money(goal.current_amount);
                  const pct = target > 0 ? Math.min((current / target) * 100, 100) : 0;
                  return (
                    <div key={goal.id}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-medium text-white truncate">
                          {goal.title}
                          {goal.is_private ? <span className="ml-2 text-xs text-zinc-500">Private</span> : null}
                        </span>
                        <span className="text-sm text-zinc-300 shrink-0">
                          {formatCurrencyDecimal(current)} / {formatCurrencyDecimal(target)}
                        </span>
                      </div>
                      <div className="w-full bg-zinc-700 rounded-full h-2.5">
                        <div className="h-2.5 rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-xs text-zinc-500 mt-1">
                        {goal.target_date ? `Target ${formatDate(goal.target_date)}` : 'No target date'}
                        {money(goal.monthly_contribution) > 0 ? ` · ${formatCurrencyDecimal(money(goal.monthly_contribution))}/mo` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
