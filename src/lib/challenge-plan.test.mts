import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculatePlan, mifflinStJeor, scheduleFromHistory, planStreak, weekRing, isKept,
  weekNumber, weightTrendPerWeek, earnedBadges, type PlanInputs,
} from './challenge-plan.ts';

const base: PlanInputs = {
  focus: 'fat_loss', weightLbs: 200, heightCm: 180, age: 45, sex: 'male', activity: 'moderate',
  observedIntake: null, weightTrendLbsPerWeek: null, targetMinLbs: 185, targetMaxLbs: 190,
  weeksAvailable: 15, caloriesOverride: null, proteinOverride: null, fatOverride: null, fiberOverride: null,
};

test('Mifflin-St Jeor matches the published formula', () => {
  // 200 lb = 90.72 kg → 907.2 + 1125 - 225 + 5 = 1812.2
  assert.equal(Math.round(mifflinStJeor(200, 180, 45, 'male')), 1812);
});

test('fat-loss plan: 4/4/9 macros add back up to the calorie target', () => {
  const r = calculatePlan(base);
  assert.ok(r.ok, r.problems.join('; '));
  const { calories, protein, fat, carbs } = r.raw!;
  assert.ok(Math.abs(protein * 4 + fat * 9 + carbs * 4 - calories) < 0.01);
  assert.equal(r.maintenanceSource, 'formula');
  // 200 → 187.5 over 15 weeks = 0.83 lb/week → planned 0.8
  assert.equal(r.plannedRateLbs, 0.8);
});

test('observed intake and trend beat the formula', () => {
  const r = calculatePlan({ ...base, observedIntake: 2400, weightTrendLbsPerWeek: -0.5 });
  assert.equal(r.maintenanceSource, 'observed');
  assert.equal(r.maintenance, 2650); // 2400 + 0.5*3500/7
});

test('aggressive deadline is flagged and not forced', () => {
  const r = calculatePlan({ ...base, targetMinLbs: 160, targetMaxLbs: 165 });
  assert.ok(r.flags.some((f) => /aggressive/.test(f)));
  assert.equal(r.plannedRateLbs, 2); // capped at 1% of 200 lb
  assert.ok(r.neededRateLbs! > 2);
});

test('impossible macro combination is rejected', () => {
  const r = calculatePlan({ ...base, caloriesOverride: 1500, proteinOverride: 250, fatOverride: 80 });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /more than/.test(p)));
});

test('missing inputs ask for information instead of guessing', () => {
  const r = calculatePlan({ ...base, heightCm: null, age: null, sex: null });
  assert.equal(r.ok, false);
  assert.ok(r.problems.length > 0);
  const manual = calculatePlan({ ...base, heightCm: null, age: null, sex: null, caloriesOverride: 2100 });
  assert.ok(manual.ok);
  assert.equal(manual.targets!.calories, 2100);
});

test('starter week comes from repeated weekdays; walks are not planned', () => {
  const s = (date: string, type: string, km: number | null = null, dur = 45) => ({ date, type, duration_min: dur, distance_km: km });
  const week = scheduleFromHistory([
    s('2026-11-02', 'crossfit'), s('2026-11-09', 'crossfit'), s('2026-11-16', 'crossfit'), // Mondays
    s('2026-11-08', 'run', 17, 90), s('2026-11-15', 'run', 16, 88), // Sundays
    s('2026-11-03', 'walk'), s('2026-11-10', 'walk'), s('2026-11-17', 'walk'),
    s('2026-11-05', 'gym'), // once only
  ]);
  assert.deepEqual(week.map((d) => [d.dow, d.type, d.title]), [[1, 'crossfit', 'CrossFit class'], [7, 'run', 'Long run']]);
});

