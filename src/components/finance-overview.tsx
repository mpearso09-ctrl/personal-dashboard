'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, getToday, getWeekStart, shiftDate, cn, fetchAllRows } from '@/lib/utils';
import type {
  BudgetCategory,
  BudgetDailyEntry,
  Account,
  AccountScope,
  AccountType,
  AccountBalance,
  NetWorthItem,
  NetWorthEntry,
  IncomeCategory,
  IncomeDailyEntry,
} from '@/lib/types';
import { useUsdCad, toCad } from '@/lib/fx';
import { isActiveStatus } from '@/lib/budget';
import {
  BarChart, Bar, PieChart, Pie, Cell, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid,
} from 'recharts';
import {
  DollarSign, Wallet, Landmark, TrendingDown, TrendingUp,
  BarChart3, ArrowUpRight, ArrowDownRight, Receipt, PiggyBank,
} from 'lucide-react';

// ─── Constants ───────────────────────────────────────────────────────────────────

const TIME_RANGES = [
  { label: 'Last 2 Months', value: '2m' },
  { label: 'Last 3 Months', value: '3m' },
  { label: 'Last 6 Months', value: '6m' },
  { label: 'Year to Date', value: 'ytd' },
  { label: 'All Time', value: 'all' },
] as const;

const GRANULARITIES = ['Monthly', 'Weekly'] as const;

const CHART_VIEWS = [
  { label: 'Income vs Spending', value: 'income_vs_spending' },
  { label: 'Spending by Category', value: 'spending_pie' },
  { label: 'Net Worth Over Time', value: 'net_worth' },
  { label: 'Cash Flow Trend', value: 'cash_flow' },
  { label: 'Individual Account Balances', value: 'account_balances' },
  { label: 'Debt Paydown', value: 'debt_paydown' },
  { label: 'Savings Growth', value: 'savings_growth' },
] as const;

type TimeRange = (typeof TIME_RANGES)[number]['value'];
type Granularity = (typeof GRANULARITIES)[number];
type ChartView = (typeof CHART_VIEWS)[number]['value'];

const CATEGORY_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
];

const ACCOUNT_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16',
];

const CASH_VIEWS = [
  { label: 'Total', value: 'total' },
  { label: 'Personal', value: 'personal' },
  { label: 'Business', value: 'business' },
  { label: 'By Type', value: 'type' },
] as const;
type CashView = (typeof CASH_VIEWS)[number]['value'];

const SCOPE_LABELS: Record<AccountScope, string> = { business: 'Business', personal: 'Personal' };
const TYPE_LABELS: Record<AccountType, string> = {
  chequing: 'Chequing',
  savings: 'Savings',
  investments: 'Investments',
  allowance: 'Allowance',
};

// Account Balances groups, in the order Mike reads them. Business scope wins over type.
type BalanceGroup = 'savings' | 'investments' | 'personal' | 'allowance' | 'business';
const BALANCE_GROUPS: { key: BalanceGroup; label: string; hint: string; color: string }[] = [
  { key: 'savings', label: 'Cash Savings', hint: 'TD CAD, TD USD (converted to CAD) and Short Savings', color: '#10b981' },
  { key: 'investments', label: 'Investments', hint: 'iTrade and Kraken', color: '#8b5cf6' },
  { key: 'personal', label: 'Personal Chequing', hint: 'Main Chequing — household transactions', color: '#3b82f6' },
  { key: 'allowance', label: 'Allowances', hint: "Mike's and Melissa's individual allowance accounts", color: '#f472b6' },
  { key: 'business', label: 'Business', hint: 'MMP and Frameworks chequing — kept separate', color: '#f59e0b' },
];
function balanceGroupOf(a: { scope: AccountScope; account_type: AccountType }): BalanceGroup {
  if (a.scope === 'business') return 'business';
  if (a.account_type === 'investments') return 'investments';
  if (a.account_type === 'allowance') return 'allowance';
  if (a.account_type === 'savings') return 'savings';
  return 'personal';
}

// ─── Helpers ─────────────────────────────────────────────────────────────────────

function getStartDate(range: TimeRange): string {
  const now = new Date();
  switch (range) {
    case '2m': now.setMonth(now.getMonth() - 2); break;
    case '3m': now.setMonth(now.getMonth() - 3); break;
    case '6m': now.setMonth(now.getMonth() - 6); break;
    case 'ytd': return `${now.getFullYear()}-01-01`;
    case 'all': return '2020-01-01';
  }
  return now.toISOString().split('T')[0];
}

