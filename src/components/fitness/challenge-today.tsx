'use client';

import { CalendarCheck, Battery, Scale, Utensils } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { addDays, mondayOf, isKept, lbsToKg, kgToLbs } from '@/lib/challenge-plan';
import type { FitnessDaily } from '@/lib/types';
import type { ChallengeState } from './use-challenge';
import { PlannedCard } from './planned-card';
import { HelpButton } from './help-button';

const ENERGY = ['', 'Drained', 'Low', 'OK', 'Good', 'Great'];

export function ChallengeToday({
  state, date, today, readOnly, day, onPatch, onPatchDebounced, scales, onOpenWeek, onOpenFood,
}: {
  state: ChallengeState;
  date: string;
  today: string;
  readOnly: boolean;
  day: Partial<FitnessDaily> & { scale?: string | null; energy?: number | null };
  onPatch: (patch: Record<string, unknown>) => void;
  onPatchDebounced: (patch: Record<string, unknown>) => void;
  scales: string[];
  onOpenWeek: () => void;
  onOpenFood: () => void;
}) {
  const { challenge, planned, stats } = state;
  if (!challenge || !stats) return null;
  const unit = challenge.units.weight;
  const dayPlanned = planned.filter((p) => p.date === date);
  const upcoming = dayPlanned.length ? [] : planned.filter((p) => p.date > date && p.status === 'planned' && !isKept(p, state.logged)).slice(0, 1);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));
  const t = stats.plan?.targets;
  const nextReview = addDays(mondayOf(today), 7);

  const food = t ? ([
    ['Calories', day.calories_consumed, t.calories, ''],
    ['Protein', day.protein_g, t.protein, 'g'],
    ['Carbs', day.carbs_g, t.carbs, 'g'],
    ['Fat', day.fat_g, t.fat, 'g'],
  ] as const) : [];

  const weightShown = day.weight_lbs == null ? '' : String(Math.round((unit === 'kg' ? lbsToKg(Number(day.weight_lbs)) : Number(day.weight_lbs)) * 10) / 10);

  return (
    <div className="space-y-3">
      {/* Workout */}
      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5"><CalendarCheck className="h-4 w-4" />{date === today ? "Today's workout" : 'Workout'}</h3>
          <div className="flex items-center gap-2">
            <button onClick={onOpenWeek} className="text-xs text-blue-400 hover:text-blue-300">Week plan</button>
            <HelpButton title="Today's workout">
              <p><b>Done</b> logs the session in your Training history and ticks Workout for the day.</p>
              <p><b>Did something else</b>: skipped CrossFit and walked instead? Pick what you did. It counts for your streak and is logged as the real activity.</p>
              <p><b>Move</b> pushes it to another day. <b>Rest day</b> turns it into rest — streaks never break for rest.</p>
              <p>To record lifts, sets, reps, load, or run distance and pace, use <b>Log a session</b> on the Week tab. A logged CrossFit class counts as the planned strength session.</p>
            </HelpButton>
          </div>
        </div>
        {dayPlanned.length === 0 && upcoming.length === 0 && <p className="text-sm text-zinc-400">Rest day — nothing planned. Recovery counts.</p>}
        {dayPlanned.length === 0 && upcoming.length > 0 && <p className="text-sm text-zinc-400 mb-2">Rest day. Next up:</p>}
        <div className="space-y-2">
          {[...dayPlanned, ...upcoming].map((p) => (
            <PlannedCard key={p.id} p={p} state={state} today={today} readOnly={readOnly} weekDates={weekDates} expandDetails />
          ))}
        </div>
      </Card>

      {/* Food left */}
      {t && (
        <Card>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5"><Utensils className="h-4 w-4" />Food left today</h3>
            {!readOnly && <button type="button" onClick={onOpenFood} className="text-xs text-blue-400 hover:text-blue-300">Log food</button>}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {food.map(([label, v, target, u]) => {
              const used = v == null ? 0 : Number(v);
              const left = target - used;
              const pct = Math.min(100, (used / target) * 100);
              return (
                <div key={label} className="bg-zinc-800/60 rounded-xl p-2.5">
                  <div className="text-[10px] text-zinc-500">{label}</div>
                  <div className={cn('text-lg font-semibold tabular-nums', left < 0 && label === 'Calories' ? 'text-red-400' : 'text-white')}>{Math.round(left).toLocaleString()}{u}</div>
                  <div className="h-1 bg-zinc-700 rounded-full mt-1 overflow-hidden"><div className={cn('h-full', label === 'Protein' ? 'bg-emerald-400' : left < 0 ? 'bg-red-400' : 'bg-blue-400')} style={{ width: `${pct}%` }} /></div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 tabular-nums">{Math.round(used)} / {target}</div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-500 mt-2">Fiber {day.fiber_g == null ? 0 : Math.round(Number(day.fiber_g))} / {t.fiber}g — counted inside carbs.</p>
        </Card>
      )}

      {/* Check-in */}
      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5"><Scale className="h-4 w-4" />Check-in</h3>
          <HelpButton title="Check-in">
            <p>Any part on its own is fine — weight only, energy only, or both. A day with no weigh-in stays blank; it is never counted as zero.</p>
            <p><b>Scale</b>: pick which scale you stood on. Body fat from different scales is charted as separate lines, never blended.</p>
            <p>Your weekly review is on {new Date(nextReview + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })}. One unusual weigh-in never changes your plan.</p>
          </HelpButton>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-zinc-800/60 rounded-xl p-2.5">
            <div className="text-[10px] text-zinc-500">Weight ({unit})</div>
            <input inputMode="decimal" disabled={readOnly} value={weightShown} placeholder="—"
              onChange={(e) => { const v = e.target.value; onPatchDebounced({ weight_lbs: v === '' ? null : unit === 'kg' ? Math.round(kgToLbs(Number(v)) * 10) / 10 : Number(v) }); }}
              className="w-full bg-transparent text-xl font-semibold text-white tabular-nums outline-none placeholder:text-zinc-600" />
          </div>
          <div className="bg-zinc-800/60 rounded-xl p-2.5">
            <div className="text-[10px] text-zinc-500">Scale</div>
            <input list="scale-options" disabled={readOnly} value={day.scale ?? ''} placeholder="Sydney"
              onChange={(e) => onPatchDebounced({ scale: e.target.value || null })}
              className="w-full bg-transparent text-xl font-semibold text-white outline-none placeholder:text-zinc-600" />
            <datalist id="scale-options">{scales.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
        </div>
        <div className="mt-2">
          <div className="text-[10px] text-zinc-500 mb-1 flex items-center gap-1"><Battery className="h-3 w-3" />Energy</div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((e) => (
              <button key={e} disabled={readOnly} onClick={() => onPatch({ energy: day.energy === e ? null : e })}
                className={cn('h-10 rounded-lg text-xs font-medium border', day.energy === e ? 'bg-blue-600/25 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>
                {ENERGY[e]}
              </button>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
