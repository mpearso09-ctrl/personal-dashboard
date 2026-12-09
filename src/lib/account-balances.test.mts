import assert from 'node:assert/strict';
import test from 'node:test';
import { halifaxToday } from './budget.ts';
import {
  USD_CAD_RATE,
  buildBalanceGroups,
  formatAsOfLabel,
  formatNativeBalance,
  latestBalanceByAccount,
  parseBalanceInput,
  staleDayCount,
  staleDayCountAt,
  staleLabel,
  usdInCad,
} from './account-balances.ts';

test('latest balance keeps the newest date, and the later row when the date ties', () => {
  const latest = latestBalanceByAccount([
    { accountId: 'a', date: '2026-12-08', balance: 10 },
    { accountId: 'a', date: '2026-12-05', balance: 4 },
    { accountId: 'b', date: '2026-12-01', balance: '4.50' },
    { accountId: 'b', date: '2026-12-09', balance: 9 },
    { accountId: 'b', date: '2026-12-02', balance: 3 },
    { accountId: 'c', date: '2026-12-04', balance: 1 },
    { accountId: 'c', date: '2026-12-04', balance: 7 },
  ]);
  assert.equal(latest.get('a')?.balance, 10);
  assert.equal(latest.get('a')?.date, '2026-12-08');
  assert.equal(latest.get('b')?.balance, 9);
  assert.equal(latest.get('b')?.date, '2026-12-09');
  assert.equal(latest.get('c')?.balance, 7);
});

test('a balance is stale only when it is more than two days before today', () => {
  assert.equal(staleDayCount('2026-12-09', '2026-12-09'), null);
  assert.equal(staleDayCount('2026-12-08', '2026-12-09'), null);
  assert.equal(staleDayCount('2026-12-07', '2026-12-09'), null);
  assert.equal(staleDayCount('2026-12-06', '2026-12-09'), 3);
  assert.equal(staleDayCount('2025-12-30', '2026-01-02'), 3);
  assert.equal(staleDayCount('2026-12-10', '2026-12-09'), null);
  assert.equal(staleLabel(1), 'stale · 1 day');
  assert.equal(staleLabel(3), 'stale · 3 days');
});

test('staleness uses the Halifax calendar, not the UTC date', () => {
  // 02:30 UTC on July 15 is still July 14 in Halifax (ADT, UTC-3).
  const now = new Date('2026-07-15T02:30:00Z');
  assert.equal(halifaxToday(now), '2026-07-14');
  assert.equal(staleDayCountAt('2026-07-12', now), null);
  assert.equal(staleDayCountAt('2026-07-11', now), 3);
  assert.equal(staleDayCount('2026-07-12', '2026-07-15'), 3);

  // 03:30 UTC on Dec 9 is still Dec 8 in Halifax (AST, UTC-4).
  const winter = new Date('2026-12-09T03:30:00Z');
  assert.equal(halifaxToday(winter), '2026-12-08');
  assert.equal(staleDayCountAt('2026-12-06', winter), null);
  assert.equal(staleDayCountAt('2026-12-05', winter), 3);
});

test('as-of dates stay on the stored calendar day', () => {
  assert.equal(formatAsOfLabel('2026-12-08'), 'Dec 8');
  assert.equal(formatAsOfLabel('2026-01-01'), 'Jan 1');
});

