import assert from 'node:assert/strict';
import test from 'node:test';
import { usdInCad } from './account-balances.ts';
import {
  accountChangeCad,
  budgetPageRedirect,
  buildFinanceOverview,
  debtOwedChangeCad,
  formatBalanceAsOf,
  formatFinanceChange,
  formatHalifaxClock,
  formatHalifaxDateTime,
  parseBudgetEntity,
  parseBudgetMonth,
  parseFinanceView,
  staleBalancesIncludedLabel,
  type FinanceAccount,
  type FinanceCardModel,
  type FinanceOverviewModel,
} from './finance-accounts.ts';
import { formatCurrencyDecimal } from './utils.ts';

const TODAY = '2026-12-09';

function account(partial: Partial<FinanceAccount> & Pick<FinanceAccount, 'id' | 'name'>): FinanceAccount {
  return {
    last4: null,
    entity: 'personal',
    currency: 'CAD',
    status: 'active',
    sortOrder: 0,
    balanceSource: 'feed',
    accountType: 'chequing',
    ...partial,
  };
}

function overview(view: 'personal' | 'business' | 'both'): FinanceOverviewModel {
  return buildFinanceOverview({
    view,
    today: TODAY,
    accounts: [
      account({ id: 'cheq', name: 'Chequing', last4: '5422', accountType: 'chequing', sortOrder: 1 }),
      account({ id: 'short', name: 'Short Savings', last4: '0870', accountType: 'savings', sortOrder: 2 }),
      account({ id: 'mike', name: 'Mike allowance', last4: '6050', accountType: 'allowance', sortOrder: 3 }),
      account({ id: 'mel', name: 'Melissa allowance', last4: '5879', accountType: 'allowance', sortOrder: 4 }),
      account({ id: 'other-save', name: 'Other savings', last4: '4383', accountType: 'savings', sortOrder: 5 }),
      account({ id: 'extra', name: 'Extra savings', last4: '6170', accountType: 'allowance', sortOrder: 6 }),
      account({ id: 'itrade', name: 'iTRADE', last4: '1001', accountType: 'investments', currency: 'CAD', sortOrder: 7 }),
      account({ id: 'tfsa', name: 'TFSA', last4: '1002', accountType: 'investments', sortOrder: 8 }),
      account({ id: 'kraken', name: 'Kraken', last4: '0001', accountType: 'investments', currency: 'USD', balanceSource: 'manual', sortOrder: 9 }),
      account({ id: 'closed', name: 'Closed', last4: '9999', status: 'archived', sortOrder: 0 }),
      account({ id: 'fw-ops', name: 'Frameworks operating', last4: '1719', entity: 'frameworks', accountType: 'chequing', sortOrder: 1 }),
      account({ id: 'fw-save', name: 'Frameworks reserve', last4: '1310', entity: 'frameworks', accountType: 'savings', sortOrder: 2 }),
      account({ id: 'mmp', name: 'MMP Chequing', last4: '3220', entity: 'mmp', accountType: 'chequing', sortOrder: 1 }),
      account({ id: 'blank', name: 'Unassigned', last4: null, entity: null, accountType: null, sortOrder: 10 }),
    ],
    balances: [
      { accountId: 'cheq', date: '2026-12-09', balance: 1000, createdAt: '2026-12-09T15:00:00.000Z' },
      { accountId: 'short', date: '2026-12-06', balance: 200, createdAt: '2026-12-06T14:00:00.000Z' },
      { accountId: 'mike', date: '2026-12-09', balance: 50, createdAt: '2026-12-09T15:00:00.000Z' },
      { accountId: 'mel', date: '2026-12-08', balance: 40, createdAt: '2026-12-08T18:00:00.000Z' },
      { accountId: 'other-save', date: '2026-12-09', balance: 30, createdAt: '2026-12-09T15:00:00.000Z' },
      { accountId: 'extra', date: '2026-12-09', balance: 20, createdAt: '2026-12-09T15:00:00.000Z' },
      { accountId: 'itrade', date: '2026-12-09', balance: 300, createdAt: '2026-12-09T16:30:00.000Z' },
      { accountId: 'tfsa', date: '2026-12-07', balance: 80, createdAt: '2026-12-07T12:00:00.000Z' },
      { accountId: 'kraken', date: '2026-12-01', balance: 100, createdAt: '2026-12-01T20:00:00.000Z' },
      { accountId: 'closed', date: '2026-12-09', balance: 9999, createdAt: '2026-12-09T15:00:00.000Z' },
      { accountId: 'fw-ops', date: '2026-12-09', balance: 500, createdAt: '2026-12-09T13:00:00.000Z' },
      { accountId: 'fw-save', date: '2026-12-04', balance: 70, createdAt: '2026-12-04T13:00:00.000Z' },
      { accountId: 'mmp', date: '2026-12-05', balance: 80, createdAt: '2026-12-05T13:00:00.000Z' },
      { accountId: 'blank', date: '2026-12-09', balance: 5, createdAt: '2026-12-09T15:00:00.000Z' },
    ],
    debts: [
      { id: 'visa', name: 'Visa', lender: 'RBC', balance: 1200, entity: 'personal', status: 'active' },
      { id: 'loc', name: 'Line of credit', lender: null, balance: '300.50', entity: 'personal', status: 'active' },
      { id: 'old', name: 'Old card', lender: null, balance: 40, entity: 'personal', status: 'archived' },
      { id: 'cra', name: 'CRA', lender: null, balance: 400, entity: 'frameworks', status: 'active' },
      { id: 'voided', name: 'Voided loan', lender: null, balance: 10, entity: 'mmp', status: 'void' },
    ],
  });
}

