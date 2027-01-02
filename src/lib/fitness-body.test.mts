import assert from 'node:assert/strict';
import test from 'node:test';
import { fatAndLean, ringPct, weekMuscleSets } from './fitness-body.ts';
import type { TrainingSession } from './types.ts';

function session( partial: Partial<TrainingSession> & Pick<TrainingSession, 'id' | 'date'>): TrainingSession {
  return {
    user_id: 'u', type: 'gym', subtype: null, duration_min: null, distance_km: null,
    avg_hr: null, max_hr: null, rpe: null, rounds: null, work_sec: null, rest_sec: null,
    exercises: null, notes: null, created_at: '', ...partial,
  };
}

test('fat and lean come only from logged weight and body fat', () => {
  assert.deepEqual(fatAndLean(200, 20), { fatLb: 40, leanLb: 160 });
  assert.deepEqual(fatAndLean(200, null), { fatLb: null, leanLb: null });
});

test('ring progress stays empty without a value or a goal', () => {
  assert.equal(ringPct(null, 10000, 'min'), 0);
  assert.equal(ringPct(5000, null, 'min'), 0);
  assert.equal(ringPct(5000, 10000, 'min'), 0.5);
});

test('weekly muscle sets use structured exercises and skip removed sessions', () => {
  const week = weekMuscleSets([
    session({
      id: '1', date: '2027-01-02',
      exercises: [{
        name: 'Bench press',
        sets: [{ reps: 5, weight_lb: 155 }, { reps: 5, weight_lb: 155 }],
        muscle_groups: [
          { group: 'chest', role: 'primary' },
          { group: 'shoulders', role: 'secondary' },
        ],
      }],
    }),
    session({
      id: '2', date: '2027-01-02', removed_at: '2027-01-02T12:00:00Z',
      exercises: [{
        name: 'Bench press',
        sets: [{ reps: 5, weight_lb: 155 }],
        muscle_groups: [{ group: 'chest', role: 'primary' }],
      }],
    }),
  ], '2027-01-02');
  assert.equal(week.sets.chest, 2);
  assert.equal(week.sets.shoulders, 1);
  assert.equal(week.sets.calves, 0);
  assert.equal(week.moreFocus, 'back');
  assert.equal(week.lessFocus, 'chest');
});

test('legacy gym rows still count through the volume helper name map', () => {
  const week = weekMuscleSets([
    session({
      id: '1', date: '2027-01-02',
      exercises: [{ name: 'Bench Press', target_sets: 4, target_reps: 12, weight: 165, done: [true, true, true, false] }],
    }),
  ], '2027-01-02');
  assert.equal(week.sets.chest, 3);
  assert.equal(week.sets.shoulders, 1.5);
});

test('sessions with no exercises do not invent set counts from notes', () => {
  const week = weekMuscleSets([
    session({ id: '1', date: '2027-01-02', notes: 'Bench press' }),
  ], '2027-01-02');
  assert.equal(week.sets.chest, 0);
  assert.equal(week.moreFocus, null);
});

test('older sessions with no exercises can use a named lift and set count from notes', () => {
  const week = weekMuscleSets([
    session({ id: '1', date: '2027-01-02', notes: 'Bench press 3x8' }),
  ], '2027-01-02');
  assert.equal(week.sets.chest, 3);
});