function getWeekLabel(date: string): string {
  const d = new Date(date + 'T00:00:00');
  return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

function getMonthLabel(date: string): string {
  const d = new Date(date + 'T00:00:00');
  return d.toLocaleDateString('en-CA', { month: 'short', year: '2-digit' });
}

function getMondayOfWeek(date: string): string {
  const d = new Date(date + 'T00:00:00');
  const day = d.getDay();
  d.setDate(d.getDate() - ((day + 6) % 7));
  return d.toISOString().split('T')[0];
}

function getMonthKey(date: string): string {
  return date.slice(0, 7);
}

function getMonthStart(): string {
  const today = getToday();
  return today.slice(0, 7) + '-01';
}

function getYesterday(): string {
  return shiftDate(getToday(), -1);
}

// ─── Component ───────────────────────────────────────────────────────────────────

export default function FinanceOverview({ householdId }: { householdId: string }) {
  const supabase = createClient();
  const fx = useUsdCad();

  // State
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [budgetEntries, setBudgetEntries] = useState<BudgetDailyEntry[]>([]);
  const [incomeCategories, setIncomeCategories] = useState<IncomeCategory[]>([]);
  const [incomeEntries, setIncomeEntries] = useState<IncomeDailyEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<AccountBalance[]>([]);
  const [allBalances, setAllBalances] = useState<AccountBalance[]>([]);
  const [nwItems, setNwItems] = useState<NetWorthItem[]>([]);
  const [nwEntries, setNwEntries] = useState<NetWorthEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [timeRange, setTimeRange] = useState<TimeRange>('2m');
  const [granularity, setGranularity] = useState<Granularity>('Monthly');
  const [chartView, setChartView] = useState<ChartView>('income_vs_spending');
  const [cashView, setCashView] = useState<CashView>('personal');

  // account_id → account (for currency/scope/type lookups)
  const accountById = useMemo(() => {
    const map: Record<string, Account> = {};
    for (const a of accounts) map[a.id] = a;
    return map;
  }, [accounts]);

  // Convert a raw stored balance to CAD based on its account's native currency
  const rawToCad = useCallback(
    (accountId: string, balance: number) =>
      toCad(balance, accountById[accountId]?.currency ?? 'CAD', fx.rate),
    [accountById, fx.rate]
  );

  const startDate = getStartDate(timeRange);
  const today = getToday();
  const monthStart = getMonthStart();
  const yesterday = getYesterday();

  const loadData = useCallback(async () => {
    const [
      catRes, budgetRes, incCatRes, incRes,
      accRes, balRows, allBalRows, nwItemRes, nwEntryRes,
    ] = await Promise.all([
      supabase.from('budget_categories').select('*').eq('household_id', householdId).order('sort_order'),
      supabase.from('budget_daily').select('*').eq('household_id', householdId).order('date'),
      supabase.from('income_categories').select('*').eq('household_id', householdId).order('sort_order'),
      supabase.from('income_daily').select('*').eq('household_id', householdId).order('date'),
      supabase.from('accounts').select('*').eq('household_id', householdId).order('sort_order'),
      // account_balances can exceed Supabase's 1000-row cap — page through it
      fetchAllRows<AccountBalance>((from, to) =>
        supabase.from('account_balances').select('*').eq('household_id', householdId).gte('date', startDate).lte('date', today).order('date').order('id').range(from, to)
      ),
      fetchAllRows<AccountBalance>((from, to) =>
        supabase.from('account_balances').select('*').eq('household_id', householdId).order('date').order('id').range(from, to)
      ),
      supabase.from('net_worth_items').select('*').eq('household_id', householdId).order('sort_order'),
      supabase.from('net_worth_entries').select('*').eq('household_id', householdId).order('month'),
    ]);

    setCategories((catRes.data ?? []).filter((row) => isActiveStatus(row.status)));
    setBudgetEntries(budgetRes.data ?? []);
    setIncomeCategories(incCatRes.data ?? []);
    setIncomeEntries(incRes.data ?? []);
    setAccounts((accRes.data ?? []).filter((row) => isActiveStatus(row.status)));
    setBalances(balRows);
    setAllBalances(allBalRows);
    setNwItems((nwItemRes.data ?? []).filter((row) => isActiveStatus(row.status)));
    setNwEntries(nwEntryRes.data ?? []);
    setLoading(false);
  }, [householdId, startDate, today]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── View scoping: Personal / Business filters categories, entries and accounts; Total / By Type = everything ──
  const scopeFilter: AccountScope | null = cashView === 'personal' || cashView === 'business' ? cashView : null;
  const categoriesV = useMemo(() => categories.filter((c) => !scopeFilter || (c.scope ?? 'personal') === scopeFilter), [categories, scopeFilter]);
  const budgetEntriesV = useMemo(() => { const ids = new Set(categoriesV.map((c) => c.id)); return budgetEntries.filter((e) => ids.has(e.category_id)); }, [budgetEntries, categoriesV]);
  const incomeEntriesV = useMemo(() => { const ids = new Set(incomeCategories.filter((c) => !scopeFilter || (c.scope ?? 'personal') === scopeFilter).map((c) => c.id)); return incomeEntries.filter((e) => ids.has(e.category_id)); }, [incomeEntries, incomeCategories, scopeFilter]);
  const scopedAccountIds = useMemo(() => new Set(accounts.filter((a) => !scopeFilter || (a.scope ?? 'personal') === scopeFilter).map((a) => a.id)), [accounts, scopeFilter]);
  const balancesV = useMemo(() => balances.filter((b) => scopedAccountIds.has(b.account_id)), [balances, scopedAccountIds]);
  const scopeLabel = scopeFilter ? SCOPE_LABELS[scopeFilter] : 'All';

  // ── Derived: Summary Card Values ──

  const monthlySpending = useMemo(() => {
    return budgetEntriesV
      .filter((e) => e.date >= monthStart && e.date <= today)
      .reduce((s, e) => s + Number(e.amount), 0);
  }, [budgetEntriesV, monthStart, today]);

  const monthlyBudget = useMemo(() => {
    return categoriesV.reduce((s, c) => s + c.monthly_amount, 0);
  }, [categoriesV]);

  const budgetVariance = monthlyBudget - monthlySpending;

  const monthlyIncome = useMemo(() => {
    return incomeEntriesV
      .filter((e) => e.date >= monthStart && e.date <= today)
      .reduce((s, e) => s + Number(e.amount), 0);
  }, [incomeEntriesV, monthStart, today]);

  const surplusDeficit = monthlyIncome - monthlySpending;

  const latestNetWorth = useMemo(() => {
    if (nwEntries.length === 0) return { assets: 0, liabilities: 0, net: 0 };
    const months = [...new Set(nwEntries.map((e) => e.month))].sort();
    const latestMonth = months[months.length - 1];
    const latest = nwEntries.filter((e) => e.month === latestMonth);
    const assets = latest
      .filter((e) => nwItems.find((i) => i.id === e.item_id)?.type === 'asset')
      .reduce((s, e) => s + Number(e.value), 0);
    const liabilities = latest
      .filter((e) => nwItems.find((i) => i.id === e.item_id)?.type === 'liability')
      .reduce((s, e) => s + Number(e.value), 0);
    return { assets, liabilities, net: assets - liabilities };
  }, [nwEntries, nwItems]);

  // Latest balance per account (from ALL balances, not time-filtered)
  const latestBalanceByAccount = useMemo(() => {
    const latest: Record<string, { balance: number; date: string }> = {};
    for (const b of allBalances) {
      if (!latest[b.account_id] || b.date >= latest[b.account_id].date) {
        latest[b.account_id] = { balance: Number(b.balance), date: b.date };
      }
    }
    return latest;
  }, [allBalances]);

  // Total cash in CAD (USD balances converted at the live rate)
  const totalCash = useMemo(() => {
    return Object.entries(latestBalanceByAccount).reduce(
      (s, [accId, v]) => s + rawToCad(accId, v.balance),
      0
    );
  }, [latestBalanceByAccount, rawToCad]);

  // CAD subtotals by scope and account type
  const cashSubtotals = useMemo(() => {
    const byScope: Record<AccountScope, number> = { business: 0, personal: 0 };
    const byType: Record<AccountType, number> = { chequing: 0, savings: 0, investments: 0, allowance: 0 };
    for (const acc of accounts) {
      const v = rawToCad(acc.id, latestBalanceByAccount[acc.id]?.balance ?? 0);
      byScope[acc.scope ?? 'personal'] += v;
      byType[acc.account_type ?? 'chequing'] += v;
    }
    return { byScope, byType };
  }, [accounts, latestBalanceByAccount, rawToCad]);

  // Yesterday's balance per account for daily change
  const yesterdayBalanceByAccount = useMemo(() => {
    const yBal: Record<string, number> = {};
    for (const b of allBalances) {
      if (b.date <= yesterday) {
        yBal[b.account_id] = Number(b.balance);
      }
    }
    return yBal;
  }, [allBalances, yesterday]);

  // Account balances list for display (CAD-converted)
  const accountBalancesList = useMemo(() => {
    return accounts.map((acc) => {
      const latest = latestBalanceByAccount[acc.id];
      const balance = rawToCad(acc.id, latest?.balance ?? 0);
      const yBalRaw = yesterdayBalanceByAccount[acc.id];
      const dailyChange = yBalRaw !== undefined ? balance - rawToCad(acc.id, yBalRaw) : null;
      return {
        id: acc.id,
        name: acc.name,
        balance,
        dailyChange,
        currency: acc.currency ?? 'CAD',
        scope: (acc.scope ?? 'personal') as AccountScope,
        account_type: (acc.account_type ?? 'chequing') as AccountType,
      };
    });
  }, [accounts, latestBalanceByAccount, yesterdayBalanceByAccount, rawToCad]);

  // Account Balances grouped Savings / Investments / Personal / Allowances / Business
  const balanceGroups = useMemo(() => {
    return BALANCE_GROUPS.map((g) => {
      const rows = accountBalancesList.filter((a) => balanceGroupOf(a) === g.key);
      return { ...g, rows, subtotal: rows.reduce((s, r) => s + r.balance, 0) };
    }).filter((g) => g.rows.length > 0);
  }, [accountBalancesList]);
  const [balanceHelp, setBalanceHelp] = useState(false);

  // Category color map
  const catColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c, i) => { map[c.id] = CATEGORY_COLORS[i % CATEGORY_COLORS.length]; });
    return map;
  }, [categories]);

  // ── Chart Data Builders ──

  const incomeVsSpendingData = useMemo(() => {
    const groupKey = granularity === 'Weekly' ? getMondayOfWeek : (d: string) => d.slice(0, 7) + '-01';
    const labelFn = granularity === 'Weekly' ? getWeekLabel : getMonthLabel;

    const spendGroups: Record<string, number> = {};
    for (const e of budgetEntriesV.filter((e) => e.date >= startDate && e.date <= today)) {
      const key = groupKey(e.date);
      spendGroups[key] = (spendGroups[key] || 0) + Number(e.amount);
    }

    const incomeGroups: Record<string, number> = {};
    for (const e of incomeEntriesV.filter((e) => e.date >= startDate && e.date <= today)) {
      const key = groupKey(e.date);
      incomeGroups[key] = (incomeGroups[key] || 0) + Number(e.amount);
    }

    const allKeys = [...new Set([...Object.keys(spendGroups), ...Object.keys(incomeGroups)])].sort();
    return allKeys.map((key) => ({
      period: labelFn(key),
      Income: Math.round(incomeGroups[key] || 0),
      Spending: Math.round(spendGroups[key] || 0),
    }));
  }, [budgetEntriesV, incomeEntriesV, granularity, startDate, today]);

  const spendingPieData = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const e of budgetEntriesV.filter((e) => e.date >= startDate && e.date <= today)) {
      totals[e.category_id] = (totals[e.category_id] || 0) + Number(e.amount);
    }
    return categories
      .map((c) => ({ name: c.name, value: Math.round(totals[c.id] || 0), fill: catColorMap[c.id] }))
      .filter((d) => d.value > 0);
  }, [budgetEntriesV, categories, catColorMap, startDate, today]);

  const netWorthChartData = useMemo(() => {
    const months = [...new Set(nwEntries.map((e) => e.month))].sort();
    return months.map((m) => {
      const monthEntries = nwEntries.filter((e) => e.month === m);
      const assets = monthEntries
        .filter((e) => nwItems.find((i) => i.id === e.item_id)?.type === 'asset')
        .reduce((s, e) => s + Number(e.value), 0);
      const liabilities = monthEntries
        .filter((e) => nwItems.find((i) => i.id === e.item_id)?.type === 'liability')
        .reduce((s, e) => s + Number(e.value), 0);
      return { period: getMonthLabel(m), assets, liabilities, netWorth: assets - liabilities };
    });
  }, [nwEntries, nwItems]);

  const cashFlowChartData = useMemo(() => {
    const groupKey = granularity === 'Weekly' ? getMondayOfWeek : (d: string) => d.slice(0, 7) + '-01';
    const labelFn = granularity === 'Weekly' ? getWeekLabel : getMonthLabel;
    const groups: Record<string, Record<string, number>> = {};

    for (const b of balancesV) {
      const key = groupKey(b.date);
      if (!groups[key]) groups[key] = {};
      groups[key][b.account_id] = rawToCad(b.account_id, Number(b.balance));
    }

    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, accBals]) => ({
        period: labelFn(key),
        total: Object.values(accBals).reduce((s, v) => s + v, 0),
      }));
  }, [balancesV, granularity, rawToCad]);

  const accountBalancesChartData = useMemo(() => {
    const groupKey = granularity === 'Weekly' ? getMondayOfWeek : (d: string) => d.slice(0, 7) + '-01';
    const labelFn = granularity === 'Weekly' ? getWeekLabel : getMonthLabel;
    const groups: Record<string, Record<string, number>> = {};

    for (const b of balancesV) {
      const key = groupKey(b.date);
      if (!groups[key]) groups[key] = {};
      const accName = accounts.find((a) => a.id === b.account_id)?.name ?? b.account_id;
      groups[key][accName] = rawToCad(b.account_id, Number(b.balance));
    }

    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, accBals]) => ({ period: labelFn(key), ...accBals }));
  }, [balancesV, accounts, granularity, rawToCad]);

  const debtPaydownData = useMemo(() => {
    const liabilityItems = nwItems.filter((i) => i.type === 'liability');
    const months = [...new Set(nwEntries.map((e) => e.month))].sort();
    return months.map((m) => {
      const row: Record<string, string | number> = { period: getMonthLabel(m) };
      for (const item of liabilityItems) {
        const entry = nwEntries.find((e) => e.item_id === item.id && e.month === m);
        row[item.name] = entry ? Number(entry.value) : 0;
      }
      return row;
    });
  }, [nwEntries, nwItems]);

  const savingsGrowthData = useMemo(() => {
    // Savings/investments accounts by their configured type
    const savingsAccounts = accounts.filter(
      (a) => a.account_type === 'savings' || a.account_type === 'investments'
    );

    if (savingsAccounts.length === 0) {
      // Fallback to asset net worth items
      const assetItems = nwItems.filter((i) => i.type === 'asset');
      const months = [...new Set(nwEntries.map((e) => e.month))].sort();
      return months.map((m) => {
        const row: Record<string, string | number> = { period: getMonthLabel(m) };
        for (const item of assetItems) {
          const entry = nwEntries.find((e) => e.item_id === item.id && e.month === m);
          row[item.name] = entry ? Number(entry.value) : 0;
        }
        return row;
      });
    }

    const groupKey = granularity === 'Weekly' ? getMondayOfWeek : (d: string) => d.slice(0, 7) + '-01';
    const labelFn = granularity === 'Weekly' ? getWeekLabel : getMonthLabel;
    const groups: Record<string, Record<string, number>> = {};

    for (const b of balances) {
      const acc = savingsAccounts.find((a) => a.id === b.account_id);
      if (!acc) continue;
      const key = groupKey(b.date);
      if (!groups[key]) groups[key] = {};
      groups[key][acc.name] = rawToCad(b.account_id, Number(b.balance));
    }

    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, accBals]) => ({ period: labelFn(key), ...accBals }));
  }, [balances, accounts, nwItems, nwEntries, granularity, rawToCad]);

  // Budget vs actual summary table
  const budgetSummary = useMemo(() => {
    return categoriesV.map((cat) => {
      const spent = budgetEntriesV
        .filter((e) => e.category_id === cat.id && e.date >= monthStart && e.date <= today)
        .reduce((s, e) => s + Number(e.amount), 0);
      const budget = cat.monthly_amount;
      const variance = budget - spent;
      const pctUsed = budget > 0 ? (spent / budget) * 100 : 0;
      return { name: cat.name, spent, budget, variance, pctUsed, color: catColorMap[cat.id] };
    });
  }, [categoriesV, budgetEntriesV, monthStart, today, catColorMap]);

  // Savings accounts for chart
  const savingsAccountNames = useMemo(() => {
    return accounts.filter(
      (a) => a.account_type === 'savings' || a.account_type === 'investments'
    );
  }, [accounts]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="text-zinc-400">Loading overview...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Summary Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <SummaryCard
          icon={<Receipt size={16} />}
          label="Monthly Spending"
          value={formatCurrency(monthlySpending)}
          valueColor="text-white"
          subtitle={`${new Date(monthStart + 'T00:00:00').toLocaleDateString('en-CA', { month: 'long' })} · ${scopeLabel}`}
        />
        <SummaryCard
          icon={<DollarSign size={16} />}
          label="Monthly Budget"
          value={formatCurrency(monthlyBudget)}
          valueColor="text-white"
          subtitle={
            budgetVariance >= 0
              ? `${formatCurrency(budgetVariance)} remaining`
              : `${formatCurrency(Math.abs(budgetVariance))} over budget`
          }
          subtitleColor={budgetVariance >= 0 ? 'text-emerald-400' : 'text-red-400'}
        />
        <SummaryCard
          icon={<TrendingUp size={16} />}
          label="Monthly Income"
          value={formatCurrency(monthlyIncome)}
          valueColor="text-white"
          subtitle={`${new Date(monthStart + 'T00:00:00').toLocaleDateString('en-CA', { month: 'long' })} · ${scopeLabel}`}
        />
        <SummaryCard
          icon={surplusDeficit >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          label="Surplus / Deficit"
          value={formatCurrency(Math.abs(surplusDeficit))}
          valueColor={surplusDeficit >= 0 ? 'text-emerald-400' : 'text-red-400'}
          subtitle={surplusDeficit >= 0 ? 'surplus this month' : 'deficit this month'}
        />
        <SummaryCard
          icon={<Landmark size={16} />}
          label="Net Worth"
          value={formatCurrency(latestNetWorth.net)}
          valueColor={latestNetWorth.net >= 0 ? 'text-emerald-400' : 'text-red-400'}
          subtitle={`${formatCurrency(latestNetWorth.assets)} assets`}
        />
        <SummaryCard
          icon={<Wallet size={16} />}
          label="Total Cash (CAD)"
          value={formatCurrency(totalCash)}
          valueColor="text-white"
          subtitle={`${accounts.length} accounts · USD→CAD ${fx.rate.toFixed(4)}${fx.isLive ? '' : ' (offline)'}`}
        />
      </div>

      {/* ── Account Balances Section ── */}
      {accountBalancesList.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <div className="flex items-center gap-2">
                <Wallet size={18} className="text-blue-400" />
                Account Balances (CAD)
                <button
                  onClick={() => setBalanceHelp((v) => !v)}
                  aria-label="How these balances are grouped"
                  className="h-5 w-5 rounded-full border border-zinc-600 text-[11px] font-bold text-zinc-400 hover:text-white hover:border-zinc-400"
                >
                  ?
                </button>
              </div>
              <span className="text-lg font-bold text-white tabular-nums">{formatCurrency(totalCash)}</span>
            </CardTitle>
          </CardHeader>
          {balanceHelp && (
            <div className="mb-4 rounded-lg bg-zinc-800/60 p-3 text-xs text-zinc-300 space-y-1">
              <p className="font-semibold text-white">How this works</p>
              {BALANCE_GROUPS.map((g) => (
                <p key={g.key}><span className="font-medium" style={{ color: g.color }}>{g.label}:</span> {g.hint}</p>
              ))}
              <p>USD balances are converted to CAD at today&apos;s rate. Balances come from the daily entries on the Cash Flow tab.</p>
              <p>To move an account into a different group, change its type or Personal/Business setting under Cash Flow → Manage Accounts.</p>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
            {balanceGroups.map((g) => (
              <div key={g.key} className="rounded-lg bg-zinc-800/60 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: g.color }}>{g.label}</div>
                <div className="text-lg font-bold text-white tabular-nums">{formatCurrency(g.subtotal)}</div>
              </div>
            ))}
          </div>
          <div className="space-y-4">
            {balanceGroups.map((g) => (
              <div key={g.key}>
                <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-800/60 rounded-lg mb-1">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: g.color }}>{g.label}</span>
                  <span className="text-sm font-bold text-white tabular-nums">{formatCurrency(g.subtotal)}</span>
                </div>
                <AccountRows rows={g.rows} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── Charts Section ── */}
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4 border-b border-zinc-800">
          <div className="flex bg-zinc-800 rounded-lg p-0.5">
            {CASH_VIEWS.map((v) => (
              <button key={v.value} onClick={() => setCashView(v.value)} className={cn('px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors', cashView === v.value ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white')}>{v.label}</button>
            ))}
          </div>
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as TimeRange)}
            className="px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-white min-h-[44px]"
          >
            {TIME_RANGES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>

          <div className="flex bg-zinc-800 rounded-lg p-0.5">
            {GRANULARITIES.map((g) => (
              <button
                key={g}
                onClick={() => setGranularity(g)}
                className={cn(
                  'px-3 py-2.5 rounded-md text-sm font-medium transition-colors min-h-[44px]',
                  granularity === g ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                )}
              >
                {g}
              </button>
            ))}
          </div>

          <select
            value={chartView}
            onChange={(e) => setChartView(e.target.value as ChartView)}
            className="px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-white flex-1 min-w-[200px] min-h-[44px]"
          >
            {CHART_VIEWS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div className="p-4">
          <div className="h-80">
            {chartView === 'income_vs_spending' && (
              <IncomeVsSpendingChart data={incomeVsSpendingData} />
            )}
            {chartView === 'spending_pie' && (
              <SpendingPieChart data={spendingPieData} />
            )}
            {chartView === 'net_worth' && (
              <NetWorthChart data={netWorthChartData} />
            )}
            {chartView === 'cash_flow' && (
              <CashFlowChart data={cashFlowChartData} />
            )}
            {chartView === 'account_balances' && (
              <AccountBalancesChart data={accountBalancesChartData} accounts={accounts.filter((a) => scopedAccountIds.has(a.id))} />
            )}
            {chartView === 'debt_paydown' && (
              <DebtPaydownChart data={debtPaydownData} items={nwItems.filter((i) => i.type === 'liability')} />
            )}
            {chartView === 'savings_growth' && (
              <SavingsGrowthChart
                data={savingsGrowthData}
                accounts={savingsAccountNames}
                items={nwItems.filter((i) => i.type === 'asset')}
              />
            )}
          </div>
        </div>
      </Card>

      {/* ── Budget vs Actual Table ── */}
      {budgetSummary.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 size={18} className="text-blue-400" />
              Budget vs Actual (This Month)
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left text-zinc-400 font-medium py-2 px-3">Category</th>
                  <th className="text-right text-zinc-400 font-medium py-2 px-3">Monthly Budget</th>
                  <th className="text-right text-zinc-400 font-medium py-2 px-3">MTD Actual</th>
                  <th className="text-right text-zinc-400 font-medium py-2 px-3">Variance</th>
                  <th className="text-right text-zinc-400 font-medium py-2 px-3">% Used</th>
                  <th className="text-left text-zinc-400 font-medium py-2 px-3 w-36"></th>
                </tr>
              </thead>
              <tbody>
                {budgetSummary.map((row) => {
                  const barPct = Math.min(row.pctUsed, 100);
                  const over = row.pctUsed > 100;
                  const nearLimit = row.pctUsed >= 90 && row.pctUsed <= 100;
                  const barColor = over ? 'bg-red-500' : nearLimit ? 'bg-amber-500' : 'bg-emerald-500';
                  const pctColor = over ? 'text-red-400' : nearLimit ? 'text-amber-400' : 'text-emerald-400';

                  return (
                    <tr key={row.name} className="border-b border-zinc-800/50">
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                          <span className="text-white">{row.name}</span>
                        </div>
                      </td>
                      <td className="text-right py-2.5 px-3 text-zinc-400 tabular-nums">
                        {formatCurrency(row.budget)}
                      </td>
                      <td className={cn('text-right py-2.5 px-3 font-medium tabular-nums', over ? 'text-red-400' : 'text-white')}>
                        {formatCurrency(row.spent)}
                      </td>
                      <td className={cn('text-right py-2.5 px-3 font-medium tabular-nums', row.variance >= 0 ? 'text-emerald-400' : 'text-red-400')}>
                        {row.variance >= 0 ? '+' : ''}{formatCurrency(row.variance)}
                      </td>
                      <td className={cn('text-right py-2.5 px-3 font-medium tabular-nums', pctColor)}>
                        {Math.round(row.pctUsed)}%
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={cn('h-full rounded-full transition-all', barColor)}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                <tr className="font-medium">
                  <td className="py-2.5 px-3 text-zinc-300">Total</td>
                  <td className="text-right py-2.5 px-3 text-zinc-300 tabular-nums">
                    {formatCurrency(budgetSummary.reduce((s, r) => s + r.budget, 0))}
                  </td>
                  <td className={cn(
                    'text-right py-2.5 px-3 tabular-nums',
                    budgetSummary.reduce((s, r) => s + r.spent, 0) > budgetSummary.reduce((s, r) => s + r.budget, 0)
                      ? 'text-red-400'
                      : 'text-white'
                  )}>
                    {formatCurrency(budgetSummary.reduce((s, r) => s + r.spent, 0))}
                  </td>
                  <td className={cn(
                    'text-right py-2.5 px-3 tabular-nums',
                    budgetSummary.reduce((s, r) => s + r.variance, 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  )}>
                    {(() => {
                      const v = budgetSummary.reduce((s, r) => s + r.variance, 0);
                      return `${v >= 0 ? '+' : ''}${formatCurrency(v)}`;
                    })()}
                  </td>
                  <td className="text-right py-2.5 px-3 text-zinc-300 tabular-nums">
                    {(() => {
                      const totalBudget = budgetSummary.reduce((s, r) => s + r.budget, 0);
                      const totalSpent = budgetSummary.reduce((s, r) => s + r.spent, 0);
                      return totalBudget > 0 ? `${Math.round((totalSpent / totalBudget) * 100)}%` : '0%';
                    })()}
                  </td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── Account Rows ──────────────────────────────────────────────────────────────────

function AccountRows({
  rows,
}: {
  rows: { id: string; name: string; balance: number; dailyChange: number | null; currency: string }[];
}) {
  return (
    <div className="space-y-1">
      {rows.map((acc) => (
        <div
          key={acc.id}
          className="flex items-center justify-between py-2.5 px-3 rounded-lg hover:bg-zinc-800/50 transition-colors"
        >
          <span className="text-sm text-white">
            {acc.name}
            {acc.currency === 'USD' && (
              <span className="ml-1.5 text-[10px] font-medium text-amber-400/80 bg-amber-400/10 px-1.5 py-0.5 rounded">
                USD
              </span>
            )}
          </span>
          <div className="flex items-center gap-3">
            {acc.dailyChange !== null && acc.dailyChange !== 0 && (
              <span
                className={cn(
                  'flex items-center gap-0.5 text-xs font-medium',
                  acc.dailyChange > 0 ? 'text-emerald-400' : 'text-red-400'
                )}
              >
                {acc.dailyChange > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                {formatCurrency(Math.abs(acc.dailyChange))}
              </span>
            )}
            <span className="text-sm font-medium text-zinc-300 tabular-nums text-right">
              {formatCurrency(acc.balance)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Summary Card ──────────────────────────────────────────────────────────────────

function SummaryCard({
  icon,
  label,
  value,
  valueColor = 'text-white',
  subtitle,
  subtitleColor = 'text-zinc-500',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueColor?: string;
  subtitle: string;
  subtitleColor?: string;
}) {
  return (
    <button className="text-left w-full">
      <Card className="p-4 hover:border-blue-500/50 transition-colors cursor-pointer">
        <div className="flex items-center gap-2 text-zinc-400 mb-1">
          {icon}
          <span className="text-xs">{label}</span>
        </div>
        <p className={cn('text-xl font-bold', valueColor)}>{value}</p>
        <p className={cn('text-xs mt-1', subtitleColor)}>{subtitle}</p>
      </Card>
    </button>
  );
}

// ─── Chart Components ────────────────────────────────────────────────────────────────

const TOOLTIP_STYLE = {
  backgroundColor: '#18181b',
  border: '1px solid #27272a',
  borderRadius: '8px',
  color: '#fff',
};
const AXIS_STYLE = { fill: '#a1a1aa', fontSize: 11 };

function IncomeVsSpendingChart({ data }: { data: { period: string; Income: number; Spending: number }[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={4}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Income" fill="#10b981" radius={[3, 3, 0, 0]} />
        <Bar dataKey="Spending" fill="#ef4444" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function SpendingPieChart({ data }: { data: { name: string; value: number; fill: string }[] }) {
  if (data.length === 0) return <EmptyChart />;
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={110}
          label={({ name, value }) => `${name}: ${((value / total) * 100).toFixed(0)}%`}
        >
          {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
        </Pie>
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function NetWorthChart({ data }: { data: { period: string; assets: number; liabilities: number; netWorth: number }[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="assets" name="Assets" stroke="#10b981" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="liabilities" name="Liabilities" stroke="#ef4444" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="netWorth" name="Net Worth" stroke="#3b82f6" strokeWidth={2.5} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function CashFlowChart({ data }: { data: { period: string; total: number }[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v)), 'Total Cash']} />
        <Line type="monotone" dataKey="total" stroke="#3b82f6" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function AccountBalancesChart({ data, accounts }: { data: Record<string, string | number>[]; accounts: Account[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {accounts.map((acc, i) => (
          <Line
            key={acc.id}
            type="monotone"
            dataKey={acc.name}
            stroke={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]}
            strokeWidth={1.5}
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function DebtPaydownChart({ data, items }: { data: Record<string, string | number>[]; items: NetWorthItem[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {items.map((item, i) => (
          <Line
            key={item.id}
            type="monotone"
            dataKey={item.name}
            stroke={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]}
            strokeWidth={1.5}
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function SavingsGrowthChart({
  data,
  accounts,
  items,
}: {
  data: Record<string, string | number>[];
  accounts: Account[];
  items: NetWorthItem[];
}) {
  if (data.length === 0) return <EmptyChart />;
  // Use account names if available, otherwise net worth item names
  const lineNames = accounts.length > 0
    ? accounts.map((a) => a.name)
    : items.map((i) => i.name);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis dataKey="period" tick={AXIS_STYLE} />
        <YAxis tick={AXIS_STYLE} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatCurrency(Number(v))]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {lineNames.map((name, i) => (
          <Line
            key={name}
            type="monotone"
            dataKey={name}
            stroke={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]}
            strokeWidth={1.5}
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function EmptyChart() {
  return (
    <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
      No data for this time range
    </div>
  );
}