function card(model: FinanceOverviewModel, id: string): FinanceCardModel {
  const found = model.sections.flatMap((section) => section.cards).find((item) => item.id === id);
  assert.ok(found, `missing card ${id}`);
  return found;
}

function cardIds(model: FinanceOverviewModel): string[] {
  return model.sections.flatMap((section) => section.cards.map((item) => item.id));
}

test('Halifax date and time stays on the local clock', () => {
  assert.equal(formatHalifaxDateTime('2026-12-09T15:00:00.000Z'), 'Dec 9, 11:00 a.m.');
  assert.equal(formatHalifaxDateTime('2026-07-15T02:30:00.000Z'), 'Jul 14, 11:30 p.m.');
  assert.equal(formatHalifaxDateTime('not-a-date'), null);
});

test('personal total is personal accounts only, USD at 1.37, debts left out', () => {
  const personal = overview('personal');
  const krakenCad = usdInCad(100);
  const expected = 1000 + 200 + 50 + 40 + 30 + 20 + 300 + 80 + krakenCad + 5;
  assert.equal(personal.totalLabel, 'Total in your accounts');
  assert.equal(personal.totalCad, expected);
  assert.equal(krakenCad, 137);
  assert.equal(personal.owingCad, 1500.5);
  assert.equal(personal.staleCount, 2);
  assert.equal(personal.statusLine, 'Updated Dec 9, 12:30 p.m. · 2 accounts need an update');
});

test('business total is Frameworks plus MMP, and personal money stays out', () => {
  const business = overview('business');
  assert.equal(business.totalLabel, 'Total in business accounts');
  assert.equal(business.totalCad, 500 + 70 + 80);
  assert.equal(business.owingCad, 400);
  assert.equal(business.staleCount, 2);
  assert.equal(business.statusLine, 'Updated Dec 9, 9:00 a.m. · 2 accounts need an update');
  assert.deepEqual(cardIds(business), ['frameworks', 'mmp']);
  assert.equal(business.sections[0].label, null);
});

test('both adds personal and business, and still leaves debts out of the total', () => {
  const both = overview('both');
  const personal = overview('personal');
  const business = overview('business');
  assert.equal(both.totalLabel, 'Total, personal and business');
  assert.equal(both.totalCad, personal.totalCad + business.totalCad);
  assert.equal(both.owingCad, personal.owingCad + business.owingCad);
  assert.equal(both.staleCount, personal.staleCount + business.staleCount);
  assert.deepEqual(both.sections.map((section) => section.label), [null, 'BUSINESSES', 'OWING']);
});

