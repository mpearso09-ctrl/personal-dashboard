import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountBalanceSeries,
  addMonths,
  advanceCadence,
  allowanceOwner,
  buildPaceSeries,
  categoryGroup,
  categorySpend,
  compareGroups,
  daysInMonth,
  debtBalanceSeries,
  expectedPace,
  isActiveStatus,
  isShortSavingsDecision,
  isShortSavingsSweep,
  latestByAccount,
  latestNetWorthItems,
  matchesEntity,
  monthEnd,
  netWorthSeries,
  payoffMonth,
  payoffMonths,
  paymentForDebt,
  projectOccurrences,
  shiftMonth,
  summedLatestBalance,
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

test('cadence steps clamp month ends and bill projection stops at ends_on', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(advanceCadence('2027-01-01', 'weekly'), '2027-01-08');
  assert.equal(advanceCadence('2027-03-15', 'quarterly'), '2027-06-15');
  const weekly = projectOccurrences(
    { next_due_date: '2027-12-01', cadence: 'weekly', ends_on: '2027-12-08', amount: 20, direction: 'out', status: 'active' },
    '2027-12-01',
    '2027-12-14',
  );
  assert.deepEqual(weekly.map((row) => row.date), ['2027-12-01', '2027-12-08']);
  const caughtUp = projectOccurrences(
    { next_due_date: '2027-01-01', cadence: 'biweekly', ends_on: null, amount: 10, direction: 'in', status: 'active' },
    '2027-01-20',
    '2027-02-02',
  );
  assert.deepEqual(caughtUp.map((row) => row.date), ['2027-01-29']);
  assert.equal(caughtUp[0].direction, 'in');
  assert.equal(projectOccurrences(
    { next_due_date: '2027-01-01', cadence: 'monthly', amount: 5, status: 'cancelled' },
    '2027-01-01',
    '2027-01-31',
  ).length, 0);
});

test('pace projection stops at today and debt months stay empty instead of bridging the gap', () => {
  const series = buildPaceSeries('2026-01-01', '2026-01-10', 310, new Map([['2026-01-01', 10]]));
  assert.equal(series[9].actual, 10);
  assert.equal(series[10].actual, null);
  assert.equal(series[9].projected, 10);
  assert.equal(series[30].projected, 31);
  assert.equal(series[0].ideal, 10);
  const gaps = debtBalanceSeries(
    [
      { debtId: 'a', asOf: '2026-01-15', balance: 100, active: true },
      { debtId: 'a', asOf: '2026-03-15', balance: 80, active: true },
      { debtId: 'b', asOf: '2026-01-20', balance: 50, active: true },
      { debtId: 'b', asOf: '2026-02-01', balance: 40, active: true },
      { debtId: 'a', asOf: '2026-03-01', balance: 90, active: false },
    ],
    ['a', 'b'],
  );
  assert.deepEqual(gaps.map((row) => row.month), ['2026-01', '2026-02', '2026-03']);
  assert.equal(gaps[1].values.a, null);
  assert.equal(gaps[2].values.a, 80);
  assert.equal(gaps[2].values.b, null);
});

test('net worth uses curated entries, keeps estimate gaps, and ignores every account balance', () => {
  const series = netWorthSeries(
    [
      { month: '2026-01-01', value: 10, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: true },
      { month: '2026-02-01', value: 20, isEstimate: true, itemType: 'asset', itemEntity: 'personal', active: true },
      { month: '2026-03-01', value: 30, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: true },
      { month: '2026-03-01', value: 5, isEstimate: false, itemType: 'liability', itemEntity: 'personal', active: true },
      { month: '2026-03-01', value: 400, isEstimate: false, itemType: 'asset', itemEntity: 'frameworks', active: true },
      { month: '2026-03-01', value: 999, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: false },
    ],
    'personal',
  );
  assert.deepEqual(series, [
    { month: '2026-01', recorded: 10, estimate: null },
    { month: '2026-02', recorded: null, estimate: 20 },
    { month: '2026-03', recorded: 25, estimate: null },
  ]);
});

