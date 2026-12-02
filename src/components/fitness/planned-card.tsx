'use client';

import { useState } from 'react';
import { Check, Repeat, CalendarClock, Moon, Trash2, Undo2, Footprints, Flame, Dumbbell, Sunset, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TYPE_LABELS, isKept, type PlanType, type LoggedRow } from '@/lib/challenge-plan';
import type { PlannedSession } from '@/lib/challenge-data';
import type { ChallengeState } from './use-challenge';

export const TYPE_STYLE: Record<string, { icon: typeof Zap; color: string; bg: string }> = {
  run: { icon: Footprints, color: 'text-sky-400', bg: 'bg-sky-500/10 border-sky-500/30' },
  crossfit: { icon: Flame, color: 'text-orange-400', bg: 'bg-orange-500/10 border-orange-500/30' },
  gym: { icon: Dumbbell, color: 'text-violet-400', bg: 'bg-violet-500/10 border-violet-500/30' },
  walk: { icon: Sunset, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/30' },
  other: { icon: Zap, color: 'text-yellow-400', bg: 'bg-yellow-500/10 border-yellow-500/30' },
};

function statusOf(p: PlannedSession, logged: LoggedRow[], today: string): { label: string; cls: string } {
  if (p.status === 'rest') return { label: 'Rest day', cls: 'bg-zinc-700 text-zinc-300' };
  if (p.status === 'swapped') return { label: 'Swapped', cls: 'bg-blue-500/20 text-blue-300' };
  if (isKept(p, logged)) return { label: 'Done', cls: 'bg-emerald-500/20 text-emerald-300' };
  if (p.date < today) return { label: 'Missed', cls: 'bg-red-500/15 text-red-300' };
  return { label: p.date === today ? 'Today' : 'Planned', cls: 'bg-zinc-800 text-zinc-400' };
}

export function PlannedCard({
  p, state, today, readOnly, weekDates, expandDetails = false,
}: {
  p: PlannedSession;
  state: ChallengeState;
  today: string;
  readOnly: boolean;
  weekDates?: string[];
  expandDetails?: boolean;
}) {
  const [mode, setMode] = useState<'none' | 'swap' | 'move'>('none');
  const [swapType, setSwapType] = useState<PlanType>('walk');
  const [swapMin, setSwapMin] = useState('30');
  const [note, setNote] = useState('');
  const [moveDate, setMoveDate] = useState(p.date);
  const [busy, setBusy] = useState(false);
  const st = TYPE_STYLE[p.type] ?? TYPE_STYLE.other;
  const Icon = st.icon;
  const status = statusOf(p, state.logged, today);
  const kept = isKept(p, state.logged);
  const future = p.date > today;

  const run = async (fn: () => Promise<unknown>) => { setBusy(true); await fn(); setBusy(false); setMode('none'); };

  return (
    <div className={cn('rounded-xl border p-3', st.bg, p.status === 'rest' && 'opacity-60')}>
      <div className="flex items-start gap-2.5">
        <Icon className={cn('h-5 w-5 mt-0.5 shrink-0', st.color)} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-white">{p.title}</span>
            {p.duration_min && <span className="text-xs text-zinc-400">{p.duration_min} min</span>}
            <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full', status.cls)}>{status.label}</span>
            {p.original_date && p.original_date !== p.date && <span className="text-[10px] text-zinc-500">moved from {new Date(p.original_date + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'short' })}</span>}
          </div>
          {p.done_note && p.status !== 'planned' && <div className="text-xs text-zinc-400 mt-0.5">Did: {p.done_note}</div>}
          {p.details && (expandDetails || p.date === today) && <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{p.details}</p>}
        </div>
      </div>

      {!readOnly && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {!kept && p.status === 'planned' && !future && (
            <button disabled={busy} onClick={() => run(() => state.markDone(p))} className="h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"><Check className="h-3.5 w-3.5" />Done</button>
          )}
          {p.status === 'planned' && !kept && !future && (
            <button onClick={() => setMode(mode === 'swap' ? 'none' : 'swap')} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-200 text-xs flex items-center gap-1"><Repeat className="h-3.5 w-3.5" />Did something else</button>
          )}
          {p.status === 'planned' && !kept && (
            <button onClick={() => setMode(mode === 'move' ? 'none' : 'move')} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-200 text-xs flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />Move</button>
          )}
          {p.status === 'planned' && !kept && (
            <button disabled={busy} onClick={() => run(() => state.makeRest(p))} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-200 text-xs flex items-center gap-1"><Moon className="h-3.5 w-3.5" />Rest day</button>
          )}
          {p.status !== 'planned' && (
            <button disabled={busy} onClick={() => run(() => state.reopen(p))} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-400 text-xs flex items-center gap-1"><Undo2 className="h-3.5 w-3.5" />Undo</button>
          )}
          {p.status === 'planned' && !kept && future && (
            <button disabled={busy} onClick={() => run(() => state.remove(p))} aria-label="Delete" className="h-9 w-9 rounded-lg bg-zinc-800 text-zinc-500 hover:text-red-400 flex items-center justify-center"><Trash2 className="h-3.5 w-3.5" /></button>
          )}
        </div>
      )}

      {mode === 'swap' && (
        <div className="mt-2.5 space-y-2 border-t border-zinc-700/60 pt-2.5">
          <div className="flex gap-1.5 flex-wrap">
            {(['walk', 'run', 'gym', 'crossfit', 'other'] as PlanType[]).map((t) => (
              <button key={t} onClick={() => setSwapType(t)} className={cn('h-9 px-3 rounded-lg text-xs border', swapType === t ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>{TYPE_LABELS[t]}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <input inputMode="numeric" value={swapMin} onChange={(e) => setSwapMin(e.target.value)} className="w-20 h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-sm text-white" placeholder="min" />
            <input value={note} onChange={(e) => setNote(e.target.value)} className="flex-1 min-w-0 h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-sm text-white" placeholder="What you did (optional)" />
            <button disabled={busy} onClick={() => run(() => state.swapTo(p, swapType, swapMin ? Number(swapMin) : null, note))} className="h-9 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Save</button>
          </div>
        </div>
      )}

      {mode === 'move' && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-zinc-700/60 pt-2.5">
          {(weekDates ?? []).filter((d) => d >= today && d !== p.date).map((d) => (
            <button key={d} disabled={busy} onClick={() => run(() => state.moveTo(p, d))} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-200 text-xs">{new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'short', day: 'numeric' })}</button>
          ))}
          <input type="date" min={today} value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className="h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-xs text-white" />
          <button disabled={busy || moveDate === p.date || moveDate < today} onClick={() => run(() => state.moveTo(p, moveDate))} className="h-9 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-40">Move</button>
        </div>
      )}
    </div>
  );
}