test('personal cards group chequing, savings plus allowance, investments, then credit', () => {
  const personal = overview('personal');
  assert.deepEqual(cardIds(personal), ['chequing', 'savings', 'investments', 'credit']);
  assert.deepEqual(personal.sections.map((section) => section.label), [null, 'OWING']);

  const chequing = card(personal, 'chequing');
  assert.deepEqual(chequing.accounts.map((item) => item.last4), ['5422', null]);
  assert.equal(chequing.subtotalCad, 1005);
  assert.equal(chequing.countLabel, '2 accounts');

  const savings = card(personal, 'savings');
  assert.deepEqual(savings.accounts.map((item) => item.last4), ['0870', '6050', '5879', '4383', '6170']);
  assert.equal(savings.subtotalCad, 200 + 50 + 40 + 30 + 20);
  assert.equal(savings.accounts[0].staleLabel, 'Stale · last updated Dec 6');

  const investments = card(personal, 'investments');
  assert.deepEqual(investments.accounts.map((item) => item.name), ['iTRADE', 'TFSA', 'Kraken']);
  assert.equal(investments.subtotalCad, 300 + 80 + usdInCad(100));
  const kraken = investments.accounts[2];
  assert.equal(kraken.manual, false);
  assert.equal(kraken.allowManualOverride, true);
  assert.equal(chequing.accounts[0].manual, false);
  assert.equal(chequing.accounts[0].allowManualOverride, false);
  assert.equal(kraken.currency, 'USD');
  assert.equal(kraken.balance, 100);
  assert.equal(kraken.cadAmount, 137);
  assert.equal(kraken.staleLabel, 'Stale · last updated Dec 1');
  assert.equal(kraken.asOfLabel, 'Dec 1, 4:00 PM');
  assert.equal(chequing.accounts[0].asOfLabel, '11:00 AM');

  const credit = card(personal, 'credit');
  assert.equal(credit.title, 'Credit & loans');
  assert.deepEqual(credit.debts.map((debt) => [debt.name, debt.balance]), [
    ['Line of credit', 300.5],
    ['Visa', 1200],
  ]);
  assert.equal(credit.subtotalCad, 1500.5);
  assert.equal(credit.accounts.length, 0);
  assert.equal(credit.countLabel, '2 debts');
  assert.equal(credit.debts.every((debt) => debt.asOfLabel == null && debt.staleLabel == null), true);
});

test('a business savings account stays on its company card', () => {
  const both = overview('both');
  const frameworks = card(both, 'frameworks');
  assert.deepEqual(frameworks.accounts.map((item) => item.name), ['Frameworks operating', 'Frameworks reserve']);
  assert.equal(frameworks.subtotalCad, 570);
  assert.deepEqual(frameworks.debts.map((debt) => debt.name), ['CRA']);
  assert.equal(card(both, 'savings').accounts.some((item) => item.name === 'Frameworks reserve'), false);
  assert.equal(card(both, 'mmp').accounts[0].staleLabel, 'Stale · last updated Dec 5');
  assert.equal(card(both, 'mmp').debts.length, 0);
});

test('a fresh view has no stale line, and a manual-only feed time is left out', () => {
  const fresh = buildFinanceOverview({
    view: 'personal',
    today: TODAY,
    accounts: [
      account({ id: 'cheq', name: 'Chequing', accountType: 'chequing' }),
      account({ id: 'jar', name: 'Cash jar', accountType: 'savings', balanceSource: 'manual' }),
    ],
    balances: [
      { accountId: 'cheq', date: '2026-12-08', balance: 10, createdAt: '2026-12-08T15:00:00.000Z' },
      { accountId: 'jar', date: '2026-12-09', balance: 5, createdAt: '2026-12-09T20:00:00.000Z' },
    ],
    debts: [],
  });
  assert.equal(fresh.staleCount, 0);
  assert.equal(fresh.statusLine, null);
  assert.equal(fresh.owingCad, 0);
  assert.deepEqual(fresh.sections.map((section) => section.label), [null]);

  const manualStale = buildFinanceOverview({
    view: 'personal',
    today: TODAY,
    accounts: [account({ id: 'jar', name: 'Cash jar', balanceSource: 'manual', accountType: 'savings' })],
    balances: [{ accountId: 'jar', date: '2026-12-01', balance: 5, createdAt: '2026-12-09T20:00:00.000Z' }],
    debts: [],
  });
  assert.equal(manualStale.statusLine, '1 account needs an update');
  assert.equal(card(manualStale, 'savings').accounts[0].allowManualOverride, true);
});