test('chequing and sparklines stay on the personal allow-list', () => {
  const accounts = [
    { id: 'cheq', last4: '5422', entity: 'personal', status: 'active' },
    { id: 'joint', last4: '1185', entity: 'personal', status: 'active' },
    { id: 'short', last4: '0870', entity: 'personal', status: 'active' },
    { id: 'fw', last4: '1719', entity: 'personal', status: 'active' },
    { id: 'mmp', last4: '3220', entity: 'mmp', status: 'active' },
  ];
  const balances = [
    { accountId: 'cheq', date: '2026-12-01', balance: 200 },
    { accountId: 'joint', date: '2026-12-02', balance: 50 },
    { accountId: 'short', date: '2026-12-02', balance: 80 },
    { accountId: 'fw', date: '2026-12-02', balance: 50000 },
    { accountId: 'mmp', date: '2026-12-02', balance: 9000 },
  ];
  assert.equal(summedLatestBalance(accounts, balances, ['5422', '1185'], 'personal'), 250);
  assert.equal(summedLatestBalance(accounts, balances, ['5422', '1185'], 'frameworks'), 0);
  assert.deepEqual(accountBalanceSeries(accounts, balances, ['0870'], 'all'), [{ date: '2026-12-02', balance: 80 }]);
  assert.equal(accountBalanceSeries(accounts, balances, ['1719', '3220'], 'all').length, 0);
});

test('the latest net worth month lists each item and marks estimates', () => {
  const latest = latestNetWorthItems([
    { month: '2026-11-01', value: 10, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: true, itemId: 'cash', itemName: 'Cash' },
    { month: '2026-12-01', value: 20, isEstimate: true, itemType: 'asset', itemEntity: 'personal', active: true, itemId: 'shares', itemName: 'Shares' },
    { month: '2026-12-01', value: 5, isEstimate: false, itemType: 'liability', itemEntity: 'personal', active: true, itemId: 'loan', itemName: '' },
    { month: '2026-12-01', value: 99, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: false, itemId: 'old', itemName: 'Archived' },
    { month: '2026-12-01', value: 1000, isEstimate: false, itemType: 'asset', itemEntity: 'frameworks', active: true, itemId: 'biz', itemName: 'Business' },
  ], 'personal');
  assert.equal(latest?.month, '2026-12');
  assert.deepEqual(latest?.items.map((item) => [item.name, item.value, item.isEstimate]), [
    ['Shares', 20, true],
    ['Unnamed', 5, false],
  ]);
});

test('known groups keep their names and unknown groups stay themselves', () => {
  assert.equal(categoryGroup('household'), 'Household');
  assert.equal(categoryGroup('Allowances'), 'Allowances');
  assert.equal(categoryGroup('  Pets  '), 'Pets');
  assert.equal(categoryGroup(null), 'Other');
  assert.equal(categoryGroup('   '), 'Other');
  assert.ok(compareGroups('Housing', 'Household') < 0);
  assert.ok(compareGroups('Food', 'Allowances') < 0);
  assert.ok(compareGroups('Allowances', 'Savings and investing') < 0);
  assert.ok(compareGroups('Other', 'Hobbies') < 0);
  assert.ok(compareGroups('Hobbies', 'Pets') < 0);
  assert.equal(isShortSavingsSweep({ name: 'Short Savings 0870' }), true);
  assert.equal(isShortSavingsSweep({ name: 'Short Savings', external_key: 'cat:savings-short' }), true);
  assert.equal(isShortSavingsSweep({ name: 'Gifts & holidays (from Short Savings)' }), false);
  assert.equal(isShortSavingsDecision({ name: 'Gifts & holidays (from Short Savings)' }), true);
  assert.equal(isShortSavingsDecision({ name: 'Short Savings 0870' }), false);
  assert.equal(isShortSavingsDecision({ name: 'Move from Short Savings', kind: 'transfer' }), false);
  assert.equal(allowanceOwner("Mike's Allowance"), 'mike');
  assert.equal(allowanceOwner('Melissa’s Allowance'), 'melissa');
  assert.equal(allowanceOwner('Groceries'), null);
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
