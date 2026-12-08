'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';

import { createClient } from '@/lib/supabase-browser';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrencyDecimal, formatDate, getToday, cn, fetchAllRows } from '@/lib/utils';
import type { Account, AccountCurrency, AccountType, AccountScope, AccountBalance } from '@/lib/types';
import { useUsdCad, convert, toCad } from '@/lib/fx';
import { ACCOUNT_TYPE_LABELS } from '@/lib/types';
import { isActiveStatus } from '@/lib/budget';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { CashView, CashViewToggle, HistoryBanner, SCOPE_COLORS, TYPE_COLORS, TrendRow, getDaysAgo, getYesterday } from './shared';

export function CashFlowTab({
  householdId,
}: {
  userId: string;
  householdId: string;
  canEdit: boolean;
}) {
  const supabase = createClient();
  const fx = useUsdCad();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [todayBalances, setTodayBalances] = useState<Record<string, number>>({});
  const [yesterdayBalances, setYesterdayBalances] = useState<Record<string, number>>({});
  const [trendRows, setTrendRows] = useState<TrendRow[]>([]);
  // Per-balance display currency override (defaults to the account's native currency)
  const [displayCcy, setDisplayCcy] = useState<Record<string, AccountCurrency>>({});
  const [cashView, setCashView] = useState<CashView>('total');

  const loadAccounts = useCallback(async () => {
    const { data } = await supabase
      .from('accounts')
      .select('*')
      .eq('household_id', householdId)
      .order('sort_order');
    if (data) setAccounts(data.filter((row: Account) => isActiveStatus(row.status)));
  }, [householdId]);

  const loadBalancesForDate = useCallback(
    async (d: string) => {
      const { data } = await supabase
        .from('account_balances')
        .select('*')
        .eq('household_id', householdId)
        .eq('date', d);
      if (data) {
        const bals: Record<string, number> = {};
        data.forEach((b: AccountBalance) => {
          bals[b.account_id] = b.balance;
        });
        return bals;
      }
      return {};
    },
    [householdId]
  );

  const loadDashboardData = useCallback(async () => {
    const today = getToday();
    const yesterday = getYesterday();
    const tBals = await loadBalancesForDate(today);
    const yBals = await loadBalancesForDate(yesterday);
    setTodayBalances(tBals);
    setYesterdayBalances(yBals);
  }, [loadBalancesForDate]);

  const loadTrendData = useCallback(async () => {
    const ninetyDaysAgo = getDaysAgo(90);
    // 90 days × all accounts can exceed Supabase's 1000-row cap — page through it
    const rows = await fetchAllRows<TrendRow>((from, to) =>
      supabase
        .from('account_balances')
        .select('*, accounts(name,currency,scope,account_type)')
        .eq('household_id', householdId)
        .gte('date', ninetyDaysAgo)
        .order('date')
        .order('id')
        .range(from, to)
    );
    setTrendRows(rows);
  }, [householdId]);

  const loadAll = useCallback(async () => {
    await loadAccounts();
    await loadDashboardData();
    await loadTrendData();
  }, [loadAccounts, loadDashboardData, loadTrendData]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ── Derived (all totals converted to CAD) ──

  const balCad = useCallback(
    (acc: Account, bals: Record<string, number>) => toCad(bals[acc.id] || 0, acc.currency, fx.rate),
    [fx.rate]
  );

  const totalTodayCad = accounts.reduce((s, a) => s + balCad(a, todayBalances), 0);

  const subtotals = useMemo(() => {
    const byScope: Record<AccountScope, number> = { business: 0, personal: 0 };
    const byType: Record<AccountType, number> = { chequing: 0, savings: 0, investments: 0, allowance: 0 };
    const byScopeType: Record<AccountScope, Record<AccountType, number>> = {
      business: { chequing: 0, savings: 0, investments: 0, allowance: 0 },
      personal: { chequing: 0, savings: 0, investments: 0, allowance: 0 },
    };
    for (const acc of accounts) {
      const v = balCad(acc, todayBalances);
      byScope[acc.scope] += v;
      byType[acc.account_type] += v;
      byScopeType[acc.scope][acc.account_type] += v;
    }
    return { byScope, byType, byScopeType };
  }, [accounts, todayBalances, balCad]);

  // Accounts shown in the balances grid / individual trends for the selected view
  const visibleAccounts = useMemo(
    () => (cashView === 'personal' || cashView === 'business' ? accounts.filter((a) => a.scope === cashView) : accounts),
    [accounts, cashView]
  );

  // Trend chart data — all values in CAD, with scope/type breakouts
  const trendData = useMemo(() => {
    const byDate: Record<
      string,
      { total: number; business: number; personal: number; chequing: number; savings: number; investments: number; allowance: number; perAccount: Record<string, number> }
    > = {};
    const activeIds = new Set(accounts.map((account) => account.id));
    for (const b of trendRows) {
      if (!activeIds.has(b.account_id)) continue;
      const meta = b.accounts;
      const cad = toCad(Number(b.balance), meta?.currency ?? 'CAD', fx.rate);
      if (!byDate[b.date]) {
        byDate[b.date] = { total: 0, business: 0, personal: 0, chequing: 0, savings: 0, investments: 0, allowance: 0, perAccount: {} };
      }
      const d = byDate[b.date];
      d.total += cad;
      d[meta?.scope ?? 'personal'] += cad;
      d[meta?.account_type ?? 'chequing'] += cad;
      d.perAccount[meta?.name ?? b.account_id] = cad;
      const stKey = `${meta?.scope ?? 'personal'}:${meta?.account_type ?? 'chequing'}`;
      d.perAccount[stKey] = (d.perAccount[stKey] ?? 0) + cad;
    }
    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, v]) => ({
        date: d,
        total: v.total,
        Business: v.business,
        Personal: v.personal,
        Chequing: v.chequing,
        Savings: v.savings,
        Investments: v.investments,
        ...v.perAccount,
      })) as (Record<string, unknown> & { date: string })[];
  }, [trendRows, fx.rate, accounts]);

  const accountNames = visibleAccounts.map((a) => a.name);

  const lineColors = [
    '#3b82f6',
    '#10b981',
    '#f59e0b',
    '#8b5cf6',
    '#ef4444',
    '#06b6d4',
    '#f97316',
    '#ec4899',
  ];

  const trendLines: { key: string; name: string; color: string }[] =
    cashView === 'personal' || cashView === 'business'
      ? [
          { key: cashView === 'personal' ? 'Personal' : 'Business', name: `${cashView === 'personal' ? 'Personal' : 'Business'} total`, color: SCOPE_COLORS[cashView] },
          { key: `${cashView}:chequing`, name: 'Chequing', color: TYPE_COLORS.chequing },
          { key: `${cashView}:savings`, name: 'Savings', color: TYPE_COLORS.savings },
          { key: `${cashView}:investments`, name: 'Investments', color: TYPE_COLORS.investments },
        ]
      : cashView === 'type'
        ? [
            { key: 'Chequing', name: 'Chequing', color: TYPE_COLORS.chequing },
            { key: 'Savings', name: 'Savings', color: TYPE_COLORS.savings },
            { key: 'Investments', name: 'Investments', color: TYPE_COLORS.investments },
          ]
        : [{ key: 'total', name: 'Total Cash', color: '#3b82f6' }];

  const fxNote = `USD→CAD ${fx.rate.toFixed(4)}${fx.isLive ? ' · live' : fx.asOf ? ` · as of ${fx.asOf}` : ' · offline default'}`;

  return (
    <div className="space-y-6">
      <HistoryBanner />

      {accounts.length === 0 && (
        <Card>
          <p className="text-center text-zinc-400 py-6">No account history yet.</p>
        </Card>
      )}

      {/* Dashboard: Account balances */}
      {accounts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2">
              <span>Account Balances</span>
              <span className="text-xs font-normal text-zinc-500">{fxNote}</span>
            </CardTitle>
          </CardHeader>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mb-4">
            {visibleAccounts.map((acc) => {
              const shown = displayCcy[acc.id] ?? acc.currency;
              const today = convert(todayBalances[acc.id] || 0, acc.currency, shown, fx.rate);
              const yesterday = convert(yesterdayBalances[acc.id] || 0, acc.currency, shown, fx.rate);
              const change = today - yesterday;
              return (
                <div key={acc.id} className="bg-zinc-800 rounded-lg p-3">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="text-xs text-zinc-400 truncate">{acc.name}</div>
                    <div className="flex rounded-md bg-zinc-900 p-0.5 shrink-0">
                      {(['CAD', 'USD'] as const).map((c) => (
                        <button
                          key={c}
                          onClick={() => setDisplayCcy((d) => ({ ...d, [acc.id]: c }))}
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors',
                            shown === c ? 'bg-blue-600 text-white' : 'text-zinc-500 hover:text-white'
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-lg font-semibold text-white">
                    {formatCurrencyDecimal(today)}
                    {shown !== acc.currency && (
                      <span className="text-[10px] font-normal text-zinc-500 ml-1">
                        ≈ from {acc.currency}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-500">
                    Yesterday: {formatCurrencyDecimal(yesterday)}
                  </div>
                  {change !== 0 && (
                    <div
                      className={cn(
                        'text-sm font-medium mt-1',
                        change > 0 ? 'text-emerald-400' : 'text-red-400'
                      )}
                    >
                      {change > 0 ? '+' : ''}
                      {formatCurrencyDecimal(change)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Total liquid cash (always CAD) */}
          <div className="bg-zinc-800 border border-blue-600/30 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div className="text-sm text-zinc-400">Total Liquid Cash (CAD)</div>
              <CashViewToggle view={cashView} onChange={setCashView} />
            </div>
            {cashView === 'total' && (
              <div className="text-3xl font-bold text-white">
                {formatCurrencyDecimal(totalTodayCad)}
              </div>
            )}
            {(cashView === 'personal' || cashView === 'business') && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">{cashView === 'personal' ? 'Personal' : 'Business'} total</div>
                  <div className="text-xl font-bold" style={{ color: SCOPE_COLORS[cashView] }}>
                    {formatCurrencyDecimal(subtotals.byScope[cashView])}
                  </div>
                </div>
                {(['chequing', 'savings', 'investments', 'allowance'] as const).map((t) => (
                  <div key={t}>
                    <div className="text-xs text-zinc-500 mb-0.5">{ACCOUNT_TYPE_LABELS[t]}</div>
                    <div className="text-xl font-bold" style={{ color: TYPE_COLORS[t] }}>
                      {formatCurrencyDecimal(subtotals.byScopeType[cashView][t])}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {cashView === 'type' && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">Chequing</div>
                  <div className="text-xl font-bold" style={{ color: TYPE_COLORS.chequing }}>
                    {formatCurrencyDecimal(subtotals.byType.chequing)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">Savings</div>
                  <div className="text-xl font-bold" style={{ color: TYPE_COLORS.savings }}>
                    {formatCurrencyDecimal(subtotals.byType.savings)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">Investments</div>
                  <div className="text-xl font-bold" style={{ color: TYPE_COLORS.investments }}>
                    {formatCurrencyDecimal(subtotals.byType.investments)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">Allowance</div>
                  <div className="text-xl font-bold" style={{ color: TYPE_COLORS.allowance }}>
                    {formatCurrencyDecimal(subtotals.byType.allowance)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">Total</div>
                  <div className="text-xl font-bold text-white">
                    {formatCurrencyDecimal(totalTodayCad)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Total Cash Trend */}
      {trendData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2">
              <span>Total Cash Trend (Last 90 Days, CAD)</span>
              <CashViewToggle view={cashView} onChange={setCashView} />
            </CardTitle>
          </CardHeader>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#a1a1aa', fontSize: 10 }}
                  axisLine={{ stroke: '#3f3f46' }}
                  tickLine={false}
                  tickFormatter={(v) => v.slice(5)}
                />
                <YAxis
                  tick={{ fill: '#a1a1aa', fontSize: 12 }}
                  axisLine={{ stroke: '#3f3f46' }}
                  tickLine={false}
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#fff',
                  }}
                  formatter={(value) => [formatCurrencyDecimal(Number(value))]}
                  labelFormatter={(label) => formatDate(String(label))}
                />
                {trendLines.length > 1 && <Legend wrapperStyle={{ color: '#a1a1aa', fontSize: 12 }} />}
                {trendLines.map((l) => (
                  <Line
                    key={l.key}
                    type="monotone"
                    dataKey={l.key}
                    name={l.name}
                    stroke={l.color}
                    strokeWidth={2}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Individual Account Trends */}
      {trendData.length > 1 && accountNames.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Individual Account Trends (Last 90 Days, CAD)</CardTitle>
          </CardHeader>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#a1a1aa', fontSize: 10 }}
                  axisLine={{ stroke: '#3f3f46' }}
                  tickLine={false}
                  tickFormatter={(v) => v.slice(5)}
                />
                <YAxis
                  tick={{ fill: '#a1a1aa', fontSize: 12 }}
                  axisLine={{ stroke: '#3f3f46' }}
                  tickLine={false}
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#fff',
                  }}
                  formatter={(value) => [formatCurrencyDecimal(Number(value))]}
                  labelFormatter={(label) => formatDate(String(label))}
                />
                <Legend wrapperStyle={{ color: '#a1a1aa', fontSize: 12 }} />
                {accountNames.map((name, i) => (
                  <Line
                    key={name}
                    type="monotone"
                    dataKey={name}
                    stroke={lineColors[i % lineColors.length]}
                    strokeWidth={1.5}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}
