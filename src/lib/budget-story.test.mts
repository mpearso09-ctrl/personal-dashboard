import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBudgetStory, type BudgetStory, type BudgetStoryInput } from './budget-story.ts';
import { formatCurrency } from './utils.ts';

function input(overrides: Partial<BudgetStoryInput> = {}): BudgetStoryInput {
  return {
    month: '2026-12-01',
    today: '2026-12-08',
    entity: 'all',
    showDividends: false,
    viewerId: 'mike',
    categories: [
      { id: 'short', name: 'Short Savings 0870', kind: 'savings', entity: 'personal', status: 'active', external_key: 'cat:savings-short', category_group: 'Savings and investing', group_sort: 1, monthly_amount: 400 },
      { id: 'gifts', name: 'Gifts & holidays (from Short Savings)', kind: 'savings', entity: 'personal', status: 'active', category_group: 'Savings and investing', group_sort: 2, monthly_amount: 100 },
      { id: 'food', name: 'Groceries', kind: 'spending', entity: 'personal', status: 'active', category_group: 'Food', monthly_amount: 500 },
      { id: 'save', name: 'Investing', kind: 'savings', entity: 'personal', status: 'active', category_group: 'Savings and investing', group_sort: 3, monthly_amount: 200 },
      { id: 'mike-allow', name: "Mike's Allowance", kind: 'savings', entity: 'personal', status: 'active', category_group: 'Allowances', group_sort: 1, monthly_amount: 80 },
      { id: 'mel-allow', name: "Melissa's Allowance", kind: 'savings', entity: 'personal', status: 'active', category_group: 'Allowances', group_sort: 2, monthly_amount: 90 },
      { id: 'div-in', name: 'Frameworks Dividend', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', monthly_amount: 1000 },
      { id: 'div-out', name: 'Frameworks Dividend', kind: 'spending', entity: 'frameworks', status: 'active', category_group: 'Business & reimbursable', monthly_amount: 1000 },
      { id: 'pay', name: 'Salary', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', group_sort: 1, monthly_amount: 4000 },
      { id: 'bonus', name: 'Protocase Profit Share', kind: 'income', entity: 'personal', status: 'active', category_group: 'Money in', monthly_amount: 0 },
      { id: 'xfer', name: 'Move to chequing', kind: 'transfer', entity: 'personal', status: 'active', category_group: 'Savings and investing', monthly_amount: 80 },
    ],
    months: [],
    transactions: [
      { id: 'g1', txn_date: '2026-12-02', amount: 100, category_id: 'food', entity: 'personal', is_transfer: false, status: 'active' },
      { id: 'c1', txn_date: '2026-12-03', amount: 40, category_id: 'gifts', entity: 'personal', is_transfer: false, status: 'active' },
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
      { id: 'short-acct', name: 'Short Savings', last4: '0870', entity: 'personal', status: 'active' },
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
      { account_id: 'short-acct', date: '2026-12-01', balance: 70 },
      { account_id: 'short-acct', date: '2026-12-07', balance: 90 },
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

test('savings and allowances track the sweep, decision spending, and each allowance', () => {
  const story = buildBudgetStory(input({
    entity: 'personal',
    months: [
      { category_id: 'short', budget_amount: 2966, actual_amount: 1500, status: 'active' },
      { category_id: 'mike-allow', budget_amount: 866.67, actual_amount: null, status: 'active' },
      { category_id: 'mel-allow', budget_amount: 866.67, actual_amount: null, status: 'active' },
    ],
  }));
  const chapter = story.savings;
  assert.ok(chapter);
  assert.equal(chapter.sweptBudget, 2966);
  assert.equal(chapter.sweptActual, 1500);
  assert.equal(chapter.mikeLeft, 841.67);
  assert.equal(chapter.melissaLeft, 866.67);
  assert.equal(
    chapter.headline,
    `Saved ${formatCurrency(1500)} of ${formatCurrency(2966)} to Short Savings; Mike has ${formatCurrency(841.67)} left, Melissa ${formatCurrency(866.67)}.`,
  );
  assert.deepEqual(chapter.sweeps.map((line) => line.name), ['Short Savings 0870']);
  assert.deepEqual(chapter.decisions.map((line) => [line.name, line.budget, line.spent, line.left]), [
    ['Gifts & holidays (from Short Savings)', 100, 40, 60],
  ]);
  assert.deepEqual(chapter.allowances.map((line) => [line.owner, line.name, line.budget, line.spent, line.left]), [
    ['mike', "Mike's Allowance", 866.67, 25, 841.67],
    ['melissa', "Melissa's Allowance", 866.67, 0, 866.67],
  ]);
  assert.equal(story.month.budgetedOut, 2966 + 100 + 500 + 200 + 866.67 + 866.67);
  assert.equal(story.month.spent, 1500 + 40 + 100 + 25);
  const saved = story.details.groups.find((group) => group.group === 'Savings and investing');
  assert.deepEqual(saved?.lines.map((line) => line.name), ['Short Savings 0870', 'Gifts & holidays (from Short Savings)', 'Investing']);
  assert.equal(saved?.lines.find((line) => line.name === 'Short Savings 0870')?.actual, 1500);
  assert.equal(story.groups.rows.find((row) => row.group === 'Savings and investing')?.budget, 2966 + 100 + 200);
  const allowances = story.details.groups.find((group) => group.group === 'Allowances');
  assert.equal(allowances?.budget, 866.67 * 2);
  assert.equal(allowances?.actual, 25);
  assert.equal(allowances?.remaining, allowances!.budget - allowances!.actual);
  assert.equal(story.details.groups.some((group) => group.lines.some((line) => line.name === 'Move to chequing')), false);

  assert.ok(buildBudgetStory(input({ entity: 'all' })).savings);
  assert.equal(buildBudgetStory(input({ entity: 'frameworks' })).savings, null);
  assert.equal(buildBudgetStory(input({ entity: 'mmp' })).savings, null);
});

test('the All view hides Frameworks dividends until the toggle is on', () => {
  const hidden = buildBudgetStory(input());
  assert.equal(hidden.month.moneyIn, 2000);
  assert.equal(hidden.month.budgetedOut, 1370);
  assert.match(hidden.dividendFootnote || '', /hidden/);
  assert.equal(hidden.moneyIn.rows.some((row) => row.name === 'Frameworks Dividend'), false);

  const shown = buildBudgetStory(input({ showDividends: true }));
  assert.equal(shown.month.moneyIn, 3000);
  assert.equal(shown.month.budgetedOut, 2370);
  assert.match(shown.dividendFootnote || '', /Showing dividends/);

  const personal = buildBudgetStory(input({ entity: 'personal' }));
  assert.equal(personal.month.moneyIn, 3000);
  assert.equal(personal.dividendFootnote, null);
  assert.equal(personal.month.budgetedOut, 1370);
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
  assert.equal(personal.savings?.shortBalance, 90);
  assert.deepEqual(personal.savings?.mike, [40, 15]);
  assert.equal(personal.savings?.melissaBalance, 30);
  assert.doesNotMatch(JSON.stringify(personal.netWorth), /50000|12000|74000/);

  const all = buildBudgetStory(input({ entity: 'all' }));
  assert.equal(all.netWorth?.series.find((point) => point.month === '2026-11')?.recorded, 14250);
  assert.equal(all.upcoming.opening, 1200);

  const frameworks = buildBudgetStory(input({ entity: 'frameworks' }));
  assert.equal(frameworks.netWorth, null);
  assert.equal(frameworks.savings, null);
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

function detailNames(story: BudgetStory): string[] {
  return story.details.groups.flatMap((group) => group.lines.map((line) => line.name));
}

test('archived categories stay hidden this month and show in a past month that has data', () => {
  const archived = [
    ...input().categories,
    { id: 'coffee', name: 'Coffee', kind: 'spending', entity: 'personal', status: 'archived', category_group: 'Food', monthly_amount: 150 },
    { id: 'gym', name: 'Old gym', kind: 'spending', entity: 'personal', status: 'cancelled', category_group: 'Health and fitness', monthly_amount: 40 },
  ];
  const extra = [
    { id: 'c-dec', txn_date: '2026-12-03', amount: 40, category_id: 'coffee', entity: 'personal', is_transfer: false, status: 'active' },
    { id: 'c-nov', txn_date: '2026-11-03', amount: 30, category_id: 'coffee', entity: 'personal', is_transfer: false, status: 'active' },
    { id: 'g-dec', txn_date: '2026-12-04', amount: 10, category_id: 'gym', entity: 'personal', is_transfer: false, status: 'active' },
  ];
  const current = buildBudgetStory(input({
    categories: archived,
    transactions: [...input().transactions, ...extra],
    months: [
      { category_id: 'coffee', budget_amount: 150, actual_amount: 40, status: 'active' },
      { category_id: 'gym', budget_amount: 40, actual_amount: 10, status: 'active' },
    ],
  }));
  const plain = buildBudgetStory(input());
  assert.equal(current.month.budgetedOut, plain.month.budgetedOut);
  assert.equal(current.month.spent, plain.month.spent);
  assert.equal(current.groups.rows.find((row) => row.group === 'Food')?.spent, plain.groups.rows.find((row) => row.group === 'Food')?.spent);
  assert.equal(detailNames(current).includes('Coffee'), false);
  assert.equal(detailNames(current).includes('Old gym'), false);
  assert.equal(current.groups.stacked.find((row) => row.month === '2026-12')?.values.Food, 100);
  assert.equal(current.groups.stacked.find((row) => row.month === '2026-11')?.values.Food, 30);

  const past = buildBudgetStory(input({
    month: '2026-11-01',
    today: '2026-12-08',
    categories: archived,
    transactions: [...input().transactions, ...extra],
    months: [{ category_id: 'coffee', budget_amount: 120, actual_amount: 30, status: 'active' }],
  }));
  const coffee = past.details.groups.find((group) => group.group === 'Food')?.lines.find((line) => line.name === 'Coffee');
  assert.equal(coffee?.budget, 120);
  assert.equal(coffee?.actual, 30);
  assert.equal(past.groups.rows.find((row) => row.group === 'Food')?.spent, 30);
  assert.ok(past.month.budgetedOut >= 120);
  assert.equal(detailNames(past).includes('Old gym'), false);

  const pastTxnOnly = buildBudgetStory(input({
    month: '2026-11-01',
    today: '2026-12-08',
    categories: archived,
    transactions: [...input().transactions, ...extra],
    months: [],
  }));
  const fromTxn = pastTxnOnly.details.groups.find((group) => group.group === 'Food')?.lines.find((line) => line.name === 'Coffee');
  assert.equal(fromTxn?.budget, 150);
  assert.equal(fromTxn?.actual, 30);

  const pastRowOnly = buildBudgetStory(input({
    month: '2026-10-01',
    today: '2026-12-08',
    categories: archived,
    months: [{ category_id: 'gym', budget_amount: 40, actual_amount: 15, status: 'active' }],
  }));
  const gym = pastRowOnly.details.groups.find((group) => group.group === 'Health and fitness')?.lines.find((line) => line.name === 'Old gym');
  assert.equal(gym?.budget, 40);
  assert.equal(gym?.actual, 15);
  assert.equal(detailNames(pastRowOnly).includes('Coffee'), false);

  const future = buildBudgetStory(input({
    month: '2027-01-01',
    today: '2026-12-08',
    categories: archived,
    transactions: [
      { id: 'g-jan', txn_date: '2027-01-04', amount: 10, category_id: 'gym', entity: 'personal', is_transfer: false, status: 'active' },
    ],
    months: [{ category_id: 'gym', budget_amount: 40, actual_amount: 10, status: 'active' }],
  }));
  assert.equal(detailNames(future).includes('Old gym'), false);
  assert.equal(detailNames(future).includes('Coffee'), false);
  assert.equal(detailNames(future).includes('Groceries'), true);
  assert.equal(future.groups.stacked.find((row) => row.month === '2027-01')?.values['Health and fitness'] ?? 0, 0);
  assert.equal(future.month.budgetedOut, 1370);
});

test('unknown category groups render under their own heading after the known ones', () => {
  const groups: [string, string][] = [
    ['Housing', 'Rent'],
    ['Household', 'Household shopping & supplies'],
    ['Vehicles and transport', 'Gas'],
    ['Debt payments', 'Visa payment'],
    ['Kids and family', 'Daycare'],
    ['Subscriptions', 'Netflix'],
    ['Health and fitness', 'Gym'],
    ['Food', 'Groceries'],
    ['Allowances', "Mike's Allowance"],
    ['Savings and investing', 'Investing'],
    ['Business & reimbursable', 'Supplies'],
    ['Other', 'Misc'],
    ['Pets', 'Pet food'],
    ['Hobbies', 'Crafts'],
  ];
  const categories = groups.map(([group, name], index) => ({
    id: `c${index}`,
    name,
    kind: 'spending',
    entity: 'personal',
    status: 'active',
    category_group: group,
    monthly_amount: 10 + index,
  }));
  const story = buildBudgetStory(input({
    entity: 'personal',
    categories,
    transactions: [
      { id: 'pet', txn_date: '2026-12-02', amount: 5, category_id: 'c12', entity: 'personal', is_transfer: false, status: 'active' },
    ],
    months: [],
  }));
  const expected = [
    'Housing',
    'Household',
    'Vehicles and transport',
    'Debt payments',
    'Kids and family',
    'Subscriptions',
    'Health and fitness',
    'Food',
    'Allowances',
    'Savings and investing',
    'Business & reimbursable',
    'Other',
    'Hobbies',
    'Pets',
  ];
  assert.deepEqual(story.details.groups.map((group) => group.group), expected);
  assert.deepEqual(story.groups.rows.map((row) => row.group), expected);
  const pets = story.details.groups.find((group) => group.group === 'Pets');
  assert.equal(pets?.budget, 22);
  assert.equal(pets?.actual, 5);
  assert.equal(pets?.remaining, 17);
  assert.equal(pets?.lines.length, 1);
  assert.equal(story.groups.rows.find((row) => row.group === 'Pets')?.spent, 5);
  assert.deepEqual(story.groups.rows.filter((row) => row.spent > 0).map((row) => row.group), ['Pets']);
  assert.equal(story.groups.stacked.find((row) => row.month === '2026-12')?.values.Pets, 5);
  assert.ok(story.groups.stackKeys.includes('Pets'));
  const household = story.details.groups.find((group) => group.group === 'Household');
  assert.equal(household?.lines[0]?.name, 'Household shopping & supplies');
  assert.equal(household?.budget, 11);
});
