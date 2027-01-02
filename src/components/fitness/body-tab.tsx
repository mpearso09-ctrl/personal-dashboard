'use client';

import { useEffect, useState } from 'react';
import type { FitnessDaily, FitnessGoals, TrainingSession } from '@/lib/types';
import type { Challenge, PlanVersion } from '@/lib/challenge-data';
import { daysBetween } from '@/lib/challenge-plan';
import { getToday, shiftDate } from '@/lib/utils';
import { HelpButton } from './help-button';
import { BodyFigure, type MuscleId } from './body-figure';
import {
  MUSCLE_LABELS, MUSCLE_ORDER, fatAndLean, firstLogged, formatSetCount, goalForRings, latestOnOrBefore, ringPct, weekMuscleSets,
} from '@/lib/fitness-body';

function fmt(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return '—';
  return digits ? n.toFixed(digits) : Math.round(n).toLocaleString('en-CA');
}

function niceDate(date: string): string {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
}

export function BodyTab({
  history,
  sessions,
  goals,
  challenge,
  plan,
}: {
  history: FitnessDaily[];
  sessions: TrainingSession[];
  goals: FitnessGoals | null;
  challenge: Challenge | null;
  plan: PlanVersion | null;
}) {
  const today = getToday();
  const start = challenge?.start_date ?? history[0]?.date ?? shiftDate(today, -29);
  const end = challenge?.end_date ?? today;
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const todayIndex = Math.min(totalDays, Math.max(1, daysBetween(start, today) + 1));
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const dayIndex = Math.min(totalDays, Math.max(1, pickedDay ?? todayIndex));
  const [mode, setMode] = useState<'fat' | 'muscle'>('fat');
  const [region, setRegion] = useState<MuscleId>('chest');
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setPickedDay((cur) => {
        const next = (cur ?? todayIndex) + 1;
        if (next >= totalDays) {
          setPlaying(false);
          return totalDays;
        }
        return next;
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [playing, totalDays, todayIndex]);

  const selectedDate = shiftDate(start, dayIndex - 1);
  const future = selectedDate > today;
  const dayRow = future ? null : history.find((row) => row.date === selectedDate) ?? null;
  const weightRow = future ? null : latestOnOrBefore(history, selectedDate, 'weight_lbs');
  const bfRow = future ? null : latestOnOrBefore(history, selectedDate, 'body_fat_pct');
  const viscRow = future ? null : latestOnOrBefore(history, selectedDate, 'visceral_fat_pct');
  const hrRow = future ? null : latestOnOrBefore(history, selectedDate, 'resting_heart_rate');
  const startWeight = firstLogged(history, 'weight_lbs', start);
  const weight = (dayRow?.weight_lbs ?? weightRow?.weight_lbs) ?? null;
  const bf = (dayRow?.body_fat_pct ?? bfRow?.body_fat_pct) ?? null;
  const visc = (dayRow?.visceral_fat_pct ?? viscRow?.visceral_fat_pct) ?? null;
  const hr = (dayRow?.resting_heart_rate ?? hrRow?.resting_heart_rate) ?? null;
  const { fatLb, leanLb } = fatAndLean(weight, bf);
  const lost = weight != null && startWeight?.weight_lbs != null ? weight - startWeight.weight_lbs : null;
  const muscles = weekMuscleSets(sessions, today);
  const maxSets = Math.max(1, ...MUSCLE_ORDER.map((id) => muscles.sets[id]));
  const heat = Object.fromEntries(MUSCLE_ORDER.map((id) => [id, muscles.sets[id] / maxSets])) as Record<MuscleId, number>;
  const ringsGoals = goalForRings(goals, plan?.targets ?? null);
  const ringDay = history.find((row) => row.date === (selectedDate > today ? today : selectedDate)) ?? dayRow;

  const rings = [
    { name: 'Steps', val: ringDay?.steps ?? null, goal: ringsGoals.steps, unit: '', color: '#6fdcf5', kind: 'min' as const },
    { name: 'Protein', val: ringDay?.protein_g ?? null, goal: ringsGoals.protein, unit: ' g', color: '#e6f7fb', kind: 'min' as const },
    { name: 'Calories', val: ringDay?.calories_consumed ?? null, goal: ringsGoals.calories, unit: '', color: '#ff9b52', kind: 'max' as const },
    { name: 'Sleep', val: ringDay?.sleep_hours ?? null, goal: ringsGoals.sleep, unit: ' h', color: '#3fa3bd', kind: 'min' as const },
  ];

  const hrPoints = history
    .filter((row) => row.resting_heart_rate != null && row.date <= selectedDate)
    .slice(-14);
  const hrPath = sparkPath(hrPoints.map((row) => row.resting_heart_rate as number), 260, 50);

  const weightSeries = Array.from({ length: totalDays }, (_, i) => {
    const date = shiftDate(start, i);
    const row = latestOnOrBefore(history, date, 'weight_lbs');
    return { date, value: date <= today ? (row?.weight_lbs ?? null) : null };
  });
  const loggedWeights = weightSeries.filter((p) => p.value != null).map((p) => p.value as number);
  const minW = loggedWeights.length ? Math.min(...loggedWeights, goals?.goal_weight ?? Infinity) : 0;
  const maxW = loggedWeights.length ? Math.max(...loggedWeights, goals?.goal_weight ?? -Infinity) : 1;
  const span = Math.max(1, maxW - minW);
  const pathFor = (from: number, to: number, pick: (i: number) => number | null) => {
    let d = '';
    for (let i = from; i <= to; i++) {
      const v = pick(i);
      if (v == null) continue;
      const x = ((i - 1) / Math.max(1, totalDays - 1)) * 1170;
      const y = 88 - ((v - minW) / span) * 84;
      d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  };
  const pastPath = pathFor(1, Math.min(todayIndex, totalDays), (i) => weightSeries[i - 1]?.value ?? null);
  const lastWeight = latestOnOrBefore(history, today, 'weight_lbs')?.weight_lbs ?? null;
  const planPath = goals?.goal_weight != null && lastWeight != null && todayIndex < totalDays
    ? pathFor(todayIndex, totalDays, (i) => {
      const t = (i - todayIndex) / Math.max(1, totalDays - todayIndex);
      return lastWeight + (goals.goal_weight - lastWeight) * t;
    })
    : '';

  const phaseMarks = phaseLabels(start, end, challenge?.title ?? null);

  return (
    <div className="relative flex flex-col gap-3">
      <div className="flex justify-end">
        <HelpButton title="Body">
          <p><b>What it is for.</b> See how your body numbers change through the challenge.</p>
          <p><b>What to do.</b> Drag the figure to turn it. Slide the line at the bottom, or press Play, to move through logged days. Press Muscle to see sets per muscle group from this week’s active sessions.</p>
          <p><b>Lean</b> is weight minus fat, and only shows when both weight and body fat are logged. <b>Visceral fat</b> is the number from your scale.</p>
          <p>Days without a weigh-in keep the last logged number and say so. Future days stay blank. Nothing here is a sample.</p>
        </HelpButton>
      </div>

      <div className="flex flex-wrap items-stretch gap-4">
        <section aria-label="Body numbers" className="flex min-w-[220px] flex-1 flex-col justify-center gap-6">
          <div>
            <div className="text-[#a9cdd8]">
              {niceDate(selectedDate)}
              {challenge ? `, day ${dayIndex} of ${totalDays}` : ''}
              {selectedDate === today ? ', today' : selectedDate > today ? ', upcoming' : ''}
            </div>
            <div className="text-[72px] font-light leading-none tabular-nums tracking-tight sm:text-[92px]">
              {fmt(weight, 1)}<span className="ml-1 text-[26px] text-[#a9cdd8]"> lb</span>
            </div>
            <div className="text-[#a9cdd8]">
              {weight == null
                ? 'No weigh-in logged yet'
                : dayRow?.weight_lbs == null && weightRow
                  ? `Last weigh-in ${niceDate(weightRow.date)}`
                  : lost == null
                    ? 'First logged weigh-in'
                    : `${Math.abs(lost).toFixed(1)} lb ${lost < 0 ? 'down' : lost > 0 ? 'up' : 'unchanged'} since ${niceDate(startWeight!.date)}`}
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <span>Body fat</span>
              <span className="text-[34px] font-normal tabular-nums text-[#ffb27a]">{bf == null ? '—' : `${bf.toFixed(1)}%`}</span>
            </div>
            <div className="my-2 flex h-4 gap-[3px]">
              <div style={{ width: `${bf ?? 0}%`, background: '#ff9b52' }} />
              <div className="flex-1 bg-[#6fdcf5]" />
            </div>
            <div className="flex justify-between text-[15px] text-[#a9cdd8]">
              <span>Fat {fatLb == null ? '—' : `${fatLb.toFixed(1)} lb`}</span>
              <span>Lean {leanLb == null ? '—' : `${leanLb.toFixed(1)} lb`}</span>
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <span>Resting heart rate</span>
              <span className="text-[34px] tabular-nums">{hr == null ? '—' : fmt(hr)}<span className="ml-1 text-base text-[#a9cdd8]"> bpm</span></span>
            </div>
            {hrPath ? (
              <svg viewBox="0 0 260 50" preserveAspectRatio="none" className="mt-1 block h-[50px] w-full" aria-hidden="true">
                <path d={hrPath} fill="none" stroke="#6fdcf5" strokeWidth="2.5" />
              </svg>
            ) : (
              <p className="mt-2 text-sm text-[#a9cdd8]">No resting heart rate logged yet.</p>
            )}
          </div>
        </section>

        <section aria-label="Body model" className="relative min-h-[420px] min-w-0 flex-[999_1_420px]">
          <div className="absolute left-0 top-1 z-10 flex rounded-[24px] border border-[#4f8b9c] bg-[#07303e]">
            <button type="button" aria-pressed={mode === 'fat'} onClick={() => setMode('fat')} className="min-h-11 rounded-[24px] px-5 font-semibold" style={{ background: mode === 'fat' ? '#ff9b52' : 'transparent', color: mode === 'fat' ? '#06222c' : '#e6f7fb' }}>Fat</button>
            <button type="button" aria-pressed={mode === 'muscle'} onClick={() => setMode('muscle')} className="min-h-11 rounded-[24px] px-5 font-semibold" style={{ background: mode === 'muscle' ? '#6fdcf5' : 'transparent', color: mode === 'muscle' ? '#06222c' : '#e6f7fb' }}>Muscle</button>
          </div>
          <BodyFigure mode={mode} bodyFatPct={bf} selected={region} heat={heat} onPick={setRegion} />
          {mode === 'fat' && (
            <>
              <div className="pointer-events-none absolute left-0 top-[41%] w-32">
                <div className="text-[30px] leading-tight text-[#ffb27a]">{fatLb == null ? '—' : `${fatLb.toFixed(1)} lb`}</div>
                <div className="text-[15px] text-[#cfe6ed]">{fatLb == null ? 'Log weight and body fat to see fat mass' : 'of fat, from weight × body fat'}</div>
              </div>
              <div className="pointer-events-none absolute right-0 top-[24%] w-32">
                <div className="text-[30px] leading-tight">{visc == null ? '—' : `${visc}%`}</div>
                <div className="text-[15px] text-[#cfe6ed]">{visc == null ? 'No visceral fat logged' : 'visceral fat, around the organs'}</div>
              </div>
              <div className="pointer-events-none absolute right-0 top-[63%] w-32">
                <div className="text-[30px] leading-tight text-[#8fe6fa]">{leanLb == null ? '—' : `${leanLb.toFixed(1)} lb`}</div>
                <div className="text-[15px] text-[#cfe6ed]">{leanLb == null ? 'Needs weight and body fat' : 'lean: muscle, bone and water'}</div>
              </div>
            </>
          )}
          {mode === 'muscle' && (
            <div className="pointer-events-none absolute right-0 top-[24%] w-40">
              <div className="text-[30px] leading-tight text-[#8fe6fa]">{MUSCLE_LABELS[region]}</div>
              <div className="text-[15px] text-[#cfe6ed]">{muscles.detail[region]}</div>
            </div>
          )}
        </section>

        <section aria-label="Today and training" className="flex min-w-[240px] flex-1 flex-col justify-center gap-3">
          {mode === 'fat' ? (
            <>
              <h2 className="text-xl font-semibold">Today</h2>
              <svg viewBox="0 0 220 220" role="img" aria-label="Rings showing progress to today's goals" className="mx-auto block w-full max-w-[205px]">
                {rings.map((ring, i) => {
                  const r = 98 - i * 19;
                  const pct = ringPct(ring.val, ring.goal, ring.kind);
                  const c = 2 * Math.PI * r;
                  return (
                    <g key={ring.name}>
                      <circle cx="110" cy="110" r={r} fill="none" stroke="#124a5b" strokeWidth="13" />
                      <circle cx="110" cy="110" r={r} fill="none" stroke={ring.color} strokeWidth="13" strokeDasharray={`${(c * pct).toFixed(1)} 999`} transform="rotate(-90 110 110)" />
                    </g>
                  );
                })}
              </svg>
              <div>
                {rings.map((ring) => (
                  <div key={ring.name} className="flex items-center gap-2.5 border-t border-[#17505f] py-1.5">
                    <span className="h-3 w-3 rounded-full" style={{ background: ring.color }} />
                    <span className="flex-1">{ring.name}</span>
                    <span className="text-xl tabular-nums">{ring.val == null ? '—' : `${fmt(ring.val, ring.name === 'Sleep' ? 1 : 0)}${ring.unit}`}</span>
                    <span className="w-[74px] text-right text-[15px] text-[#a9cdd8]">{ring.goal == null ? 'no goal' : `of ${fmt(ring.goal, ring.name === 'Sleep' ? 1 : 0)}`}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold">Sets this week</h2>
              {MUSCLE_ORDER.every((id) => muscles.sets[id] === 0) ? (
                <p className="text-sm text-[#a9cdd8]">No strength sets logged this week. Log a session with exercises to fill this list.</p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {muscles.moreFocus && muscles.lessFocus && (
                    <p className="px-2.5 pb-1 text-sm text-[#a9cdd8]">
                      More focus: {MUSCLE_LABELS[muscles.moreFocus]}. Less focus: {MUSCLE_LABELS[muscles.lessFocus]}.
                    </p>
                  )}
                  {MUSCLE_ORDER.filter((id) => id !== 'other' || muscles.sets.other > 0).map((id) => (
                    <button key={id} type="button" aria-pressed={region === id} onClick={() => setRegion(id)} className="flex min-h-[50px] flex-col justify-center gap-1.5 rounded-md px-2.5 py-1 text-left" style={{ background: region === id ? '#0f4a5b' : 'transparent' }}>
                      <span className="flex justify-between"><span>{MUSCLE_LABELS[id]}</span><span className="text-lg tabular-nums">{formatSetCount(muscles.sets[id])}</span></span>
                      <span className="block h-[5px] bg-[#124a5b]"><span className="block h-[5px] bg-[#6fdcf5]" style={{ width: `${(muscles.sets[id] / maxSets) * 100}%` }} /></span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <section aria-label="Challenge timeline" className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => {
            setPlaying((v) => !v);
            if (!playing) setPickedDay(dayIndex >= totalDays ? 1 : dayIndex === todayIndex ? 1 : dayIndex);
          }}
          className="min-h-12 min-w-24 rounded-[24px] bg-[#e6f7fb] font-semibold text-[#06222c]"
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <div className="min-w-0 flex-1">
          <div className="relative h-24">
            <svg viewBox="0 0 1170 96" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
              <rect x="0" y="0" width="386" height="96" fill="#0a3a4a" />
              <rect x="392" y="0" width="386" height="96" fill="#0a3a4a" />
              <rect x="784" y="0" width="386" height="96" fill="#0a3a4a" />
              {pastPath && <path d={pastPath} fill="none" stroke="#6fdcf5" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
              {planPath && <path d={planPath} fill="none" stroke="#a9cdd8" strokeWidth="2" strokeDasharray="3 6" vectorEffect="non-scaling-stroke" />}
            </svg>
            <input
              type="range"
              min={1}
              max={totalDays}
              step={1}
              value={dayIndex}
              onChange={(e) => { setPlaying(false); setPickedDay(Number(e.target.value)); }}
              aria-label="Day of the challenge"
              className="absolute inset-0 h-24 w-full cursor-ew-resize"
            />
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-2 text-[15px] text-[#a9cdd8]">
            {phaseMarks.map((label) => <span key={label}>{label}</span>)}
          </div>
          {!loggedWeights.length && <p className="mt-2 text-sm text-[#a9cdd8]">No weigh-ins in this range yet, so the line stays empty.</p>}
        </div>
      </section>
    </div>
  );
}

function sparkPath(values: number[], width: number, height: number): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  return values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - 6 - ((v - min) / span) * (height - 12);
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
}

function phaseLabels(start: string, end: string, title: string | null): string[] {
  const total = Math.max(1, daysBetween(start, end));
  const mid = shiftDate(start, Math.round(total / 3));
  return [
    `Start, ${niceDate(start)}`,
    `Mid, ${niceDate(mid)}`,
    `${title ? `${title}, ` : ''}${niceDate(end)}`,
  ];
}
