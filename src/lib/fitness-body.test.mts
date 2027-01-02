import assert from 'node:assert/strict';
import test from 'node:test';
import { fatAndLean, musclesForExercise, ringPct, weekMuscleSets } from './fitness-body.ts';
import type { TrainingSession } from './types.ts';

test('fat and lean come only from logged weight and body fat', () => {
  assert.deepEqual(fatAndLean(200, 20), { fatLb: 40, leanLb: 160 });
  assert.deepEqual(fatAndLean(200, null), { fatLb: null, leanLb: null });
});

test('ring progress stays empty without a value or a goal', () => {
  assert.equal(ringPct(null, 10000, 'min'), 0);
  assert.equal(ringPct(5000, null, 'min'), 0);
  assert.equal(ringPct(5000, 10000, 'min'), 0.5);
});

test('gym sets map onto muscle groups from the exercise name', () => {
  assert.deepEqual(musclesForExercise('Bench Press'), ['Chest']);
  assert.deepEqual(musclesForExercise('Barbell Back Squat'), ['Legs', 'Glutes']);
  const sessions = [{
    id: '1', user_id: 'u', date: '2027-01-02', type: 'gym', subtype: null,
    duration_min: null, distance_km: null, avg_hr: null, max_hr: null, rpe: null,
    rounds: null, work_sec: null, rest_sec: null, notes: null, created_at: '',
    exercises: [{ name: 'Bench Press', target_sets: 4, target_reps: 12, weight: 165, done: [true, true, true, false] }],
  }] as TrainingSession[];
  const week = weekMuscleSets(sessions, '2027-01-02');
  assert.equal(week.sets.Chest, 3);
  assert.equal(week.sets.Calves, 0);
});
