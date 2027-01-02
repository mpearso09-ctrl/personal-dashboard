'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { getToday } from '@/lib/utils';
import {
  addDays, mondayOf, planStreak, weekRing, earnedBadges, weekNumber, totalWeeks, daysBetween,
  type PlanType, type LoggedRow,
} from '@/lib/challenge-plan';
import {
  loadChallengeBundle, materializeThrough, planOn, syncGoalsFromPlan,
  type Challenge, type PlanVersion, type PlannedSession,
} from '@/lib/challenge-data';
import { keepActiveSessions } from '@/lib/training-sessions';

/** Everything the Fitness hub needs about the active challenge for one person. */
export function useChallenge(userId: string, isOwner: boolean) {
  const supabase = createClient();
  const today = getToday();
  const [loading, setLoading] = useState(true);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [versions, setVersions] = useState<PlanVersion[]>([]);
  const [planned, setPlanned] = useState<PlannedSession[]>([]);
  const [logged, setLogged] = useState<(LoggedRow & { id: string })[]>([]);
  const [prCount, setPrCount] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const { challenge: c, versions: v } = await loadChallengeBundle(supabase, userId);
    if (!c) {
      setChallenge(null); setVersions([]); setPlanned([]); setLogged([]); setLoading(false);
      return;
    }
    // Generate this week and next from the plan (owner only; viewers just read).
    if (isOwner) {
      await materializeThrough(supabase, c, v, addDays(mondayOf(today), 13), today);
      await syncGoalsFromPlan(supabase, userId, c, planOn(v, today));
    }
    const [{ data: p }, { data: s }, { count }] = await Promise.all([
      supabase.from('planned_sessions').select('*').eq('challenge_id', c.id).order('date').order('created_at'),
      supabase.from('training_sessions').select('*').eq('user_id', userId).gte('date', c.start_date).order('date'),
      supabase.from('milestone_entries').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_pr', true).gte('date', c.start_date),
    ]);
    setChallenge(c);
    setVersions(v);
    setPlanned((p as PlannedSession[]) ?? []);
    setLogged(keepActiveSessions((s ?? []) as { id: string; date: string; type: string; removed_at?: string | null }[]));
    setPrCount(count ?? 0);
    setLoading(false);
  }, [userId, isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    if (!challenge) return null;
    const streak = planStreak(challenge.start_date, today, planned, logged);
    const ring = weekRing(mondayOf(today), planned, logged);
    return {
      week: Math.min(weekNumber(challenge.start_date, today), totalWeeks(challenge.start_date, challenge.end_date)),
      weeks: totalWeeks(challenge.start_date, challenge.end_date),
      daysLeft: Math.max(0, daysBetween(today, challenge.end_date)),
      streak,
      ring,
      badges: earnedBadges(challenge.start_date, today, planned, logged, streak.best, prCount),
      plan: planOn(versions, today),
    };
  }, [challenge, planned, logged, versions, prCount, today]);

  // ---------------------------------------------------------------- actions
  const guard = () => {
    if (!isOwner) { setError('Switch to your own profile to make changes.'); return false; }
    return true;
  };

  const updatePlanned = async (id: string, patch: Partial<PlannedSession>) => {
    if (!guard()) return;
    setPlanned((cur) => cur.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    const { error: e } = await supabase.from('planned_sessions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
    if (e) { setError('Could not save that change.'); load(); }
  };

  /** Mark done. Logs a matching session so the Training log, streaks and Fitbit-day all agree. */
  const markDone = async (p: PlannedSession, note?: string) => {
    if (!guard()) return;
    let sessionId = p.session_id;
    const already = logged.find((l) => l.date === p.date && (l.type === p.type || (p.type === 'gym' && l.type === 'crossfit')));
    if (!sessionId && !already && p.type !== 'other') {
      const { data } = await supabase.from('training_sessions').insert({
        user_id: userId, date: p.date, type: p.type, duration_min: p.duration_min, notes: note || p.title, source: 'challenge',
      }).select('id').single();
      sessionId = data?.id ?? null;
      await supabase.from('fitness_daily').upsert({ user_id: userId, date: p.date, workout: true, ...(p.type === 'walk' ? { evening_walk: true } : {}) }, { onConflict: 'user_id,date' });
    }
    await updatePlanned(p.id, { status: 'done', session_id: sessionId ?? already?.id ?? null, done_note: note ?? null });
    load();
  };

  /** "I did something else": log what was actually done and keep the plan entry as swapped. */
  const swapTo = async (p: PlannedSession, type: PlanType, minutes: number | null, note: string) => {
    if (!guard()) return;
    let sessionId: string | null = null;
    if (type !== 'other') {
      const { data } = await supabase.from('training_sessions').insert({
        user_id: userId, date: p.date, type, duration_min: minutes, notes: note || `Instead of ${p.title}`, source: 'challenge',
      }).select('id').single();
      sessionId = data?.id ?? null;
      await supabase.from('fitness_daily').upsert({ user_id: userId, date: p.date, workout: true, ...(type === 'walk' ? { evening_walk: true } : {}) }, { onConflict: 'user_id,date' });
    }
    await updatePlanned(p.id, { status: 'swapped', session_id: sessionId, done_note: `${type}${minutes ? ` ${minutes} min` : ''}${note ? ` · ${note}` : ''}` });
    load();
  };

  const moveTo = async (p: PlannedSession, date: string) => {
    await updatePlanned(p.id, { date, original_date: p.original_date ?? p.date });
  };

  const makeRest = async (p: PlannedSession) => updatePlanned(p.id, { status: 'rest' });
  const reopen = async (p: PlannedSession) => updatePlanned(p.id, { status: 'planned', done_note: null });

  const remove = async (p: PlannedSession) => {
    if (!guard()) return;
    setPlanned((cur) => cur.filter((x) => x.id !== p.id));
    await supabase.from('planned_sessions').delete().eq('id', p.id);
  };

  const addPlanned = async (date: string, type: PlanType, title: string, minutes: number | null, details: string) => {
    if (!guard() || !challenge) return;
    const { error: e } = await supabase.from('planned_sessions').insert({
      challenge_id: challenge.id, user_id: userId, date, type, title, duration_min: minutes, details,
    });
    if (e) setError('Could not add that session.');
    load();
  };

  return {
    loading, challenge, versions, planned, logged, stats, error, setError,
    reload: load, updatePlanned, markDone, swapTo, moveTo, makeRest, reopen, remove, addPlanned,
  };
}

export type ChallengeState = ReturnType<typeof useChallenge>;
