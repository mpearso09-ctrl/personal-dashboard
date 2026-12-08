'use client';

import { useState, useEffect, useCallback } from 'react';

import { createClient } from '@/lib/supabase-browser';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, getToday, cn } from '@/lib/utils';
import type { BudgetCategory, BudgetDailyEntry, IncomeDailyEntry } from '@/lib/types';
import { isActiveStatus } from '@/lib/budget';

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { BudgetFrequency, FREQ_LABELS, FREQ_MULTIPLIERS, HistoryBanner, formatMonthLabel, formatWeekLabel, getLast3Months, getMondayOfWeek, getMonthEnd, getPastMonths, getWeekEnd, getWeeksInMonth, minDate, monthlyEquiv } from './shared';

export function BudgetTab({
  householdId,
}: {
  userId: string;
  householdId: string;
  canEdit: boolean;
}) {
  const supabase = createClient();
  const today = getToday();
  const currentMonth = today.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedWeek, setSelectedWeek] = useState(() => getMondayOfWeek(today));

  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [monthEntries, setMonthEntries] = useState<BudgetDailyEntry[]>([]);
  const [chartBudgetEntries, setChartBudgetEntries] = useState<BudgetDailyEntry[]>([]);
  const [chartIncomeEntries, setChartIncomeEntries] = useState<IncomeDailyEntry[]>([]);

  const monthStart = selectedMonth + '-01';
  const monthEnd = getMonthEnd(monthStart);
  const weeksInMonth = getWeeksInMonth(selectedMonth);
  const pastMonths = getPastMonths(12);

  useEffect(() => {
    const weeks = getWeeksInMonth(selectedMonth);
    if (!weeks.includes(selectedWeek)) {
      const curWeek = getMondayOfWeek(today);
      setSelectedWeek(selectedMonth === currentMonth && weeks.includes(curWeek) ? curWeek : weeks[weeks.length - 1]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth]);

  const loadCategories = useCallback(async () => {
    const { data } = await supabase
      .from('budget_categories')
      .select('*')
      .eq('household_id', householdId)
      .order('sort_order');
    if (data) setCategories(data.filter((row: BudgetCategory) => isActiveStatus(row.status)));
  }, [householdId]);

  const loadMonthEntries = useCallback(async (month: string) => {
    const mStart = month + '-01';
    const mEnd = getMonthEnd(mStart);
    const { data } = await supabase
      .from('budget_daily')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', mStart)
      .lte('date', mEnd);
    if (data) setMonthEntries(data);
  }, [householdId]);

  const loadChartEntries = useCallback(async () => {
    const months = getLast3Months();
    const start = months[0].start;
    const end = months[months.length - 1].end;
    const [budgetRes, incomeRes] = await Promise.all([
      supabase.from('budget_daily').select('*').eq('household_id', householdId).gte('date', start).lte('date', end),
      supabase.from('income_daily').select('*').eq('household_id', householdId).gte('date', start).lte('date', end),
    ]);
    if (budgetRes.data) setChartBudgetEntries(budgetRes.data);
    if (incomeRes.data) setChartIncomeEntries(incomeRes.data);
  }, [householdId]);

  useEffect(() => { loadCategories(); loadChartEntries(); }, [loadCategories, loadChartEntries]);
  useEffect(() => { loadMonthEntries(selectedMonth); }, [selectedMonth, loadMonthEntries]);

  const weekEnd = getWeekEnd(selectedWeek);
  const cumulativeEnd = minDate(weekEnd, monthEnd);

  const catCumulativeSpend = (catId: string) =>
    monthEntries.filter((e) => e.category_id === catId && e.date <= cumulativeEnd).reduce((s, e) => s + e.amount, 0);

  const catWeekSpend = (catId: string) => {
    const wStart = selectedWeek < monthStart ? monthStart : selectedWeek;
    return monthEntries.filter((e) => e.category_id === catId && e.date >= wStart && e.date <= cumulativeEnd).reduce((s, e) => s + e.amount, 0);
  };

  const todayEntriesByCat = (catId: string) =>
    monthEntries.filter((e) => e.category_id === catId && e.date === today);

  const isCurrentMonth = selectedMonth === currentMonth;
  const isCurrentWeek = selectedWeek === getMondayOfWeek(today);

  const totalMonthBudget = categories.reduce((s, c) => s + monthlyEquiv(c), 0);
  const totalMonthSpend = monthEntries.reduce((s, e) => s + e.amount, 0);
  const totalCumulativeSpend = categories.reduce((s, c) => s + catCumulativeSpend(c.id), 0);

  const daysInMonth = new Date(new Date(monthStart).getFullYear(), new Date(monthStart).getMonth() + 1, 0).getDate();
  const dayOfMonth = isCurrentMonth ? new Date().getDate() : daysInMonth;
  const daysLeft = isCurrentMonth ? daysInMonth - dayOfMonth : 0;
  const dailyAvg = dayOfMonth > 0 ? totalMonthSpend / dayOfMonth : 0;
  const projectedTotal = isCurrentMonth ? dailyAvg * daysInMonth : totalMonthSpend;

  const barColor = (spent: number, budget: number) => {
    if (budget <= 0) return 'bg-blue-500';
    const pct = spent / budget;
    if (pct > 1) return 'bg-red-500';
    if (pct >= 0.75) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  const textColor = (spent: number, budget: number) => {
    if (budget <= 0) return 'text-white';
    const pct = spent / budget;
    if (pct > 1) return 'text-red-400';
    if (pct >= 0.75) return 'text-amber-400';
    return 'text-emerald-400';
  };

  const chartMonths = getLast3Months();
  const incomeVsSpendingData = chartMonths.map(({ label, start, end }) => ({
    month: label,
    Income: chartIncomeEntries.filter((e) => e.date >= start && e.date <= end).reduce((s, e) => s + e.amount, 0),
    Spending: chartBudgetEntries.filter((e) => e.date >= start && e.date <= end).reduce((s, e) => s + e.amount, 0),
  }));

  const tooltipStyle = { contentStyle: { backgroundColor: '#18181b', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' } };

  return (
    <div className="space-y-6">
      <HistoryBanner />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { const idx = pastMonths.indexOf(selectedMonth); if (idx < pastMonths.length - 1) setSelectedMonth(pastMonths[idx + 1]); }}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-semibold text-white min-w-[150px] text-center">{formatMonthLabel(selectedMonth)}</span>
          <button
            type="button"
            onClick={() => { const idx = pastMonths.indexOf(selectedMonth); if (idx > 0) setSelectedMonth(pastMonths[idx - 1]); }}
            disabled={selectedMonth === currentMonth}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-400 hover:text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          {selectedMonth !== currentMonth && (
            <button type="button" onClick={() => setSelectedMonth(currentMonth)} className="text-xs text-blue-400 hover:text-blue-300 underline">Today</button>
          )}
        </div>
      </div>

      {categories.length === 0 && (
        <Card>
          <div className="text-center py-6">
            <p className="text-zinc-400">No budget categories in this history.</p>
          </div>
        </Card>
      )}

      {categories.length > 0 && (
        <>
          {(() => {
            const pct = totalMonthBudget > 0 ? Math.min((totalCumulativeSpend / totalMonthBudget) * 100, 100) : 0;
            const over = totalCumulativeSpend > totalMonthBudget;
            return (
              <Card>
                <div className="flex items-center justify-between mb-2 flex-wrap gap-1">
                  <span className="text-sm font-semibold text-white">All Categories {isCurrentMonth ? '(month-to-date)' : ''}</span>
                  <span className={cn('text-sm font-bold', textColor(totalCumulativeSpend, totalMonthBudget))}>
                    {formatCurrency(Math.round(totalCumulativeSpend))} / {formatCurrency(Math.round(totalMonthBudget))}
                  </span>
                </div>
                <div className="w-full bg-zinc-700 rounded-full h-3 mb-1.5">
                  <div className={cn('h-3 rounded-full transition-all', barColor(totalCumulativeSpend, totalMonthBudget))} style={{ width: `${pct}%` }} />
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{Math.round(pct)}% of budget used</span>
                  {over && <span className="text-red-400 font-medium">Over by {formatCurrency(Math.round(totalCumulativeSpend - totalMonthBudget))}</span>}
                </div>
              </Card>
            );
          })()}

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle>Week View</CardTitle>
                <select
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-600 transition-colors"
                >
                  {weeksInMonth.map((mon) => (
                    <option key={mon} value={mon}>
                      {formatWeekLabel(mon)}{mon === getMondayOfWeek(today) ? ' (this week)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>

            <div className="space-y-4">
              {categories.map((cat) => {
                const freq = (cat.frequency ?? 'monthly') as BudgetFrequency;
                const moEquiv = monthlyEquiv(cat);
                const cumSpend = catCumulativeSpend(cat.id);
                const wkSpend = catWeekSpend(cat.id);
                const pct = moEquiv > 0 ? Math.min((cumSpend / moEquiv) * 100, 100) : 0;
                const todayCatEntries = todayEntriesByCat(cat.id);

                return (
                  <div key={cat.id} className="bg-zinc-800 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="min-w-0 mr-2">
                        <span className="text-sm font-medium text-white">{cat.name}</span>
                        {freq !== 'monthly' && (
                          <span className="ml-2 text-xs text-zinc-500">
                            {formatCurrency(cat.monthly_amount)}{FREQ_LABELS[freq]} → {formatCurrency(Math.round(moEquiv))}/mo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="w-full bg-zinc-700 rounded-full h-2.5 mb-1">
                      <div className={cn('h-2.5 rounded-full transition-all', barColor(cumSpend, moEquiv))} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className={cn('font-medium', textColor(cumSpend, moEquiv))}>
                        {formatCurrency(Math.round(cumSpend))} / {formatCurrency(Math.round(moEquiv))}
                      </span>
                      <span className="text-zinc-500">{Math.round(pct)}%</span>
                    </div>
                    <div className="text-xs text-zinc-400">
                      This week: <span className="font-medium text-zinc-300">{formatCurrency(Math.round(wkSpend))}</span>
                    </div>

                    {isCurrentWeek && isCurrentMonth && todayCatEntries.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-zinc-700 space-y-1">
                        <div className="text-xs text-zinc-500 mb-1">Today</div>
                        {todayCatEntries.map((entry) => (
                          <div key={entry.id} className="flex items-center justify-between text-xs py-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-zinc-300">{formatCurrency(entry.amount)}</span>
                              {entry.notes && <span className="text-zinc-500 truncate max-w-[180px]">{entry.notes}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>Month Summary — {formatMonthLabel(selectedMonth)}</CardTitle></CardHeader>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-zinc-400 mb-0.5">Total Budgeted</div>
                <div className="text-base font-semibold text-white">{formatCurrency(Math.round(totalMonthBudget))}</div>
              </div>
              <div>
                <div className="text-xs text-zinc-400 mb-0.5">Total Spent</div>
                <div className={cn('text-base font-semibold', textColor(totalMonthSpend, totalMonthBudget))}>{formatCurrency(Math.round(totalMonthSpend))}</div>
              </div>
              <div>
                <div className="text-xs text-zinc-400 mb-0.5">Remaining</div>
                <div className={cn('text-base font-semibold', totalMonthBudget - totalMonthSpend >= 0 ? 'text-emerald-400' : 'text-red-400')}>
                  {formatCurrency(Math.round(Math.abs(totalMonthBudget - totalMonthSpend)))}
                  {totalMonthBudget - totalMonthSpend < 0 ? ' over' : ''}
                </div>
              </div>
              {isCurrentMonth && (
                <>
                  <div>
                    <div className="text-xs text-zinc-400 mb-0.5">Days Left</div>
                    <div className="text-base font-semibold text-white">{daysLeft}</div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400 mb-0.5">Daily Avg</div>
                    <div className="text-base font-semibold text-white">{formatCurrency(Math.round(dailyAvg))}/day</div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400 mb-0.5">Projected Total</div>
                    <div className={cn('text-base font-semibold', textColor(projectedTotal, totalMonthBudget))}>{formatCurrency(Math.round(projectedTotal))}</div>
                  </div>
                </>
              )}
            </div>
          </Card>
        </>
      )}

      {incomeVsSpendingData.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Income vs Spending — Last 3 Months</CardTitle></CardHeader>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={incomeVsSpendingData} barCategoryGap="30%">
                <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" />
                <XAxis dataKey="month" tick={{ fill: '#a1a1aa', fontSize: 12 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} />
                <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip {...tooltipStyle} formatter={(value) => [formatCurrency(Number(value)), '']} />
                <Legend wrapperStyle={{ color: '#a1a1aa', fontSize: 12 }} />
                <Bar dataKey="Income" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Spending" fill="#ef4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}
