'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceArea, Bar, BarChart, LineChart, Legend, ReferenceLine, CartesianGrid,
} from 'recharts';
import { ClipboardCheck, Check, X } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { Card } from '@/components/ui/card';
import { cn, getToday } from '@/lib/utils';
import { addDays, mondayOf, isKept, weeklyReview, lbsToKg, weekNumber, type WeekData, type ReviewResult } from '@/lib/challenge-plan';
import { syncGoalsFromPlan, type PlanVersion } from '@/lib/challenge-data';
import type { ChallengeState } from './use-challenge';
import { HelpButton } from './help-button';

interface DayRow { date: string; weight_lbs: number | null; body_fat_pct: number | null; scale: string | null; energy: number | null; calories_consumed: number | null }
interface ReviewRow { id: string; week_start: string; coverage: ReviewResult['coverage']; trends: Omit<ReviewResult, 'coverage' | 'proposal'>; proposal: ReviewResult['proposal']; decision: 'pending' | 'approved' | 'dismissed' }

const COLORS = ['#38bdf8', '#f472b6', '#facc15', '#34d399', '#a78bfa'];
const fmtDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

export function ChallengeProgress({ state, userId, readOnly }: { state: ChallengeState; userId: string; readOnly: boolean }) {
  const supabase = createClient();
  const today = getToday();
  const { challenge, planned, logged, versions, stats } = state;
  const [days, setDays] = useState<DayRow[]>([]);
  const [review, setReview] = useState<ReviewRow | null>(null);
  const [busy, setBusy] = useState(false);
  const unit = challenge?.units.weight ?? 'lb';
  const w = (lbs: number) => Math.round((unit === 'kg' ? lbsToKg(lbs) : lbs) * 10) / 10;

  const load = useCallback(async () => {
    if (!challenge) return;
    const { data } = await supabase.from('fitness_daily').select('date, weight_lbs, body_fat_pct, scale, energy, calories_consumed')
      .eq('user_id', userId).gte('date', addDays(challenge.start_date, -21)).order('date');
    const rows = ((data ?? []) as DayRow[]).map((r) => ({
      ...r,
      weight_lbs: r.weight_lbs == null ? null : Number(r.weight_lbs),
      body_fat_pct: r.body_fat_pct == null ? null : Number(r.body_fat_pct),
      calories_consumed: r.calories_consumed == null ? null : Number(r.calories_consumed),
    }));
    setDays(rows);

    // Weekly review for the last completed week.
    const lastWeek = addDays(mondayOf(today), -7);
    if (lastWeek < mondayOf(challenge.start_date)) { setReview(null); return; }
    const { data: existing } = await supabase.from('weekly_reviews').select('*').eq('challenge_id', challenge.id).eq('week_start', lastWeek).maybeSingle();
    if (existing) { setReview(existing as ReviewRow); return; }
    if (readOnly) { setReview(null); return; }
    const weeks: WeekData[] = [-14, -7, 0].map((off) => {
      const start = addDays(lastWeek, off), end = addDays(start, 6);
      const inWeek = rows.filter((r) => r.date >= start && r.date <= end);
      const plannedWeek = planned.filter((p) => p.date >= start && p.date <= end && p.status !== 'rest');
      return {
        weekStart: start,
        weights: inWeek.filter((r) => r.weight_lbs != null).map((r) => r.weight_lbs!),
        foodDays: inWeek.filter((r) => (r.calories_consumed ?? 0) > 0).length,
        sessionsDone: plannedWeek.filter((p) => isKept(p, logged)).length,
        sessionsPlanned: plannedWeek.length,
        energy: inWeek.filter((r) => r.energy != null).map((r) => Number(r.energy)),
      };
    });
    const planRate = Number((stats?.plan?.assumptions as { planned_rate_lbs?: number } | undefined)?.planned_rate_lbs ?? 0);
    const r = weeklyReview(weeks, planRate);
    const { coverage, proposal, ...trends } = r;
    const { data: inserted } = await supabase.from('weekly_reviews').insert({ challenge_id: challenge.id, user_id: userId, week_start: lastWeek, coverage, trends, proposal }).select('*').single();
    setReview((inserted as ReviewRow) ?? null);
  }, [challenge?.id, userId, readOnly, planned.length, logged.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  // ---- charts ----
  const weightSeries = useMemo(() => {
    if (!challenge) return [];
    const pts = days.filter((d) => d.weight_lbs != null);
    const out: { date: string; label: string; weight: number | null; avg7: number | null }[] = [];
    for (let d = addDays(challenge.start_date, -14); d <= today; d = addDays(d, 1)) {
      const win = pts.filter((p) => p.date > addDays(d, -7) && p.date <= d);
      const here = pts.find((p) => p.date === d);
      out.push({
        date: d,
        label: fmtDay(d),
        weight: here ? w(here.weight_lbs!) : null,
        avg7: win.length ? w(win.reduce((s, p) => s + p.weight_lbs!, 0) / win.length) : null,
      });
    }
    return out;
  }, [days, challenge, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const weekly = useMemo(() => {
    if (!challenge) return [];
    const out: { week: string; actual: number | null; energy: number | null; sessions: number; planned: number }[] = [];
    let prevAvg: number | null = null;
    for (let m = addDays(mondayOf(challenge.start_date), -7); m <= mondayOf(today); m = addDays(m, 7)) {
      const end = addDays(m, 6);
      const ws = days.filter((d) => d.date >= m && d.date <= end && d.weight_lbs != null).map((d) => d.weight_lbs!);
      const avg = ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
      const en = days.filter((d) => d.date >= m && d.date <= end && d.energy != null).map((d) => Number(d.energy));
      const pw = planned.filter((p) => p.date >= m && p.date <= end && p.status !== 'rest');
      if (m >= mondayOf(challenge.start_date)) {
        out.push({
          week: `W${weekNumber(challenge.start_date, m)}`,
          actual: avg != null && prevAvg != null ? Math.round((unit === 'kg' ? lbsToKg(prevAvg - avg) : prevAvg - avg) * 10) / 10 : null,
          energy: en.length ? Math.round((en.reduce((a, b) => a + b, 0) / en.length) * 10) / 10 : null,
          sessions: pw.filter((p) => isKept(p, logged)).length,
          planned: pw.length,
        });
      }
      if (avg != null) prevAvg = avg;
    }
    return out;
  }, [days, challenge, planned, logged, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const fatSeries = useMemo(() => {
    const rows = days.filter((d) => d.body_fat_pct != null);
    const scales = Array.from(new Set(rows.map((r) => r.scale || 'Unlabelled')));
    const data = rows.map((r) => ({ label: fmtDay(r.date), [r.scale || 'Unlabelled']: r.body_fat_pct }));
    return { scales, data, counts: Object.fromEntries(scales.map((s) => [s, rows.filter((r) => (r.scale || 'Unlabelled') === s).length])) };
  }, [days]);

  if (!challenge || !stats) return null;
  const plannedRate = Number((stats.plan?.assumptions as { planned_rate_lbs?: number } | undefined)?.planned_rate_lbs ?? 0);
  const plannedShown = Math.round((unit === 'kg' ? lbsToKg(plannedRate) : plannedRate) * 10) / 10;
  const weighIns = days.filter((d) => d.weight_lbs != null && d.date >= challenge.start_date).length;
  const band = challenge.weight_min_lbs != null && challenge.weight_max_lbs != null ? [w(challenge.weight_min_lbs), w(challenge.weight_max_lbs)] : null;

  const decide = async (decision: 'approved' | 'dismissed') => {
    if (!review || readOnly) return;
    setBusy(true);
    if (decision === 'approved' && review.proposal.kind === 'adjust_calories' && review.proposal.calorieChange && stats.plan) {
      const cur = stats.plan;
      const change = review.proposal.calorieChange;
      const effective = mondayOf(today) === today ? today : addDays(mondayOf(today), 7);
      const targets = { ...cur.targets, calories: cur.targets.calories + change, carbs: Math.max(0, Math.round((cur.targets.carbs + change / 4) / 5) * 5) };
      const version = {
        challenge_id: challenge.id, user_id: userId, effective_date: effective, baseline: cur.baseline,
        assumptions: { ...cur.assumptions, lines: [...(cur.assumptions.lines ?? []), `Weekly review (week of ${fmtDay(review.week_start)}): calories ${change > 0 ? '+' : ''}${change}, carbs adjusted.`] },
        targets, schedule: cur.schedule, reason: `Weekly review: ${review.proposal.title}`,
      };
      await supabase.from('plan_versions').upsert(version, { onConflict: 'challenge_id,effective_date' });
      if (effective <= today) await syncGoalsFromPlan(supabase, userId, challenge, version as unknown as PlanVersion);
    }
    await supabase.from('weekly_reviews').update({ decision, decided_at: new Date().toISOString() }).eq('id', review.id);
    setReview({ ...review, decision });
    setBusy(false);
    state.reload();
  };

  const history = versions.slice().reverse();

  return (
    <div className="space-y-4">
      {/* Weekly review */}
      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-emerald-400" />Weekly review</h3>
          <HelpButton title="Weekly review">
            <p>Every Monday the past week is reviewed: weigh-ins, food logging, sessions and energy.</p>
            <p><b>Too little data</b> (under 3 weigh-ins or 3 logged food days): it asks for more before suggesting anything.</p>
            <p><b>On pace</b>: hold steady. One week off pace also holds — a single week can be water or salt.</p>
            <p><b>Two logged weeks in a row off pace</b>: one change is proposed (±100 kcal/day, carbs only). You approve it and it starts next Monday. Past weeks keep their targets.</p>
            <p><b>Energy falling</b>: it asks you to check food and training load first and never proposes a cut.</p>
            <p>Weight is compared week-average to week-average, so one unusual weigh-in never changes your plan.</p>
          </HelpButton>
        </div>
        {!review ? (
          <p className="text-sm text-zinc-400">Your first review appears on {fmtDay(addDays(mondayOf(challenge.start_date), 7))} after a full week.</p>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-zinc-500">Week of {fmtDay(review.week_start)} · {review.coverage.weighIns} weigh-ins · {review.coverage.foodDays} food days · {review.coverage.sessions} sessions · {review.coverage.energyEntries} energy check-ins</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-zinc-800/60 rounded-xl p-2.5"><div className="text-[10px] text-zinc-500">Week avg weight</div><div className="text-lg font-semibold text-white tabular-nums">{review.trends.avgWeight == null ? '—' : w(review.trends.avgWeight)}</div></div>
              <div className="bg-zinc-800/60 rounded-xl p-2.5"><div className="text-[10px] text-zinc-500">Change / planned</div><div className="text-lg font-semibold text-white tabular-nums">{review.trends.actualRateLbs == null ? '—' : `${review.trends.actualRateLbs >= 0 ? '−' : '+'}${Math.abs(w(review.trends.actualRateLbs))}`}<span className="text-xs text-zinc-500"> / −{plannedShown}</span></div></div>
              <div className="bg-zinc-800/60 rounded-xl p-2.5"><div className="text-[10px] text-zinc-500">Energy</div><div className="text-lg font-semibold text-white tabular-nums">{review.trends.avgEnergy ?? '—'}<span className="text-xs text-zinc-500">/5</span></div></div>
            </div>
            <div className={cn('rounded-xl border p-3', review.proposal.kind === 'adjust_calories' ? 'border-amber-500/40 bg-amber-500/5' : review.proposal.kind === 'hold' ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-zinc-700 bg-zinc-800/40')}>
              <div className="text-sm font-semibold text-white">{review.proposal.title}</div>
              <p className="text-xs text-zinc-400 mt-1">{review.proposal.reason}</p>
              {review.decision === 'pending' && !readOnly && review.proposal.kind === 'adjust_calories' && (
                <div className="flex gap-2 mt-2.5">
                  <button disabled={busy} onClick={() => decide('approved')} className="h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"><Check className="h-3.5 w-3.5" />Apply from next Monday</button>
                  <button disabled={busy} onClick={() => decide('dismissed')} className="h-9 px-3 rounded-lg bg-zinc-800 text-zinc-300 text-xs flex items-center gap-1"><X className="h-3.5 w-3.5" />Keep current plan</button>
                </div>
              )}
              {review.decision === 'pending' && !readOnly && review.proposal.kind !== 'adjust_calories' && (
                <button disabled={busy} onClick={() => decide('dismissed')} className="mt-2.5 h-9 px-3 rounded-lg bg-zinc-800 text-zinc-300 text-xs">Got it</button>
              )}
              {review.decision !== 'pending' && <p className="text-[11px] text-zinc-500 mt-2">{review.decision === 'approved' ? 'Applied — new targets start next Monday.' : 'Noted.'}</p>}
            </div>
          </div>
        )}
      </Card>

      {/* Weight vs target band */}
      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-white">Weight — 7-day average</h3>
          <span className="text-xs text-zinc-500">{weighIns} weigh-ins this challenge</span>
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={weightSeries} margin={{ left: -18, right: 6, top: 6 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis domain={['dataMin - 2', 'dataMax + 2']} tick={{ fill: '#71717a', fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12 }} />
              {band && <ReferenceArea y1={band[0]} y2={band[1]} fill="#10b981" fillOpacity={0.12} stroke="#10b981" strokeOpacity={0.3} />}
              <Scatter dataKey="weight" name={`Weigh-in (${unit})`} fill="#71717a" />
              <Line dataKey="avg7" name={`7-day avg (${unit})`} stroke="#3b82f6" strokeWidth={2.5} dot={false} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">{band ? `Green band: your target ${band[0]}–${band[1]} ${unit}. ` : ''}Gaps are days with no weigh-in — never zeros.</p>
      </Card>

      {/* Weekly pace */}
      <Card>
        <h3 className="text-sm font-semibold text-white mb-2">Weekly pace ({unit} lost per week)</h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly} margin={{ left: -18, right: 6, top: 6 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="week" tick={{ fill: '#71717a', fontSize: 10 }} />
              <YAxis tick={{ fill: '#71717a', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12 }} />
              <ReferenceLine y={plannedShown} stroke="#10b981" strokeDasharray="4 4" label={{ value: 'plan', fill: '#10b981', fontSize: 10, position: 'right' }} />
              <Bar dataKey="actual" name="Actual" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">Week average vs the week before. A missing bar means a week without weigh-ins.</p>
      </Card>

      {/* Body fat by scale */}
      <Card>
        <h3 className="text-sm font-semibold text-white mb-2">Body fat — by scale</h3>
        {fatSeries.data.length === 0 ? <p className="text-sm text-zinc-500">No body-fat readings yet.</p> : (
          <>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={fatSeries.data} margin={{ left: -18, right: 6, top: 6 }}>
                  <CartesianGrid stroke="#27272a" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} minTickGap={24} />
                  <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={{ fill: '#71717a', fontSize: 10 }} />
                  <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {fatSeries.scales.map((s, i) => <Line key={s} dataKey={s} name={`${s} (${fatSeries.counts[s]})`} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />)}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">Each scale is its own line — readings are never blended or converted between scales. Set the scale in Today → Check-in.</p>
          </>
        )}
      </Card>

      {/* Energy and sessions */}
      <Card>
        <h3 className="text-sm font-semibold text-white mb-2">Sessions and energy by week</h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={weekly} margin={{ left: -18, right: -10, top: 6 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="week" tick={{ fill: '#71717a', fontSize: 10 }} />
              <YAxis yAxisId="s" tick={{ fill: '#71717a', fontSize: 10 }} allowDecimals={false} />
              <YAxis yAxisId="e" orientation="right" domain={[1, 5]} tick={{ fill: '#71717a', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="s" dataKey="planned" name="Planned" fill="#3f3f46" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="s" dataKey="sessions" name="Done" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Line yAxisId="e" dataKey="energy" name="Energy (1–5)" stroke="#facc15" strokeWidth={2} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Plan history */}
      <Card>
        <h3 className="text-sm font-semibold text-white mb-2">Plan history</h3>
        <div className="divide-y divide-zinc-800">
          {history.map((v) => (
            <div key={v.id} className="py-2 text-xs flex items-center gap-3">
              <span className="text-zinc-400 w-20 shrink-0">{fmtDay(v.effective_date)}</span>
              <span className="text-white tabular-nums flex-1">{v.targets.calories} kcal · P {v.targets.protein} · C {v.targets.carbs} · F {v.targets.fat}</span>
              <span className="text-zinc-500 truncate max-w-[40%]">{v.reason}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-zinc-500 mt-2">Each change applies from its date. Earlier weeks keep the targets that were in force then.</p>
      </Card>
    </div>
  );
}
