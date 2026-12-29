'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Copy, Loader2, Printer } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { useAuth } from '@/components/auth-provider';
import { getToday, getWeekStart, shiftDate } from '@/lib/utils';
import { isInsightsOwner } from '@/lib/insights/access';
import { aggregateWeek, estimatesMap } from '@/lib/insights/aggregate';
import { shareNarrative, usableStoredNarrative } from '@/lib/insights/narrative';
import { latestProcessedDay, loadInsightsRange } from '../load';

export function InsightsShareScreen() {
  const supabase = createClient();
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const [text, setText] = useState('');
  const [weekStart, setWeekStart] = useState('');
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user || !isInsightsOwner(user.id)) return;
    let cancelled = false;
    (async () => {
      try {
        const requested = params.get('week');
        const latest = (await latestProcessedDay(supabase)) ?? shiftDate(getToday(), -1);
        const week = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? getWeekStart(requested) : getWeekStart(latest);
        const data = await loadInsightsRange(supabase, week, shiftDate(week, 6));
        const metrics = aggregateWeek(week, data.activities, data.statuses, estimatesMap(data.estimates), getToday());
        const stored = data.narratives.find((row) => row.period_kind === 'week' && row.period_start === week);
        const usable = usableStoredNarrative(stored, data.activities, week, shiftDate(week, 6));
        if (!cancelled) {
          setWeekStart(week);
          setText(shareNarrative(usable, metrics, `For the week of ${week}`));
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          setText('Could not load the weekly summary.');
          setReady(true);
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, params]);

  if (!ready) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 insights-share">
      <div className="print:hidden flex items-center justify-between gap-3">
        <Link href={`/insights?view=week&week=${weekStart}`} className="text-sm text-zinc-400 hover:text-white">Back to insights</Link>
        <div className="flex gap-2">
          <button
            className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-white inline-flex items-center gap-2"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            }}
          >
            <Copy size={16} /> {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-white inline-flex items-center gap-2"
            onClick={() => window.print()}
          >
            <Printer size={16} /> Print / PDF
          </button>
        </div>
      </div>
      <article className="bg-white text-zinc-900 rounded-xl p-6 sm:p-8 print:rounded-none print:p-0">
        <p className="text-xs uppercase tracking-wide text-zinc-500">Weekly summary</p>
        <h1 className="text-2xl font-semibold mt-1">Week of {weekStart}</h1>
        <div className="mt-6 space-y-4 text-base leading-7 whitespace-pre-wrap">{text}</div>
        <p className="mt-8 text-xs text-zinc-500">Estimates only. No individual activities or private details.</p>
      </article>
    </div>
  );
}
