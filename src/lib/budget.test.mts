import assert from 'node:assert/strict';
import test from 'node:test';
import {
  categorySpend,
  daysInMonth,
  expectedPace,
  isActiveStatus,
  latestByAccount,
  matchesEntity,
  monthEnd,
  payoffMonth,
  payoffMonths,
  paymentForDebt,
  shiftMonth,
} from './budget.ts';

test('month length and the last calendar day stay on the first-of-month key', () => {
  assert.equal(daysInMonth('2027-01-01'), 31);
  assert.equal(daysInMonth('2027-02-01'), 28);
  assert.equal(daysInMonth('2028-02-01'), 29);
  assert.equal(monthEnd('2027-04-01'), '2027-04-30');
  assert.equal(shiftMonth('2026-12-01', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-01', -1), '2026-12-01');
});

test('pace is budget times the day of the month over the days in that month', () => {
  assert.equal(expectedPace(310, '2027-01-01', '2027-01-10'), 100);
  assert.equal(expectedPace(310, '2026-12-01', '2027-01-10'), 310);
  assert.equal(expectedPace(310, '2027-02-01', '2027-01-10'), 0);
});

test('payoff uses the planned payment, then the minimum, and names the month', () => {
  assert.equal(paymentForDebt(40, 25), 40);
  assert.equal(paymentForDebt(0, 25), 25);
  assert.equal(paymentForDebt(null, null), null);
  assert.equal(payoffMonths(1200, 0, 100), 12);
  assert.equal(payoffMonth('2027-01-01', 100, 0, 100), '2027-01-01');
  assert.equal(payoffMonth('2027-01-01', 1200, 0, 100), '2027-12-01');
  assert.equal(payoffMonths(1000, 12, 10), null);
  assert.equal(payoffMonth('2027-01-01', 1000, 12, 10), null);
});

test('entity filter and archived rows stay out of the lists', () => {
  assert.equal(matchesEntity('mmp', 'mmp'), true);
  assert.equal(matchesEntity('personal', 'frameworks'), false);
  assert.equal(matchesEntity(null, 'personal'), true);
  assert.equal(matchesEntity('frameworks', 'all'), true);
  assert.equal(isActiveStatus(undefined), true);
  assert.equal(isActiveStatus('active'), true);
  assert.equal(isActiveStatus('archived'), false);
});

test('category spend uses transactions, and the rolled-up actual when there are none', () => {
  assert.equal(categorySpend([{ amount: 40, is_transfer: false }, { amount: -5, is_transfer: false }, { amount: 100, is_transfer: true }], 0), 35);
  assert.equal(categorySpend([], 18), 18);
});

test('latest balance keeps the newest date for each account', () => {
  const latest = latestByAccount([
    { account_id: 'a', date: '2027-01-02', balance: 10 },
    { account_id: 'a', date: '2027-01-05', balance: 12 },
    { account_id: 'b', date: '2027-01-01', balance: '4.50' },
  ]);
  assert.equal(latest.get('a'), 12);
  assert.equal(latest.get('b'), 4.5);
});
