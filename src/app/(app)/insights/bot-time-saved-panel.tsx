'use client';

import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import {
  aggregateBotTimeSaved,
  formatBotHours,
  type BotTimeSavedBreakdown,
  type BotTimeSavedRow,
} from '@/lib/insights/bot-time-saved';

function BreakdownList({
  title,
  week,
  total,
}: {
  title: string;
  week: BotTimeSavedBreakdown[];
  total: BotTimeSavedBreakdown[];
}) {
  const names = [...new Set([...week.map((row) => row.name), ...total.map((row) => row.name)])];
  const weekHours = new Map(week.map((row) => [row.name, row.hours]));
  const totalHours = new Map(total.map((row) => [row.name, row.hours]));
  const ordered = names.sort((a, b) => (totalHours.get(b) ?? 0) - (totalHours.get(a) ?? 0) || a.localeCompare(b));

  return (
    <div>
      <div className="text-sm text-white mb-2">{title}</div>
      {ordered.length === 0 ? (
        <p className="text-sm text-zinc-500">None this week or in total.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-zinc-500">
                <th scope="col" className="py-2 text-left font-normal">Name</th>
                <th scope="col" className="py-2 text-right font-normal">This week</th>
                <th scope="col" className="py-2 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((name) => (
                <tr key={name} className="border-t border-zinc-800">
                  <th scope="row" className="py-2 pr-2 text-left font-normal text-zinc-300 break-words">{name}</th>
                  <td className="py-2 pl-2 text-right tabular-nums text-white whitespace-nowrap">{formatBotHours(weekHours.get(name) ?? 0)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums text-zinc-400 whitespace-nowrap">{formatBotHours(totalHours.get(name) ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function BotTimeSavedPanel({
  weekStart,
  rows,
  error,
}: {
  weekStart: string;
  rows: BotTimeSavedRow[];
  error?: string;
}) {
  const summary = aggregateBotTimeSaved(rows, weekStart);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <CardTitle>Time saved by bots</CardTitle>
          {summary.usesDefaultMinutes && (
            <span
              className="text-xs text-zinc-500"
              title="Uses estimated by-hand minutes until Mike sets his own."
            >
              default minutes
            </span>
          )}
        </div>
        <p className="text-sm text-zinc-400 mt-2">
          This counts things bots do on their own, like sorting email and syncing accounts.
          It is tallied separately from the AI time saved above, so do not add them together.
        </p>
        {summary.usesDefaultMinutes && (
          <p className="text-xs text-zinc-500 mt-1">Uses estimated by-hand minutes until Mike sets his own.</p>
        )}
      </CardHeader>

      {error && <p className="text-sm text-amber-300 mb-3">{error}</p>}

      {summary.empty ? (
        <p className="text-sm text-zinc-500">No bot time saved has been recorded yet.</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-zinc-500">Hours saved this week</div>
              <div className="text-xl text-white mt-1">{formatBotHours(summary.weekHours)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Hours saved in total</div>
              <div className="text-xl text-white mt-1">{formatBotHours(summary.totalHours)}</div>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <BreakdownList title="By bot" week={summary.weekByBot} total={summary.totalByBot} />
            <BreakdownList title="By task type" week={summary.weekByTaskType} total={summary.totalByTaskType} />
          </div>
        </div>
      )}
    </Card>
  );
}
