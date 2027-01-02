import test from 'node:test';
import assert from 'node:assert/strict';
import { cashFlow } from './pearson-metrics.ts';
const pay = {
  txn_date: '2027-01-01',
  amount: -1000,
  category_id: 'i',
  entity: 'personal',
  currency: 'CAD',
};
const food = { ...pay, category_id: 'f', amount: 90 };
const cats = [
  {
    id: 'i',
    name: 'Pay',
    entity: 'personal',
    status: 'active',
    kind: 'income',
  },
  {
    id: 'f',
    name: 'Food',
    entity: 'personal',
    status: 'active',
    kind: 'spending',
  },
];
const plans = [
  {
    month: '2027-01-01',
    category_id: 'f',
    entity: 'personal',
    budget_amount: 100,
    actual_amount: 75,
  },
];
test('cash-flow isolates period, currency and entity and refunds offset budget spending', () => {
  const c = cashFlow(
    [
      pay,
      food,
      { ...food, amount: -15 },
      { ...food, currency: 'USD' },
      { ...food, entity: 'mmp' },
      { ...food, txn_date: '2026-12-31' },
    ],
    cats,
    plans,
    '2027-01',
    'personal',
    'CAD',
  );
  assert.deepEqual(
    [c.count, c.incoming, c.outgoing, c.net, c.used, c.target],
    [3, 1015, 90, 925, 75, 100],
  );
  assert.equal(c.trend.at(-1)?.net, 925);
});
test('posted amounts replace manual actuals even when net zero', () => {
  assert.equal(
    cashFlow(
      [food, { ...food, amount: -90 }],
      cats,
      plans,
      '2027-01',
      'personal',
      'CAD',
    ).used,
    0,
  );
  assert.equal(
    cashFlow([], cats, plans, '2027-01', 'personal', 'CAD').used,
    75,
  );
  assert.equal(
    cashFlow([], cats, plans, '2027-01', 'personal', 'USD').target,
    0,
  );
});
