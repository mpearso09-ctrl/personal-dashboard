import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveMuscleGroups,
  unknownExerciseNames,
  weeklyMuscleVolume,
} from './muscle-groups.ts';

test('deadlift maps to hamstrings, glutes, and back as primary', () => {
  const hit = resolveMuscleGroups('Deadlift');
  assert.equal(hit.known, true);
  assert.deepEqual(hit.groups.filter((row) => row.role === 'primary').map((row) => row.group), ['hamstrings', 'glutes', 'back']);
});

test('aliases match case-insensitively', () => {
  assert.equal(resolveMuscleGroups('BENCH PRESS').known, true);
  assert.equal(resolveMuscleGroups('RDL').groups[0]?.group, 'hamstrings');
  assert.equal(resolveMuscleGroups('pull-ups').groups[0]?.group, 'back');
  assert.equal(resolveMuscleGroups('GHD sit-ups').groups[0]?.group, 'core');
  assert.equal(resolveMuscleGroups('KB swings').known, true);
  assert.equal(resolveMuscleGroups('Wall Balls').groups.some((row) => row.group === 'quads'), true);
});

test('unknown names map to other', () => {
  const hit = resolveMuscleGroups('Zercher squat');
  assert.equal(hit.known, false);
  assert.deepEqual(hit.groups, [{ group: 'other', role: 'primary' }]);
  assert.deepEqual(unknownExerciseNames([{ name: 'Zercher squat' }, { name: 'Deadlift' }]), ['Zercher squat']);
});

test('a muscle_groups override replaces the map', () => {
  const hit = resolveMuscleGroups('Zercher squat', ['quads', 'core']);
  assert.equal(hit.known, true);
  assert.deepEqual(hit.groups, [
    { group: 'quads', role: 'primary' },
    { group: 'core', role: 'secondary' },
  ]);
});

test('weekly volume counts primary fully and secondary at 0.5', () => {
  const volume = weeklyMuscleVolume([{
    exercises: [{
      name: 'Bench press',
      sets: [
        { reps: 5, weight_lb: 155 },
        { reps: 5, weight_lb: 155 },
      ],
      muscle_groups: [
        { group: 'chest', role: 'primary' },
        { group: 'shoulders', role: 'secondary' },
        { group: 'triceps', role: 'secondary' },
      ],
    }],
  }]);
  assert.equal(volume.chest.sets, 2);
  assert.equal(volume.chest.reps, 10);
  assert.equal(volume.chest.tonnage, 1550);
  assert.equal(volume.shoulders.sets, 1);
  assert.equal(volume.shoulders.reps, 5);
  assert.equal(volume.shoulders.tonnage, 775);
  assert.equal(volume.triceps.sets, 1);
});

test('bodyweight sets add reps and zero tonnage', () => {
  const volume = weeklyMuscleVolume([{
    exercises: [{
      name: 'GHD sit-ups',
      sets: Array.from({ length: 5 }, () => ({ reps: 10, weight_lb: 0 })),
      muscle_groups: [
        { group: 'core', role: 'primary' },
        { group: 'hamstrings', role: 'secondary' },
      ],
    }],
  }]);
  assert.equal(volume.core.sets, 5);
  assert.equal(volume.core.reps, 50);
  assert.equal(volume.core.tonnage, 0);
  assert.equal(volume.hamstrings.sets, 2.5);
  assert.equal(volume.hamstrings.reps, 25);
});