test('streak: rest days count, a missed planned day breaks it, CrossFit satisfies gym', () => {
  const planned = [
    { date: '2026-12-01', type: 'gym', status: 'planned' },
    { date: '2026-12-03', type: 'run', status: 'planned' },
    { date: '2026-12-05', type: 'run', status: 'planned' },
  ];
  const logged = [{ date: '2026-12-01', type: 'crossfit' }, { date: '2026-12-05', type: 'run' }];
  assert.ok(isKept(planned[0], logged));
  // 12-01 kept, 12-02 rest, 12-03 missed, 12-04 rest, 12-05 kept, 12-06 rest → current 3 at 12-07
  assert.deepEqual(planStreak('2026-12-01', '2026-12-07', planned, logged), { current: 3, best: 3 });
});

test('moving a session keeps history; a rest day needs no workout', () => {
  const planned = [{ date: '2026-12-04', type: 'run', status: 'done' }]; // moved Thu → Fri, completed
  assert.deepEqual(weekRing('2026-11-30', planned, []), { done: 1, total: 1 });
  assert.deepEqual(weekRing('2026-11-30', [{ date: '2026-12-03', type: 'run', status: 'rest' }], []), { done: 0, total: 0 });
});

test('week number and weight trend', () => {
  assert.equal(weekNumber('2026-12-02', '2026-12-02'), 1);
  assert.equal(weekNumber('2026-12-02', '2026-12-07'), 2);
  const pts = [0, 4, 8, 12, 16].map((d, i) => ({ date: `2026-11-${String(1 + d).padStart(2, '0')}`, weight: 200 - i * 0.5 }));
  assert.equal(weightTrendPerWeek(pts)!.toFixed(3), '-0.875');
  assert.equal(weightTrendPerWeek(pts.slice(0, 3)), null); // too few weigh-ins
});

test('badges', () => {
  const b = earnedBadges('2026-12-01', '2026-12-20', [], [{ date: '2026-12-02', type: 'run' }], 7, 1).map((x) => x.key);
  assert.deepEqual(b, ['first', 'streak7', 'pr']);
});

import { weeklyReview, type WeekData } from './challenge-plan.ts';

const wk = (weekStart: string, weights: number[], extra: Partial<WeekData> = {}): WeekData => ({ weekStart, weights, foodDays: 5, sessionsDone: 4, sessionsPlanned: 5, energy: [4, 4, 3], ...extra });

test('review: sparse data asks for more observations', () => {
  const r = weeklyReview([wk('2026-11-23', [200, 200, 200]), wk('2026-11-30', [199], { foodDays: 1 })], 0.8);
  assert.equal(r.proposal.kind, 'need_data');
});

test('review: on pace holds steady', () => {
  const r = weeklyReview([wk('2026-11-23', [200, 200.2, 199.8]), wk('2026-11-30', [199.3, 199.1, 199.2])], 0.8);
  assert.equal(r.proposal.kind, 'hold');
});

test('review: one unusual weigh-in never triggers a calorie change', () => {
  const r = weeklyReview([
    wk('2026-11-16', [201, 201, 201]),
    wk('2026-11-23', [200.2, 200.2, 200.2]),
    wk('2026-11-30', [199.4, 199.4, 205.0]), // one spike after a salty dinner
  ], 0.8);
  assert.notEqual(r.proposal.kind, 'adjust_calories');
});

test('review: two logged weeks slower than plan propose one change', () => {
  const r = weeklyReview([wk('2026-11-16', [201, 201, 201]), wk('2026-11-23', [201, 200.9, 201]), wk('2026-11-30', [200.9, 201, 200.8])], 0.8);
  assert.equal(r.proposal.kind, 'adjust_calories');
  assert.equal(r.proposal.calorieChange, -100);
});

test('review: falling energy reviews food and load before any cut', () => {
  const r = weeklyReview([wk('2026-11-16', [201, 201, 201]), wk('2026-11-23', [201, 201, 201], { energy: [4, 4, 4] }), wk('2026-11-30', [201, 201, 201], { energy: [2, 3, 2] })], 0.8);
  assert.equal(r.proposal.kind, 'review_load');
});
