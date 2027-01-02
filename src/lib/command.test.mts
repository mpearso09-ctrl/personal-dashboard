import test from 'node:test';
import assert from 'node:assert/strict';
import { startDay, coverage, months, projection, classify } from './command.ts';
const d = '2027-01-02';
const w = {
  date: '2027-01-01',
  id: 'a',
  type: 'gym',
  duration_min: 34,
  exercises: [
    { name: 'bench press', sets: [1, 2, 3] },
    { name: 'bench press', sets: [1] },
  ],
};
test('Halifax calendar ranges cross the year', () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => startDay(d, i)),
    ['2026-12-28', '2027-01-01', '2026-12-27', '2026-12-04'],
  );
  assert.deepEqual(months(d), ['2026-10', '2026-11', '2026-12']);
});
test('one session per muscle, sets retained and secondary half', () => {
  const x = coverage([w, { ...w, date: '2026-12-31' }], d, 1);
  assert.equal(x.groups[0].primary, 1);
  assert.equal(x.groups[0].volume, 4);
  assert.equal(x.groups[2].score, 0.5);
  assert.equal(x.groups[4].color, '#ff5366');
  assert.equal(
    coverage([w, { ...w, date: '2026-12-31' }], d, 0).groups[0].total,
    2,
  );
});
test('unknown is not inactivity', () =>
  assert.equal(
    coverage([{ ...w, exercises: null }], d, 0).groups[0].color,
    '#8299ad',
  ));
test('five years at 0 percent', () =>
  assert.equal(projection(100, 50, 0)[60], 3100));
test('spending opens the right chart', () =>
  assert.equal(classify('How much did I spend on groceries?'), 'Groceries'));
test('partial logs retain known hits and keep absent groups unknown', () => {
  const x = coverage([w, { ...w, id: 'b', exercises: null }], d, 0);
  assert.equal(x.groups[0].total, 1);
  assert.equal(x.groups[4].color, '#8299ad');
  assert.equal(x.groups[0].color, '#ffcc4d');
});
test('explicit coach tags update each window independently', () => {
  const a = {
    ...w,
    exercises: [
      {
        name: 'custom',
        muscle_groups: [{ group: 'hamstrings', role: 'primary' }],
      },
    ],
  };
  const b = { ...a, date: '2026-12-20' };
  assert.equal(coverage([a, b], d, 2).groups[8].primary, 1);
  assert.equal(coverage([a, b], d, 3).groups[8].primary, 2);
});
