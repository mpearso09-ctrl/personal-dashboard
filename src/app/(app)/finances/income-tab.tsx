'use client';

import { useState, useEffect, useCallback } from 'react';

import { createClient } from '@/lib/supabase-browser';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, getToday } from '@/lib/utils';
import type { IncomeCategory, IncomeDailyEntry } from '@/lib/types';

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';
import { HistoryBanner, formatWeekLabel, getLast3Months, getMondayOfWeek, getPastWeekMondays, getWeekEnd } from './shared';

export function IncomeTab({
  householdId,
}: {
  householdId: string;
  canEdit: boolean;
}) {
  const supabase = createClient();
  const [categories, setCategories] = useState<IncomeCategory[]>([]);
  const [weekEntries, setWeekEntries] = useState<IncomeDailyEntry[]>([]);
  const [todayEntries, setTodayEntries] = useState<IncomeDailyEntry[]>([]);
  const [chartEntries, setChartEntries] = useState<IncomeDailyEntry[]>([]);
  const [yearEntries, setYearEntries] = useState<IncomeDailyEntry[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<string>(() => getMondayOfWeek(getToday()));

  const weekMondays = getPastWeekMondays(12);
  const today = getToday();
  const weekEnd = getWeekEnd(selectedWeek);

  const loadCategories = useCallback(async () => {
    const { data } = await supabase
      .from('income_categories')
      .select('*')
      .eq('household_id', householdId)
      .order('sort_order');
    if (data) setCategories(data);
  }, [householdId]);

  const loadWeekEntries = useCallback(async (monday: string) => {
    const end = getWeekEnd(monday);
    const { data } = await supabase
      .from('income_daily')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', monday)
      .lte('date', end);
    if (data) {
      setWeekEntries(data);
      setTodayEntries(data.filter((e: IncomeDailyEntry) => e.date === getToday()));
    }
  }, [householdId]);

  const loadChartEntries = useCallback(async () => {
    const months = getLast3Months();
    const start = months[0].start;
    const end = months[months.length - 1].end;
    const { data } = await supabase
      .from('income_daily')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', start)
      .lte('date', end);
    if (data) setChartEntries(data);
  }, [householdId]);

  const loadYearEntries = useCallback(async () => {
    const yearStart = `${new Date().getFullYear()}-01-01`;
    const { data } = await supabase
      .from('income_daily')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', yearStart)
      .lte('date', getToday());
    if (data) setYearEntries(data);
  }, [householdId]);

  const loadAll = useCallback(async () => {
    await loadCategories();
    await loadWeekEntries(selectedWeek);
    await loadChartEntries();
    await loadYearEntries();
  }, [loadCategories, loadWeekEntries, selectedWeek, loadChartEntries, loadYearEntries]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => { loadWeekEntries(selectedWeek); }, [selectedWeek, loadWeekEntries]);

  const weekSumByCat = (catId: string) =>
    weekEntries.filter((e) => e.category_id === catId).reduce((s, e) => s + e.amount, 0);

  const todayEntriesByCat = (catId: string) =>
    todayEntries.filter((e) => e.category_id === catId);

  const currentYear = new Date().getFullYear();
  const yearSumByCat = (catId: string) =>
    yearEntries.filter((e) => e.category_id === catId).reduce((s, e) => s + e.amount, 0);
  const grandYearTotal = categories.reduce((s, c) => s + yearSumByCat(c.id), 0);

  const months = getLast3Months();
  const monthlyChartData = months.map(({ label, start, end }) => {
    const row: Record<string, string | number> = { month: label };
    let total = 0;
    categories.forEach((cat) => {
      const sum = chartEntries
        .filter((e) => e.category_id === cat.id && e.date >= start && e.date <= end)
        .reduce((s, e) => s + e.amount, 0);
      row[cat.name] = sum;
      total += sum;
    });
    row['Total'] = total;
    return row;
  });

  const CHART_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316'];

  const tooltipStyle = {
    contentStyle: {
      backgroundColor: '#18181b',
      border: '1px solid #3f3f46',
      borderRadius: '8px',
      color: '#fff',
    },
  };

  return (
    <div className="space-y-6">
      <HistoryBanner />

      {categories.length === 0 && (
        <Card>
          <div className="text-center py-6">
            <p className="text-zinc-400">No income history yet.</p>
          </div>
        </Card>
      )}

      {categories.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Weekly Income</CardTitle>
              <select
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-600 transition-colors"
              >
                {weekMondays.map((mon) => (
                  <option key={mon} value={mon}>
                    {formatWeekLabel(mon)}
                    {mon === getMondayOfWeek(today) ? ' (this week)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>

          <div className="text-xs text-zinc-500 mb-3">
            {formatWeekLabel(selectedWeek)} &nbsp;·&nbsp; {selectedWeek} to {weekEnd}
          </div>

          <div className="space-y-3">
            {categories.map((cat) => {
              const weekTotal = weekSumByCat(cat.id);
              const todayCatEntries = todayEntriesByCat(cat.id);
              const isCurrentWeek = selectedWeek === getMondayOfWeek(today);

              return (
                <div key={cat.id} className="bg-zinc-800 rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-white">{cat.name}</span>
                    <span className="text-sm font-semibold text-emerald-400">
                      {formatCurrency(weekTotal)}
                    </span>
                  </div>

                  {isCurrentWeek && todayCatEntries.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-zinc-700 space-y-1">
                      <div className="text-xs text-zinc-500 mb-1">Today</div>
                      {todayCatEntries.map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between text-xs py-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-emerald-400 font-medium">{formatCurrency(entry.amount)}</span>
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
      )}

      {categories.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{currentYear} Year to Date</CardTitle>
          </CardHeader>
          <div className="space-y-2">
            {categories.map((cat) => {
              const ytd = yearSumByCat(cat.id);
              const pct = grandYearTotal > 0 ? (ytd / grandYearTotal) * 100 : 0;
              return (
                <div key={cat.id} className="flex items-center gap-3">
                  <span className="text-sm text-zinc-300 w-32 shrink-0 truncate">{cat.name}</span>
                  <div className="flex-1 bg-zinc-800 rounded-full h-2">
                    <div
                      className="h-2 rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-sm font-semibold text-emerald-400 w-28 text-right shrink-0">
                    {formatCurrency(Math.round(ytd))}
                  </span>
                </div>
              );
            })}
            <div className="flex items-center gap-3 pt-2 mt-1 border-t border-zinc-700">
              <span className="text-sm font-semibold text-white w-32 shrink-0">Total</span>
              <div className="flex-1" />
              <span className="text-base font-bold text-emerald-400 w-28 text-right shrink-0">
                {formatCurrency(Math.round(grandYearTotal))}
              </span>
            </div>
          </div>
        </Card>
      )}

      {categories.length > 0 && monthlyChartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Monthly Income (Last 3 Months)</CardTitle>
          </CardHeader>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" />
                <XAxis dataKey="month" tick={{ fill: '#a1a1aa', fontSize: 12 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} />
                <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip {...tooltipStyle} formatter={(value) => [formatCurrency(Number(value)), '']} />
                <Legend wrapperStyle={{ color: '#a1a1aa', fontSize: 12 }} />
                {categories.map((cat, i) => (
                  <Bar key={cat.id} dataKey={cat.name} fill={CHART_COLORS[i % CHART_COLORS.length]} radius={[3, 3, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}
