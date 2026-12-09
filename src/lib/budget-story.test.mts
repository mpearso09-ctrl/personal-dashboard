import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBudgetStory, type BudgetStoryInput } from './budget-story.ts';

function input(overrides: Partial<BudgetStoryInput> = {}): BudgetStoryInput {
  return {
    month: '2026-12-01',
    today: '2026-12-08',
    entity: 'all',
    showDividends: false,
    viewerId: 'mike',
    categories: [
      { id: 'short', name: 'Short Savings', kind: 'savings', entity: 'personal', status: 'active', external_key: 'cat:savings-short', category_group: 'Savings and investing', monthly_amount: 400 },
      { id: 'coffee', name: 'Coffee', kind: 'spending', entity: 'personal', status: 'active', funded_from: 'short_savings_0870', category_group: 'Fun money', group_sort: 2, monthly_amount: 150 },
      { id: 'dining', name: 'Dining out', kind: 'spending', entity: 'personal', status: 'active', funded_from: 'short_savings_0870', category_group: 'Fun money', group_sort: 1, monthly_amount: 250 },
      { id: 'food', name: 'Groceries', kind: 'spending', entity: 'personal', status: 'active', category_group: 'Food', monthly_amount: 500 },
      { id: 'save', name: 'Investing', kind: 'savings', entity: 'personal', status: 'active', category_group: 'Savings and investing', monthly_amount: 200 },
      { id: 'mike-allow', name: "Mike's Allowance", kind: 'spending', entity: 'personal', status: 'active', category_group: 'Savings and investing', monthly_amount: 80 },
      { id: 'div-in', name: 'Frameworks Dividend', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', monthly_amount: 1000 },
      { id: 'div-out', name: 'Frameworks Dividend', kind: 'spending', entity: 'frameworks', status: 'active', category_group: 'Business & reimbursable', monthly_amount: 1000 },
      { id: 'pay', name: 'Salary', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', group_sort: 1, monthly_amount: 4000 },
      { id: 'bonus', name: 'Protocase Profit Share', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', monthly_amount: 0 },
      { id: 'xfer', name: 'Move to chequing', kind: 'transfer', entity: 'personal', status: 'active', category_group: 'Savings and investing', monthly_amount: 80 },
    ],
    months: [],
    transactions: [
      { id: 'g1', txn_date: '2026-12-02', amount: 100, category_id: 'food', entity: 'personal', is_transfer: false, status: 'active' },
      { id: 'c1', txn_date: '2026-12-03', amount: 40, category_id: 'coffee', entity: 'personal', is_transfer: false, status: 'active' },
      { id: 's1', txn_date: '2026-12-01', amount: 400, category_id: 'short', entity: 'personal', is_transfer: true, status: 'active' },
      { id: 'a1', txn_date: '2026-12-04', amount: 25, category_id: 'mike-allow', entity: 'personal', is_transfer: false, status: 'active' },
      { id: 'back', txn_date: '2026-12-05', amount: 25, category_id: 'xfer', entity: 'personal', is_transfer: true, status: 'active' },
      { id: 'dout', txn_date: '2026-12-06', amount: 1000, category_id: 'div-out', entity: 'frameworks', is_transfer: false, status: 'active' },
      { id: 'din', txn_date: '2026-12-06', amount: -1000, category_id: 'div-in', entity: 'personal', is_transfer: false, status: 'active' },
      { id: 'salary', txn_date: '2026-12-01', amount: -2000, category_id: 'pay', entity: 'personal', is_transfer: false, status: 'active' },
    ],
    bills: [
      { id: 'rent', name: 'Rent', amount: 1500, cadence: 'monthly', next_due_date: '2026-12-15', direction: 'out', entity: 'personal', status: 'active' },
      { id: 'paycheque', name: 'Paycheque', amount: 2000, cadence: 'biweekly', next_due_date: '2026-12-12', direction: 'in', entity: 'personal', status: 'active' },
    ],
    reimbursements: [
      { id: 'r1', date: '2026-12-04', amount: 60, reason: 'Team lunch', paid: false, status: 'active', entity: 'personal', reimbursed_by: 'protocase', linked_transaction_id: 'charge-1' },
      { id: 'r-archived', date: '2026-12-04', amount: 999, reason: 'Old parking', paid: false, status: 'archived', entity: 'personal', reimbursed_by: 'protocase' },
    ],
    charges: [{ id: 'charge-1', merchant: 'Cafe', amount: 60, txn_date: '2026-12-03' }],
    debts: [
      { id: 'visa', name: 'Visa', lender: 'TD', balance: 1200, apr: 19.99, min_payment: 40, planned_payment: 100, entity: 'personal', status: 'active' },
    ],
    snapshots: [
      { debt_id: 'visa', as_of: '2026-10-15', balance: 1400, status: 'active' },
      { debt_id: 'visa', as_of: '2026-12-01', balance: 1200, status: 'active' },
    ],
    netEntries: [
      { month: '2026-11-01', value: 5000, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: true },
      { month: '2026-11-01', value: 250, isEstimate: false, itemType: 'asset', itemEntity: 'personal', active: true },
      { month: '2026-11-01', value: 9000, isEstimate: false, itemType: 'asset', itemEntity: 'frameworks', active: true },
      { month: '2026-12-01', value: 5100, isEstimate: true, itemType: 'asset', itemEntity: 'personal', active: true, itemId: 'shares', itemName: 'Protocase shares' },
    ],
    goals: [
      { id: 'g', user_id: 'mike', title: 'Emergency fund', target_amount: 1000, current_amount: 720, target_date: '2027-06-01', monthly_contribution: 100, is_private: true, status: 'active' },
    ],
    accounts: [
      { id: 'c1', name: 'Chequing', last4: '5422', entity: 'personal', status: 'active' },
      { id: 'c2', name: 'Joint', last4: '1185', entity: 'personal', status: 'active' },
      { id: 'fun', name: 'Short Savings', last4: '0870', entity: 'personal', status: 'active' },
      { id: 'mike', name: 'Mike allowance', last4: '6050', entity: 'personal', status: 'active' },
      { id: 'mel', name: 'Melissa allowance', last4: '5879', entity: 'personal', status: 'active' },
      { id: 'fw', name: 'Frameworks', last4: '1719', entity: 'frameworks', status: 'active' },
      { id: 'fw2', name: 'Frameworks USD', last4: '1310', entity: 'frameworks', status: 'active' },
      { id: 'mmp', name: 'MMP', last4: '2011', entity: 'mmp', status: 'active' },
      { id: 'mmp2', name: 'MMP savings', last4: '3220', entity: 'mmp', status: 'active' },
    ],
    balances: [
      { account_id: 'c1', date: '2026-12-07', balance: 1000 },
      { account_id: 'c2', date: '2026-12-07', balance: 200 },
      { account_id: 'fun', date: '2026-12-01', balance: 70 },
      { account_id: 'fun', date: '2026-12-07', balance: 90 },
      { account_id: 'mike', date: '2026-12-01', balance: 40 },
      { account_id: 'mike', date: '2026-12-07', balance: 15 },
      { account_id: 'mel', date: '2026-12-07', balance: 30 },
      { account_id: 'fw', date: '2026-12-07', balance: 50000 },
      { account_id: 'fw2', date: '2026-12-07', balance: 8000 },
      { account_id: 'mmp', date: '2026-12-07', balance: 12000 },
      { account_id: 'mmp2', date: '2026-12-07', balance: 4000 },
    ],
    ...overrides,
  };
}

test('short savings is the fun-money transfer and is not counted twice', () => {
  const story = buildBudgetStory(input());
  assert.equal(story.month.budgetedOut, 500 + 150 + 250 + 200 + 80);
  assert.equal(story.month.spent, 100 + 40 + 25);
  assert.equal(story.month.moneyIn, 2000);
  assert.equal(story.fun?.transfer, 400);
  assert.equal(story.fun?.spent, 40);
  assert.equal(story.fun?.extra, 360);
  assert.deepEqual(story.fun?.lines.map((line) => line.name), ['Dining out', 'Coffee']);
  const savings = story.details.groups.find((group) => group.group === 'Savings and investing');
  assert.ok(savings);
  assert.deepEqual(savings.lines.map((line) => line.name), ['Investing', "Mike's Allowance"]);
  assert.equal(story.groups.rows.find((row) => row.group === 'Savings and investing')?.budget, 280);
  assert.equal(story.groups.rows.find((row) => row.group === 'Fun money')?.spent, 40);
});

test('the All view hides Frameworks dividends until the toggle is on', () => {
  const hidden = buildBudgetStory(input());
  assert.equal(hidden.month.moneyIn, 2000);
  assert.equal(hidden.month.budgetedOut, 1180);
  assert.match(hidden.dividendFootnote || '', /hidden/);
  assert.equal(hidden.moneyIn.rows.some((row) => row.name === 'Frameworks Dividend'), false);

  const shown = buildBudgetStory(input({ showDividends: true }));
  assert.equal(shown.month.moneyIn, 3000);
  assert.equal(shown.month.budgetedOut, 2180);
  assert.match(shown.dividendFootnote || '', /Showing dividends/);

  const personal = buildBudgetStory(input({ entity: 'personal' }));
  assert.equal(personal.month.moneyIn, 3000);
  assert.equal(personal.dividendFootnote, null);
  assert.equal(personal.month.budgetedOut, 1180);
});

test('personal net worth ignores business accounts and still includes every curated asset', () => {
  const personal = buildBudgetStory(input({ entity: 'personal' }));
  assert.equal(personal.netWorth?.series.find((point) => point.month === '2026-11')?.recorded, 5250);
  assert.equal(personal.netWorth?.series.find((point) => point.month === '2026-12')?.estimate, 5100);
  assert.equal(personal.netWorth?.latestMonth, '2026-12');
  assert.equal(personal.netWorth?.items[0]?.name, 'Protocase shares');
  assert.equal(personal.netWorth?.items[0]?.isEstimate, true);
  assert.equal(personal.netWorth?.series.find((point) => point.month === '2026-12')?.recorded, null);
  assert.equal(personal.upcoming.opening, 1200);
  assert.equal(personal.fun?.shortBalance, 90);
  assert.deepEqual(personal.fun?.mike, [40, 15]);
  assert.equal(personal.fun?.melissaBalance, 30);
  assert.doesNotMatch(JSON.stringify(personal.netWorth), /50000|12000|74000/);

  const all = buildBudgetStory(input({ entity: 'all' }));
  assert.equal(all.netWorth?.series.find((point) => point.month === '2026-11')?.recorded, 14250);
  assert.equal(all.upcoming.opening, 1200);

  const frameworks = buildBudgetStory(input({ entity: 'frameworks' }));
  assert.equal(frameworks.netWorth, null);
  assert.equal(frameworks.fun, null);
  assert.equal(frameworks.goals, null);
  assert.equal(frameworks.upcoming.opening, 0);
});

test('money in lists profit share, reimbursements, and the original charge', () => {
  const story = buildBudgetStory(input({ entity: 'personal' }));
  const bonus = story.moneyIn.rows.find((row) => row.name === 'Protocase Profit Share');
  assert.equal(bonus?.note, 'Upside or bonus when it comes');
  assert.equal(bonus?.expected, 0);
  const protocase = story.moneyIn.reimbursements.find((bucket) => bucket.key === 'protocase');
  assert.equal(protocase?.expected, 60);
  assert.equal(protocase?.received, 0);
  assert.equal(protocase?.items.length, 1);
  assert.equal(protocase?.items[0].linkedTransactionId, 'charge-1');
  assert.match(protocase?.items[0].charge || '', /Cafe/);
  assert.match(story.month.headline, /under pace/);
  assert.equal(story.upcoming.list.length, 2);
  assert.equal(story.debt.series.find((point) => point.month === '2026-11')?.values.visa, null);
  assert.equal(story.goals?.rows[0].pct, 72);
});