test('Kraken stays a feed account and keeps a manual override', () => {
  const named = buildFinanceOverview({
    view: 'personal',
    today: TODAY,
    accounts: [
      account({
        id: 'kraken',
        name: 'Kraken Account - Crypto',
        accountType: 'investments',
        currency: 'USD',
        balanceSource: 'manual',
      }),
    ],
    balances: [{ accountId: 'kraken', date: '2026-12-01', balance: 100, createdAt: '2026-12-09T20:00:00.000Z' }],
    debts: [],
  });
  const line = card(named, 'investments').accounts[0];
  assert.equal(line.manual, false);
  assert.equal(line.allowManualOverride, true);
  assert.equal(line.staleLabel, 'Stale · last updated Dec 1');
  assert.equal(named.statusLine, 'Updated Dec 9, 4:00 p.m. · 1 account needs an update');

  const fed = buildFinanceOverview({
    view: 'personal',
    today: TODAY,
    accounts: [account({ id: 'kraken', name: 'Kraken', accountType: 'investments', balanceSource: 'feed' })],
    balances: [{ accountId: 'kraken', date: '2026-12-09', balance: 10, createdAt: '2026-12-09T15:00:00.000Z' }],
    debts: [],
  });
  const fedLine = card(fed, 'investments').accounts[0];
  assert.equal(fedLine.manual, false);
  assert.equal(fedLine.allowManualOverride, true);
  assert.equal(fedLine.staleLabel, null);
});

test('Halifax clock is 9:02 AM, and the as-of line uses the later refresh', () => {
  assert.equal(formatHalifaxClock('2026-12-09T13:02:00.000Z'), '9:02 AM');
  assert.equal(formatHalifaxClock('2026-07-15T02:30:00.000Z'), '11:30 PM');
  assert.equal(formatHalifaxClock('not-a-date'), null);
  assert.equal(formatBalanceAsOf('2026-12-09', '2026-12-09', '2026-12-09T13:02:00.000Z'), '9:02 AM');
  assert.equal(formatBalanceAsOf('2026-12-01', '2026-12-09', '2026-12-01T20:00:00.000Z'), 'Dec 1, 4:00 PM');
  assert.equal(formatBalanceAsOf('2026-12-06', '2026-12-09', null), 'Dec 6');

  const refreshed = buildFinanceOverview({
    view: 'personal',
    today: TODAY,
    accounts: [account({ id: 'cheq', name: 'Chequing' })],
    balances: [{
      accountId: 'cheq',
      date: TODAY,
      balance: 10,
      createdAt: '2026-12-09T07:30:00.000Z',
      updatedAt: '2026-12-09T13:02:00.000Z',
    }],
    debts: [],
  });
  assert.equal(card(refreshed, 'chequing').accounts[0].asOfLabel, '9:02 AM');
  assert.equal(refreshed.statusLine, null);
  assert.equal(card(refreshed, 'chequing').accounts[0].staleLabel, null);
});

