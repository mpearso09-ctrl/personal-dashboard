import type { FitnessDaily, FitnessGoals, TrainingSession } from './types.ts';
import { getWeekStart, shiftDate } from './utils.ts';
import {
  MUSCLE_GROUPS,
  normalizeExerciseName,
  resolveMuscleGroups,
  weeklyMuscleVolume,
  type MuscleGroup,
} from './fitness/muscle-groups.ts';
import { keepActiveSessions } from './training-sessions.ts';

export type MuscleId = MuscleGroup;

export const MUSCLE_ORDER: MuscleId[] = [...MUSCLE_GROUPS];

export const MUSCLE_LABELS: Record<MuscleId, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Core',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  other: 'Other',
};

function hasExercises(session: TrainingSession): boolean {
  return Array.isArray(session.exercises) && session.exercises.length > 0;
}

/**
 * Older sessions with no exercise rows: parse a known lift name and an explicit
 * set count from notes. A name with no set count is left out.
 */
function fallbackExercisesFromNotes(session: TrainingSession): {
  name: string;
  sets: { reps: number; weight_lb: number }[];
  muscle_groups: { group: MuscleGroup; role: 'primary' | 'secondary' }[];
}[] {
  const text = [session.notes, session.coach_notes].filter(Boolean).join(' · ');
  if (!text.trim()) return [];
  const hit = resolveMuscleGroups(text);
  const named = hit.known ? hit : knownNameInText(text);
  if (!named?.known) return [];
  const counted = text.match(/(\d+)\s*(?:x|×)\s*\d+/i) ?? text.match(/(\d+)\s*sets?\b/i);
  const setCount = counted ? Number(counted[1]) : 0;
  if (!Number.isFinite(setCount) || setCount <= 0) return [];
  const repsHit = text.match(/(?:x|×)\s*(\d+)/i);
  const reps = repsHit ? Number(repsHit[1]) : 1;
  return [{
    name: text,
    sets: Array.from({ length: setCount }, () => ({ reps: Number.isFinite(reps) && reps > 0 ? reps : 1, weight_lb: 0 })),
    muscle_groups: named.groups,
  }];
}

function knownNameInText(text: string) {
  const normalized = normalizeExerciseName(text);
  const words = normalized.split(' ');
  for (let len = Math.min(4, words.length); len >= 1; len--) {
    for (let i = 0; i <= words.length - len; i++) {
      const slice = words.slice(i, i + len).join(' ');
      const hit = resolveMuscleGroups(slice);
      if (hit.known) return hit;
    }
  }
  return null;
}

export function weekSessionsForVolume(sessions: TrainingSession[], today: string): TrainingSession[] {
  const monday = getWeekStart(today);
  const sunday = shiftDate(monday, 6);
  return keepActiveSessions(sessions).filter((session) => session.date >= monday && session.date <= sunday);
}

export function weekMuscleSets(sessions: TrainingSession[], today: string): {
  sets: Record<MuscleId, number>;
  detail: Record<MuscleId, string>;
  moreFocus: MuscleId | null;
  lessFocus: MuscleId | null;
} {
  const week = weekSessionsForVolume(sessions, today);
  const structured = week.filter(hasExercises);
  const older = week.filter((session) => !hasExercises(session));
  const volume = weeklyMuscleVolume([
    ...structured,
    ...older.flatMap((session) => {
      const parsed = fallbackExercisesFromNotes(session);
      return parsed.length ? [{ exercises: parsed }] : [];
    }),
  ]);

  const sets = Object.fromEntries(MUSCLE_ORDER.map((id) => [id, volume[id].sets])) as Record<MuscleId, number>;
  const ranked = MUSCLE_ORDER.filter((id) => id !== 'other');
  const values = ranked.map((id) => sets[id]);
  const max = Math.max(0, ...values);
  const min = Math.min(...values);
  const moreFocus = max > 0 && min < max ? ranked.find((id) => sets[id] === min) ?? null : null;
  const lessFocus = max > 0 && min < max ? [...ranked].reverse().find((id) => sets[id] === max) ?? null : null;

  const detail = Object.fromEntries(MUSCLE_ORDER.map((id) => {
    const count = sets[id];
    if (!count) return [id, 'No logged sets this week'];
    const label = count === 1 ? '1 set' : `${Number.isInteger(count) ? count : count.toFixed(1)} sets`;
    return [id, `${label} this week`];
  })) as Record<MuscleId, string>;

  return { sets, detail, moreFocus, lessFocus };
}

export function latestOnOrBefore(history: FitnessDaily[], date: string, field: keyof FitnessDaily): FitnessDaily | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const row = history[i];
    if (row.date <= date && row[field] != null) return row;
  }
  return null;
}

export function firstLogged(history: FitnessDaily[], field: keyof FitnessDaily, from?: string): FitnessDaily | null {
  return history.find((row) => row[field] != null && (!from || row.date >= from)) ?? null;
}

export function fatAndLean(weight: number | null, bodyFatPct: number | null): { fatLb: number | null; leanLb: number | null } {
  if (weight == null || bodyFatPct == null) return { fatLb: null, leanLb: null };
  const fatLb = weight * bodyFatPct / 100;
  return { fatLb, leanLb: weight - fatLb };
}

export function ringPct(value: number | null | undefined, goal: number | null | undefined, kind: 'min' | 'max'): number {
  if (value == null || goal == null || goal <= 0) return 0;
  if (kind === 'max') return Math.max(0, Math.min(1, value / goal));
  return Math.max(0, Math.min(1, value / goal));
}

export function goalForRings(goals: FitnessGoals | null, plan?: { calories: number; protein: number } | null) {
  return {
    steps: goals?.steps_min ?? null,
    protein: plan?.protein ?? goals?.protein_min ?? null,
    calories: plan?.calories ?? goals?.calories_max ?? null,
    sleep: goals?.sleep_min ?? null,
  };
}

export function formatSetCount(count: number): string {
  return Number.isInteger(count) ? String(count) : count.toFixed(1);
}
