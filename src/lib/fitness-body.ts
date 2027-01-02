import type { FitnessDaily, FitnessGoals, TrainingSession } from './types.ts';
import { getWeekStart, shiftDate } from './utils.ts';

export type MuscleId = 'Chest' | 'Shoulders' | 'Arms' | 'Core' | 'Back' | 'Glutes' | 'Legs' | 'Calves';

export const MUSCLE_ORDER: MuscleId[] = ['Chest', 'Shoulders', 'Arms', 'Core', 'Back', 'Glutes', 'Legs', 'Calves'];

const EXERCISE_MUSCLES: { match: RegExp; muscles: MuscleId[] }[] = [
  { match: /bench/i, muscles: ['Chest'] },
  { match: /overhead|shoulder|ohp/i, muscles: ['Shoulders'] },
  { match: /curl|tricep|arm/i, muscles: ['Arms'] },
  { match: /crunch|plank|core|ab /i, muscles: ['Core'] },
  { match: /pulldown|row|pull-?up|lat /i, muscles: ['Back'] },
  { match: /squat|lunge|leg press|deadlift/i, muscles: ['Legs', 'Glutes'] },
  { match: /calf|calves/i, muscles: ['Calves'] },
  { match: /glute|hip thrust/i, muscles: ['Glutes'] },
];

export function musclesForExercise(name: string): MuscleId[] {
  const hit = EXERCISE_MUSCLES.find((row) => row.match.test(name));
  return hit?.muscles ?? [];
}

export function weekMuscleSets(sessions: TrainingSession[], today: string): {
  sets: Record<MuscleId, number>;
  detail: Record<MuscleId, string>;
} {
  const monday = getWeekStart(today);
  const sunday = shiftDate(monday, 6);
  const sets = Object.fromEntries(MUSCLE_ORDER.map((id) => [id, 0])) as Record<MuscleId, number>;
  const last: Record<MuscleId, { name: string; sets: number; reps: number; weight: number | null; date: string } | null> =
    Object.fromEntries(MUSCLE_ORDER.map((id) => [id, null])) as Record<MuscleId, null>;

  for (const session of sessions) {
    if (session.date < monday || session.date > sunday || session.type !== 'gym') continue;
    for (const exercise of session.exercises ?? []) {
      const done = exercise.done.filter(Boolean).length;
      if (!done) continue;
      for (const muscle of musclesForExercise(exercise.name)) {
        sets[muscle] += done;
        last[muscle] = {
          name: exercise.name,
          sets: done,
          reps: exercise.target_reps,
          weight: exercise.weight,
          date: session.date,
        };
      }
    }
  }

  const detail = Object.fromEntries(MUSCLE_ORDER.map((id) => {
    const row = last[id];
    if (!row) return [id, sets[id] ? `${sets[id]} sets this week` : 'No logged sets this week'];
    const load = row.weight != null ? ` at ${row.weight} lb` : '';
    const when = new Date(row.date + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long' });
    return [id, `${row.name}, ${row.sets} × ${row.reps}${load}. Last logged ${when}.`];
  })) as Record<MuscleId, string>;

  return { sets, detail };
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