test('balance change is against the previous close, in CAD, and skips a missing prior day', () => {
  const up = formatFinanceChange(12.5);
  const down = formatFinanceChange(-12.5);
  const flat = formatFinanceChange(0);
  assert.equal(up.tone, 'gain');
  assert.equal(up.text, `+${formatCurrencyDecimal(12.5)}`);
  assert.equal(down.tone, 'loss');
  assert.equal(down.text.charCodeAt(0), 0x2212);
  assert.equal(down.text, `\u2212${formatCurrencyDecimal(12.5)}`);
  assert.deepEqual(flat, { text: '$0', tone: 'flat' });
  assert.equal(accountChangeCad('CAD', 100, null), null);
  assert.equal(accountChangeCad('USD', 200, 100), usdInCad(200) - usdInCad(100));

  const model = buildFinanceOverview({
    view: 'personal',
    today: '2026-12-10',
    accounts: [
      account({ id: 'cheq', name: 'Chequing', accountType: 'chequing', sortOrder: 1 }),
      account({ id: 'save', name: 'Savings', accountType: 'savings', sortOrder: 2 }),
      account({ id: 'new', name: 'New', accountType: 'chequing', sortOrder: 3 }),
      account({ id: 'quiet', name: 'Quiet', accountType: 'savings', sortOrder: 4 }),
      account({ id: 'kraken', name: 'Kraken', accountType: 'investments', currency: 'USD', sortOrder: 5 }),
      account({ id: 'stale', name: 'Old chequing', accountType: 'chequing', sortOrder: 6 }),
    ],
    balances: [
      { accountId: 'cheq', date: '2026-12-10', balance: 1100 },
      { accountId: 'cheq', date: '2026-12-08', balance: 1000 },
      { accountId: 'cheq', date: '2026-12-07', balance: 50 },
      { accountId: 'save', date: '2026-12-10', balance: 80 },
      { accountId: 'save', date: '2026-12-09', balance: 100 },
      { accountId: 'new', date: '2026-12-10', balance: 40 },
      { accountId: 'quiet', date: '2026-12-10', balance: 25 },
      { accountId: 'quiet', date: '2026-12-09', balance: 25 },
      { accountId: 'kraken', date: '2026-12-10', balance: 200 },
      { accountId: 'kraken', date: '2026-12-05', balance: 100 },
      { accountId: 'stale', date: '2026-12-06', balance: 70 },
      { accountId: 'stale', date: '2026-12-05', balance: 10 },
    ],
    debts: [],
  });

  const chequing = card(model, 'chequing');
  const byId = new Map(chequing.accounts.map((item) => [item.id, item]));
  assert.equal(byId.get('cheq')?.changeCad, 100);
  assert.equal(byId.get('new')?.changeCad, null);
  assert.equal(byId.get('stale')?.changeCad, 0);
  assert.equal(byId.get('stale')?.staleLabel, 'Stale · last updated Dec 6');
  assert.equal(chequing.changeCad, 100);
  assert.equal(card(model, 'savings').changeCad, -20);
  assert.equal(card(model, 'investments').accounts[0].changeCad, usdInCad(200) - usdInCad(100));
  assert.equal(card(model, 'investments').changeCad, usdInCad(200) - usdInCad(100));
  const expectedTotal = 100 + -20 + 0 + (usdInCad(200) - usdInCad(100));
  assert.equal(model.totalChangeCad, expectedTotal);
  assert.equal(formatFinanceChange(card(model, 'savings').changeCad ?? 0).tone, 'loss');
  assert.equal(formatFinanceChange(0).text, '$0');
});

test('debt change colours a lower amount owed as a gain, for either sign', () => {
  assert.equal(debtOwedChangeCad(1100, null), null);
  assert.equal(debtOwedChangeCad(1100, 1200), -100);
  assert.equal(debtOwedChangeCad(-900, -800), 100);
  assert.equal(formatFinanceChange(-100, true).tone, 'gain');
  assert.equal(formatFinanceChange(-100, true).text.charCodeAt(0), 0x2212);
  assert.equal(formatFinanceChange(100, true).tone, 'loss');
  assert.equal(formatFinanceChange(100, true).text.startsWith('+'), true);
  assert.equal(formatFinanceChange(0, true).tone, 'flat');

  const model = buildFinanceOverview({
    view: 'both',
    today: '2026-12-10',
    accounts: [
      account({ id: 'cheq', name: 'Chequing', sortOrder: 1 }),
      account({ id: 'fw', name: 'Frameworks operating', entity: 'frameworks', sortOrder: 1 }),
    ],
    balances: [
      { accountId: 'cheq', date: '2026-12-10', balance: 500 },
      { accountId: 'cheq', date: '2026-12-09', balance: 450 },
      { accountId: 'fw', date: '2026-12-10', balance: 80 },
      { accountId: 'fw', date: '2026-12-09', balance: 70 },
    ],
    debts: [
      { id: 'visa', name: 'Visa', lender: 'RBC', balance: 1100, entity: 'personal', status: 'active' },
      { id: 'loc', name: 'Line of credit', lender: null, balance: -900, entity: 'personal', status: 'active' },
      { id: 'fresh', name: 'New card', lender: null, balance: 50, entity: 'personal', status: 'active' },
      { id: 'cra', name: 'CRA', lender: null, balance: 400, entity: 'frameworks', status: 'active' },
    ],
    debtSnapshots: [
      { debtId: 'visa', asOf: '2026-12-10', balance: 1100 },
      { debtId: 'visa', asOf: '2026-12-09', balance: 1200 },
      { debtId: 'loc', asOf: '2026-12-09', balance: -800 },
      { debtId: 'cra', asOf: '2026-12-08', balance: 450 },
      { debtId: 'visa', asOf: '2026-12-01', balance: 2000, status: 'archived' },
    ],
  });

  const credit = card(model, 'credit');
  const debts = new Map(credit.debts.map((debt) => [debt.id, debt]));
  assert.equal(debts.get('visa')?.changeCad, -100);
  assert.equal(debts.get('loc')?.changeCad, 100);
  assert.equal(debts.get('fresh')?.changeCad, null);
  assert.equal(credit.changeCad, 0);
  assert.equal(formatFinanceChange(credit.changeCad ?? 0, true).tone, 'flat');
  assert.equal(card(model, 'frameworks').changeCad, 10);
  assert.equal(card(model, 'frameworks').debts[0].changeCad, -50);
  assert.equal(model.totalChangeCad, 60);
  assert.equal(model.owingCad, 1100 - 900 + 50 + 400);

  const business = buildFinanceOverview({
    view: 'business',
    today: '2026-12-10',
    accounts: [account({ id: 'fw', name: 'Frameworks operating', entity: 'frameworks' })],
    balances: [
      { accountId: 'fw', date: '2026-12-10', balance: 80 },
      { accountId: 'fw', date: '2026-12-09', balance: 70 },
    ],
    debts: [{ id: 'cra', name: 'CRA', lender: null, balance: 400, entity: 'frameworks', status: 'active' }],
    debtSnapshots: [{ debtId: 'cra', asOf: '2026-12-08', balance: 450 }],
  });
  assert.equal(business.totalChangeCad, 10);
  assert.equal(card(business, 'frameworks').debts[0].changeCad, -50);
});

