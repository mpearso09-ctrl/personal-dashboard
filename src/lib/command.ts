import { resolveMuscleGroups } from './fitness/muscle-groups.ts';
export const muscles = [
  'Chest',
  'Shoulders',
  'Arms',
  'Core',
  'Back',
  'Quads',
  'Glutes',
  'Calves',
  'Hamstrings',
];
export const exercises = [
  'Push-ups',
  'Strict press',
  'Curls and extensions',
  'Dead bugs',
  'Rows',
  'Front squats',
  'Hip bridges',
  'Calf raises',
  'Romanian deadlifts',
];
export const periods = ['This week', 'This month', '7 days', '30 days'];
export function shift(d: string, n: number) {
  const x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
export function startDay(d: string, i: number) {
  return i === 1
    ? d.slice(0, 8) + '01'
    : shift(
        d,
        i === 0
          ? -((new Date(d + 'T12:00Z').getUTCDay() + 6) % 7)
          : i === 2
            ? -6
            : -29,
      );
}
export function months(d: string) {
  return Array.from({ length: 3 }, (_, i) =>
    new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 4 + i, 1))
      .toISOString()
      .slice(0, 7),
  );
}
type Move = {
  name?: string;
  muscle_groups?: Array<string | { group: string; role: string }>;
  sets?: unknown[];
};
export type Workout = {
  id: string;
  date: string;
  type: string;
  duration_min: number | null;
  exercises: Move[] | null;
};
export function coverage(rows: Workout[], day: string, period: number) {
  const from = startDay(day, period);
  const sessions = rows
    .filter((r) => r.date >= from && r.date <= day)
    .map((r) => {
      const hits = muscles.map(() => 0),
        sets = muscles.map(() => 0);
      let unknown = !Array.isArray(r.exercises) || !r.exercises.length;
      for (const m of Array.isArray(r.exercises) ? r.exercises : []) {
        const list =
          Array.isArray(m?.muscle_groups) && m.muscle_groups.length
            ? m.muscle_groups
            : resolveMuscleGroups(String(m?.name || '')).groups;
        const v = muscles.map(() => 0);
        list.forEach((tag, j) => {
          const name = String(
            typeof tag === 'string' ? tag : tag?.group,
          ).toLowerCase();
          const k = muscles.findIndex(
            (n) =>
              n.toLowerCase() === name ||
              (n === 'Arms' && ['biceps', 'triceps'].includes(name)),
          );
          if (k < 0) {
            unknown = true;
            return;
          }
          v[k] = Math.max(
            v[k],
            (typeof tag === 'string' ? j > 0 : tag.role === 'secondary')
              ? 0.5
              : 1,
          );
        });
        v.forEach((x, i) => {
          hits[i] = Math.max(hits[i], x);
          sets[i] += x * (Array.isArray(m.sets) ? m.sets.length : 0);
        });
      }
      return { ...r, hits, sets, unknown };
    });
  const missing = sessions.filter((x) => x.unknown).length;
  const goal =
    period >= 2
      ? [0, 0, 2, 9][period]
      : Math.ceil(
          (((Date.parse(day) - Date.parse(from) + 86400000) / 86400000) * 2) /
            7,
        );
  const groups = muscles.map((name, i) => {
    const total = sessions.filter((x) => x.hits[i]).length,
      primary = sessions.filter((x) => x.hits[i] === 1).length;
    const volume = sessions.reduce((s, x) => s + x.sets[i], 0);
    const score = (total + primary) / 2;
    const color = !total
      ? missing || !sessions.length
        ? '#8299ad'
        : '#ff5366'
      : score < goal
        ? '#ffcc4d'
        : score >= goal * 1.5
          ? '#47ffb8'
          : '#39ddff';
    return { name, i, total, primary, volume, score, color };
  });
  return { from, sessions, missing, goal, groups };
}
export function projection(base: number, cash: number, rate: number) {
  let v = base;
  return Array.from({ length: 61 }, (_, i) =>
    i === 0 ? v : (v = v * (1 + rate / 1200) + cash),
  );
}
export function classify(q: string) {
  if (/groc|supermarket|food spend/i.test(q)) return 'Groceries';
  if (/forecast|net worth/i.test(q)) return 'Forecast';
  if (/muscle|training|workout|exercise/i.test(q)) return 'Training';
  if (/connect|sync|feed|health check/i.test(q)) return 'Connections';
  if (/prompt|roi|ai hour|saved/i.test(q)) return 'AI return';
  if (/task|priorit|overdue/i.test(q)) return 'Decisions';
  if (/brain|obsidian/i.test(q)) return 'Brain';
  return '';
}
