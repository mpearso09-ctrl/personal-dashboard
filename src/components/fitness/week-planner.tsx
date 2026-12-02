'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { addDays, mondayOf, weekNumber, weekRing, defaultDetails, TYPE_LABELS, type PlanType } from '@/lib/challenge-plan';
import { regenerateFuture, materializeThrough } from '@/lib/challenge-data';
import { createClient } from '@/lib/supabase-browser';
import type { ChallengeState } from './use-challenge';
import { PlannedCard, TYPE_STYLE } from './planned-card';
import { HelpButton } from './help-button';

export function WeekPlanner({ state, today, readOnly }: { state: ChallengeState; today: string; readOnly: boolean }) {
  const { challenge, planned, logged } = state;
  const [monday, setMonday] = useState(mondayOf(today));
  const [adding, setAdding] = useState<string | null>(null);
  const [addType, setAddType] = useState<PlanType>('run');
  const [addMin, setAddMin] = useState('45');
  const [resetting, setResetting] = useState(false);

  // Looking ahead past the generated range: build those days from the plan first.
  useEffect(() => {
    if (readOnly || !challenge) return;
    const sunday = addDays(monday, 6);
    if (challenge.materialized_through && sunday > challenge.materialized_through && challenge.materialized_through < challenge.end_date) {
      materializeThrough(createClient(), challenge, state.versions, sunday, today).then((changed) => { if (changed) state.reload(); });
    }
  }, [monday]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!challenge) return null;

  const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const ring = weekRing(monday, planned, logged);
  const wk = weekNumber(challenge.start_date, monday);

  const add = async (date: string) => {
    const title = addType === 'crossfit' ? 'CrossFit class' : addType === 'gym' ? 'Gym — strength' : TYPE_LABELS[addType];
    await state.addPlanned(date, addType, title, addMin ? Number(addMin) : null, defaultDetails(addType, title, null, challenge.units.distance));
    setAdding(null);
  };

  const resetFuture = async () => {
    if (!window.confirm('Reset upcoming days to your weekly plan? Completed, swapped and rest days stay as they are.')) return;
    setResetting(true);
    const from = addDays(today, 1);
    await regenerateFuture(createClient(), challenge, state.versions, from, addDays(mondayOf(today), 13));
    await state.reload();
    setResetting(false);
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={() => setMonday(addDays(monday, -7))} className="h-9 w-9 rounded-lg bg-zinc-800 text-zinc-300 flex items-center justify-center"><ChevronLeft className="h-4 w-4" /></button>
        <button onClick={() => setMonday(mondayOf(today))} className="flex-1 h-9 rounded-lg bg-zinc-800 text-sm text-white">
          {wk >= 1 ? `Week ${wk}` : 'Before start'} · {new Date(monday + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
        </button>
        <button onClick={() => setMonday(addDays(monday, 7))} className="h-9 w-9 rounded-lg bg-zinc-800 text-zinc-300 flex items-center justify-center"><ChevronRight className="h-4 w-4" /></button>
        <span className={cn('text-xs font-semibold tabular-nums px-2 py-1 rounded-lg', ring.total && ring.done === ring.total ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-300')}>{ring.done}/{ring.total}</span>
        <HelpButton title="Week plan">
          <p>Your plan for each day, Monday to Sunday. Days with nothing planned are rest days.</p>
          <p><b>Done</b>, <b>Did something else</b>, <b>Move</b> and <b>Rest day</b> work the same as on Today. Moving a session keeps a note of where it came from.</p>
          <p><b>+</b> adds a session to any day. The trash can deletes a future session.</p>
          <p><b>Reset upcoming days</b> rebuilds future days from your weekly plan. Anything already done, swapped or rested is never changed.</p>
          <p>Below the plan, <b>Log a session</b> records the details — lifts with sets, reps and load, or run distance, time and effort.</p>
        </HelpButton>
      </div>

      <div className="space-y-2">
        {dates.map((d) => {
          const items = planned.filter((p) => p.date === d);
          const extra = logged.filter((l) => l.date === d && !items.some((p) => p.session_id === l.id));
          const isToday = d === today;
          return (
            <div key={d} className={cn('rounded-xl border p-2.5', isToday ? 'border-blue-600/50 bg-blue-600/5' : 'border-zinc-800')}>
              <div className="flex items-center justify-between mb-1.5">
                <span className={cn('text-xs font-semibold', isToday ? 'text-blue-300' : 'text-zinc-400')}>
                  {new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })}
                </span>
                <div className="flex items-center gap-1.5">
                  {extra.map((l) => { const S = TYPE_STYLE[l.type] ?? TYPE_STYLE.other; const I = S.icon; return <span key={l.id} title={`Logged ${l.type}`} className={cn('inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-800', S.color)}><I className="h-3 w-3" />{l.type}</span>; })}
                  {!readOnly && d >= today && d <= challenge.end_date && (
                    <button onClick={() => setAdding(adding === d ? null : d)} aria-label="Add session" className="h-7 w-7 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center"><Plus className="h-3.5 w-3.5" /></button>
                  )}
                </div>
              </div>
              {items.length === 0 && adding !== d && <p className="text-xs text-zinc-600">Rest</p>}
              <div className="space-y-1.5">
                {items.map((p) => <PlannedCard key={p.id} p={p} state={state} today={today} readOnly={readOnly} weekDates={dates} />)}
              </div>
              {adding === d && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(['run', 'gym', 'crossfit', 'walk', 'other'] as PlanType[]).map((t) => (
                    <button key={t} onClick={() => setAddType(t)} className={cn('h-9 px-3 rounded-lg text-xs border', addType === t ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>{TYPE_LABELS[t]}</button>
                  ))}
                  <input inputMode="numeric" value={addMin} onChange={(e) => setAddMin(e.target.value)} className="w-16 h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-sm text-white" placeholder="min" />
                  <button onClick={() => add(d)} className="h-9 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Add</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!readOnly && (
        <button onClick={resetFuture} disabled={resetting} className="w-full h-10 rounded-lg border border-zinc-800 text-xs text-zinc-400 hover:text-white flex items-center justify-center gap-1.5">
          <RefreshCw className={cn('h-3.5 w-3.5', resetting && 'animate-spin')} />Reset upcoming days to my weekly plan
        </button>
      )}
    </Card>
  );
}