test('a debt shows its as-of date, and a balance older than two days counts as stale once', () => {
  assert.equal(staleBalancesIncludedLabel(0), null);
  assert.equal(staleBalancesIncludedLabel(1), 'Includes 1 stale balance');
  assert.equal(staleBalancesIncludedLabel(2), 'Includes 2 stale balances');

  const debts = [
    { id: 'visa', name: 'Visa', lender: 'RBC', balance: 1200, entity: 'personal', status: 'active', as_of: '2026-12-08' },
    { id: 'loc', name: 'Line of credit', lender: null, balance: 300, entity: 'personal', status: 'active', as_of: '2026-12-06' },
    { id: 'today', name: 'Today card', lender: null, balance: 15, entity: 'personal', status: 'active', as_of: '2026-12-09' },
    { id: 'two', name: 'Two days', lender: null, balance: 8, entity: 'personal', status: 'active', as_of: '2026-12-07' },
    { id: 'none', name: 'Store card', lender: null, balance: 20, entity: 'personal', status: 'active', as_of: null },
    { id: 'blank', name: 'Blank date', lender: null, balance: 5, entity: 'personal', status: 'active', as_of: '   ' },
    { id: 'padded', name: 'Padded', lender: null, balance: 9, entity: 'personal', status: 'active', as_of: '  2026-12-01  ' },
    { id: 'old', name: 'Old card', lender: null, balance: 40, entity: 'personal', status: 'archived', as_of: '2026-01-01' },
    { id: 'cra', name: 'CRA', lender: null, balance: 400, entity: 'frameworks', status: 'active', as_of: '2026-12-01' },
    { id: 'voided', name: 'Voided loan', lender: null, balance: 10, entity: 'mmp', status: 'void', as_of: '2026-01-01' },
  ];
  const accounts = [
    account({ id: 'cheq', name: 'Chequing', sortOrder: 1 }),
    account({ id: 'fw', name: 'Frameworks operating', entity: 'frameworks', sortOrder: 1 }),
  ];
  const balances = [
    { accountId: 'cheq', date: '2026-12-09', balance: 100, createdAt: '2026-12-09T15:00:00.000Z' },
    { accountId: 'fw', date: '2026-12-06', balance: 50, createdAt: '2026-12-06T13:00:00.000Z' },
  ];

  const both = buildFinanceOverview({ view: 'both', today: TODAY, accounts, balances, debts });
  const credit = card(both, 'credit');
  const byId = new Map(credit.debts.map((debt) => [debt.id, debt]));
  assert.equal(byId.get('visa')?.asOfLabel, 'Dec 8');
  assert.equal(byId.get('visa')?.asOfLabel, formatBalanceAsOf('2026-12-08', TODAY, null));
  assert.equal(byId.get('visa')?.staleLabel, null);
  assert.equal(byId.get('loc')?.asOfLabel, 'Dec 6');
  assert.equal(byId.get('loc')?.staleLabel, 'Stale · last updated Dec 6');
  assert.equal(byId.get('today')?.asOfLabel, 'Dec 9');
  assert.equal(byId.get('today')?.staleLabel, null);
  assert.equal(byId.get('two')?.asOfLabel, 'Dec 7');
  assert.equal(byId.get('two')?.staleLabel, null);
  assert.equal(byId.get('none')?.asOfLabel, null);
  assert.equal(byId.get('none')?.staleLabel, null);
  assert.equal(byId.get('blank')?.asOfLabel, null);
  assert.equal(byId.get('blank')?.staleLabel, null);
  assert.equal(byId.get('padded')?.asOfLabel, 'Dec 1');
  assert.equal(byId.get('padded')?.staleLabel, 'Stale · last updated Dec 1');
  assert.equal(byId.has('old'), false);
  assert.equal(byId.has('cra'), false);

  const cra = card(both, 'frameworks').debts[0];
  assert.equal(cra.name, 'CRA');
  assert.equal(cra.asOfLabel, 'Dec 1');
  assert.equal(cra.staleLabel, 'Stale · last updated Dec 1');

  const personal = buildFinanceOverview({ view: 'personal', today: TODAY, accounts, balances, debts });
  const business = buildFinanceOverview({ view: 'business', today: TODAY, accounts, balances, debts });
  // Personal: loc + padded. Business: the Dec 6 operating account, plus CRA. Both is that sum, once each.
  assert.equal(personal.staleCount, 2);
  assert.equal(business.staleCount, 2);
  assert.equal(both.staleCount, personal.staleCount + business.staleCount);
  assert.equal(both.staleCount, 4);
  assert.equal(personal.statusLine, 'Updated Dec 9, 11:00 a.m. · 2 accounts need an update');
  assert.equal(business.statusLine, 'Updated Dec 6, 9:00 a.m. · 2 accounts need an update');
  assert.equal(
    both.statusLine,
    'Updated Dec 9, 11:00 a.m. · 4 accounts need an update',
  );
  assert.deepEqual(
    card(personal, 'credit').debts.filter((debt) => debt.staleLabel != null).map((debt) => debt.id).sort(),
    ['loc', 'padded'],
  );
  assert.deepEqual(
    card(business, 'frameworks').debts.filter((debt) => debt.staleLabel != null).map((debt) => debt.id),
    ['cra'],
  );
});