test('groups active accounts by company, converts USD, and leaves debts out of the subtotal', () => {
  const groups = buildBalanceGroups({
    today: '2026-12-09',
    accounts: [
      { id: 'kraken', name: 'Kraken', last4: '0001', entity: 'personal', currency: 'USD', status: 'active', sortOrder: 2, balanceSource: 'manual' },
      { id: 'cheq', name: 'Chequing', last4: '5422', entity: 'personal', currency: 'CAD', status: 'active', sortOrder: 1, balanceSource: 'feed' },
      { id: 'old', name: 'Closed', last4: '9999', entity: 'personal', currency: 'CAD', status: 'archived', sortOrder: 0, balanceSource: 'feed' },
      { id: 'fw', name: 'Operating', last4: '1719', entity: 'frameworks', currency: 'CAD', status: 'active', sortOrder: 0, balanceSource: 'feed' },
      { id: 'mmp', name: 'MMP Chequing', last4: '3220', entity: 'mmp', currency: 'CAD', status: 'active', sortOrder: 0, balanceSource: null },
      { id: 'blank', name: 'Unassigned', last4: null, entity: null, currency: null, status: null, sortOrder: 5, balanceSource: 'feed' },
    ],
    balances: [
      { accountId: 'kraken', date: '2026-12-01', balance: 100 },
      { accountId: 'kraken', date: '2026-12-08', balance: 200 },
      { accountId: 'cheq', date: '2026-12-09', balance: 50 },
      { accountId: 'old', date: '2026-12-09', balance: 9999 },
      { accountId: 'fw', date: '2026-12-04', balance: 80 },
      { accountId: 'blank', date: '2026-12-09', balance: 5 },
    ],
    debts: [
      { id: 'visa', name: 'Visa', lender: 'RBC', balance: 1200, entity: 'personal', status: 'active' },
      { id: 'loc', name: 'Line of credit', lender: null, balance: '300.50', entity: 'personal', status: 'active' },
      { id: 'paid', name: 'Old card', lender: null, balance: 40, entity: 'personal', status: 'archived' },
      { id: 'cra', name: 'CRA', lender: null, balance: 400, entity: 'frameworks', status: 'active' },
      { id: 'voided', name: 'Voided loan', lender: null, balance: 10, entity: 'mmp', status: 'void' },
    ],
  });

  assert.deepEqual(groups.map((group) => group.id), ['personal', 'frameworks', 'mmp']);
  assert.deepEqual(groups[0].accounts.map((account) => account.name), ['Chequing', 'Kraken', 'Unassigned']);

  const chequing = groups[0].accounts[0];
  assert.equal(chequing.balance, 50);
  assert.equal(chequing.asOfLabel, 'Dec 9');
  assert.equal(chequing.staleDays, null);
  assert.equal(chequing.manual, false);
  assert.equal(chequing.currency, 'CAD');

  const kraken = groups[0].accounts[1];
  assert.equal(kraken.manual, true);
  assert.equal(kraken.currency, 'USD');
  assert.equal(kraken.balance, 200);
  assert.equal(kraken.asOf, '2026-12-08');
  assert.equal(kraken.asOfLabel, 'Dec 8');
  assert.equal(kraken.staleDays, null);
  assert.equal(kraken.cadAmount, usdInCad(200));
  assert.equal(kraken.cadAmount, 274);
  assert.equal(formatNativeBalance(200, 'USD').includes('US$'), true);

  assert.equal(groups[0].accounts[2].balance, 5);
  assert.equal(groups[0].accounts[2].currency, 'CAD');
  assert.equal(groups[0].subtotalCad, 50 + 274 + 5);
  assert.equal(groups[0].includesUsd, true);
  assert.deepEqual(groups[0].debts.map((debt) => [debt.name, debt.balance]), [
    ['Line of credit', 300.5],
    ['Visa', 1200],
  ]);

  const frameworks = groups[1];
  assert.equal(frameworks.accounts[0].staleDays, 5);
  assert.equal(staleLabel(frameworks.accounts[0].staleDays ?? 0), 'stale · 5 days');
  assert.equal(frameworks.subtotalCad, 80);
  assert.equal(frameworks.includesUsd, false);
  assert.deepEqual(frameworks.debts.map((debt) => debt.name), ['CRA']);

  assert.equal(groups[2].accounts[0].balance, null);
  assert.equal(groups[2].accounts[0].staleDays, null);
  assert.equal(groups[2].subtotalCad, 0);
  assert.equal(groups[2].debts.length, 0);
  assert.equal(USD_CAD_RATE, 1.37);
});

test('a manual balance has to be a number', () => {
  assert.deepEqual(parseBalanceInput(''), { ok: false, error: 'Enter a balance.' });
  assert.deepEqual(parseBalanceInput('   '), { ok: false, error: 'Enter a balance.' });
  assert.deepEqual(parseBalanceInput('abc'), { ok: false, error: 'Enter a number.' });
  assert.deepEqual(parseBalanceInput('12.3.4'), { ok: false, error: 'Enter a number.' });
  assert.deepEqual(parseBalanceInput('1e2'), { ok: false, error: 'Enter a number.' });
  assert.deepEqual(parseBalanceInput('$1,234.50'), { ok: true, value: 1234.5 });
  assert.deepEqual(parseBalanceInput(' -20.5 '), { ok: true, value: -20.5 });
  assert.deepEqual(parseBalanceInput(10), { ok: true, value: 10 });
});
