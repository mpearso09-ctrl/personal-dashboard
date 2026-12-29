'use client';

import { useState } from 'react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { averageKpis, dailyKpis } from '@/lib/insights/aggregate';
import type { DailyKpis, InsightsActivity } from '@/lib/insights/types';

const hours = (minutes: number) => `${(minutes / 60).toFixed(1)} hrs`;
const count = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

const ROWS: { label: string; show: (kpis: DailyKpis) => string }[] = [
  { label: 'Total prompts', show: (kpis) => (kpis.prompts == null ? 'Not sent yet' : count(kpis.prompts)) },
  { label: 'Distinct tasks', show: (kpis) => count(kpis.tasks) },
  { label: 'Tasks completed', show: (kpis) => count(kpis.completed) },
  { label: 'Automated tasks', show: (kpis) => count(kpis.automated) },
  { label: 'Your estimated involvement', show: (kpis) => hours(kpis.involvementMinutes) },
  { label: 'Estimated manual equivalent', show: (kpis) => hours(kpis.manualMinutes) },
  { label: 'Estimated hours saved', show: (kpis) => hours(kpis.savedMinutes) },
  { label: 'AI productivity multiplier', show: (kpis) => (kpis.multiplier == null ? 'None yet' : `${kpis.multiplier.toFixed(2)}×`) },
];

const HELP: [string, string][] = [
  ['What this is for', 'Seeing how much you put through AI in a day and roughly what it saved you.'],
  ['Prompts', 'Messages you sent. Only tasks that arrived with a count are added up.'],
  ['Tasks', 'Everything AI worked on that day. Completed and automated tasks are both part of that number.'],
  ['Involvement, manual equivalent and saved', 'Finished tasks you started, leaving out leisure and automated work. A task that took you longer than doing it by hand counts as zero saved.'],
  ['Multiplier', 'Manual equivalent divided by your involvement. It rests on estimates, so watch the trend, not the exact number.'],
  ['7-day average', 'The 7 days ending on this day. Days with nothing recorded are left out.'],
  ['What to do', 'Check the activities below and fix any minutes or prompts that look wrong. The totals update from there, and feed the week view.'],
  ['What good looks like', 'Every source arrived and every task has a prompt count. A high multiplier with missing sources is not success.'],
];

export function DailyKpiCard({ date, isToday, activities, estimates }: {
  date: string;
  isToday: boolean;
  activities: InsightsActivity[];
  estimates: Record<string, number>;
}) {
  const [help, setHelp] = useState(false);
  const day = dailyKpis(date, activities, estimates);
  const average = averageKpis(date, activities, estimates);
  const missing = day.promptedTasks - day.tasksWithPrompts;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Daily KPIs</CardTitle>
          <button
            type="button"
            aria-label="Help with daily KPIs"
            aria-expanded={help}
            onClick={() => setHelp(!help)}
            className="h-7 w-7 rounded-full bg-zinc-800 text-sm text-zinc-300 hover:text-white"
          >
            ?
          </button>
        </div>
      </CardHeader>
      {help && (
        <dl className="mb-4 space-y-2 rounded-lg bg-zinc-800/50 p-3 text-sm">
          {HELP.map(([term, text]) => (
            <div key={term}><dt className="text-white">{term}</dt><dd className="text-zinc-400">{text}</dd></div>
          ))}
        </dl>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-zinc-500">
            <th scope="col" className="py-2 text-left font-normal">Estimates</th>
            <th scope="col" className="py-2 text-right font-normal">{isToday ? 'Today' : 'This day'}</th>
            <th scope="col" className="py-2 text-right font-normal">7-day average</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.label} className="border-t border-zinc-800">
              <th scope="row" className="py-2 pr-2 text-left font-normal text-zinc-300">{row.label}</th>
              <td className="py-2 pl-2 text-right font-semibold tabular-nums text-white">{row.show(day)}</td>
              <td className="py-2 pl-2 text-right tabular-nums text-zinc-400">{row.show(average.kpis)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {missing > 0 && (
        <p className="mt-3 text-xs text-amber-300">
          {missing} of {day.promptedTasks} tasks you started came without a prompt count, so total prompts is low.
        </p>
      )}
      {average.days < 7 && <p className="mt-2 text-xs text-zinc-500">Average covers {average.days} recorded {average.days === 1 ? 'day' : 'days'}.</p>}
    </Card>
  );
}