test('/budget keeps month, entity, and any other query on the way to Finance', () => {
  assert.equal(budgetPageRedirect(''), '/finance/budget');
  assert.equal(budgetPageRedirect('?'), '/finance/budget');
  assert.equal(
    budgetPageRedirect('?month=2026-12-01&entity=mmp'),
    '/finance/budget?month=2026-12-01&entity=mmp',
  );
  assert.equal(
    budgetPageRedirect('month=2026-11-01&entity=all&show=1'),
    '/finance/budget?month=2026-11-01&entity=all&show=1',
  );
  assert.equal(budgetPageRedirect('tab=Overview').startsWith('/finance/budget'), true);
  assert.equal(budgetPageRedirect('tab=Overview').includes('/finances'), false);
  assert.equal(parseBudgetMonth('2026-12-01', '2026-01-01'), '2026-12-01');
  assert.equal(parseBudgetMonth('2026-12-15', '2026-01-01'), '2026-01-01');
  assert.equal(parseBudgetMonth('2026-13-01', '2026-01-01'), '2026-01-01');
  assert.equal(parseBudgetEntity('frameworks'), 'frameworks');
  assert.equal(parseBudgetEntity('business'), 'personal');
  assert.equal(parseBudgetEntity(null), 'personal');
  assert.equal(parseFinanceView(null), 'personal');
  assert.equal(parseFinanceView('both'), 'both');
  assert.equal(parseFinanceView('everyone'), 'personal');
});
