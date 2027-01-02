import assert from 'node:assert/strict';
import test from 'node:test';
import { parseExercises, parseLogWorkout } from './coach-workout.ts';

test('shorthand expands to identical sets', () => {
  const parsed = parseExercises([{ name: 'Deadlift', sets_count: 5, reps: 5, weight_lb: 225 }]);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.exercises[0]?.sets.length, 5);
  assert.deepEqual(parsed.exercises[0]?.sets[0], { reps: 5, weight_lb: 225 });
  assert.equal(parsed.exercises[0]?.muscle_groups.some((row) => row.group === 'hamstrings' && row.role === 'primary'), true);
});

test('full sets keep per-set notes and bodyweight', () => {
  const parsed = parseExercises([{
    name: 'GHD sit-ups',
    notes: '5-min EMOM',
    sets: [{ reps: 10, weight_lb: 0, notes: 'strict' }],
  }]);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.exercises[0]?.sets[0]?.weight_lb, 0);
  assert.equal(parsed.exercises[0]?.sets[0]?.notes, 'strict');
  assert.equal(parsed.exercises[0]?.notes, '5-min EMOM');
});

test('unknown exercise names are reported', () => {
  const parsed = parseExercises([{ name: 'Zercher squat', sets_count: 3, reps: 5, weight_lb: 135 }]);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.unknown, ['Zercher squat']);
  assert.deepEqual(parsed.exercises[0]?.muscle_groups, [{ group: 'other', role: 'primary' }]);
});

test('invalid exercises return a clear error', () => {
  const missingName = parseExercises([{ sets_count: 5, reps: 5, weight_lb: 225 }]);
  assert.equal(missingName.ok, false);
  if (missingName.ok) return;
  assert.match(missingName.error, /name is required/);

  const badReps = parseExercises([{ name: 'Bench press', sets: [{ reps: 5.5, weight_lb: 155 }] }]);
  assert.equal(badReps.ok, false);
  if (badReps.ok) return;
  assert.match(badReps.error, /reps must be an integer/);

  const missingWeight = parseExercises([{ name: 'Bench press', sets: [{ reps: 5 }] }]);
  assert.equal(missingWeight.ok, false);
  if (missingWeight.ok) return;
  assert.match(missingWeight.error, /weight_lb is required/);
});

test('log_workout stays backward compatible without exercises', () => {
  const parsed = parseLogWorkout({
    type: 'run',
    duration_min: 45,
    distance_km: 7.5,
    notes: 'easy',
    date: '2026-12-01',
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.type, 'run');
  assert.equal(parsed.value.exercises, null);
  assert.equal(parsed.value.duration_min, 45);
});

test('strength type aliases to gym', () => {
  const parsed = parseLogWorkout({ type: 'strength', exercises: [{ name: 'Back squat', sets_count: 5, reps: 5, weight_lb: 185 }] });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.type, 'gym');
  assert.equal(parsed.value.exercises?.length, 1);
});
