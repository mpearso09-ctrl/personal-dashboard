import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReimbursementView,
  reimbursementArchiveWrite,
  reimbursementSaveWrite,
  toReimbursementListItem,
  wantsEarlierMonths,
  writeDeletesRow,
  type ReimbursementDraft,
  type ReimbursementSourceRow,
} from './reimbursements.ts';

function draft(overrides: Partial<ReimbursementDraft> = {}): ReimbursementDraft {
  return {
    date: '2026-12-08',
    amount: 42.5,
    reason: 'Parking',
    notes: 'Airport',
    paid: false,
    entity: 'personal',
    reimbursedBy: 'protocase',
    wasPaid: false,
    paidAt: null,
    paidSource: null,
    ...overrides,
  };
}

test('archiving a reimbursement sets status to archived and does not delete the row', () => {
  const write = reimbursementArchiveWrite('reimb-1');
  assert.equal(write.op, 'update');
  assert.equal(write.id, 'reimb-1');
  assert.deepEqual(write.patch, { status: 'archived' });
  assert.equal(writeDeletesRow(write), false);
  assert.equal(JSON.stringify(write).includes('delete'), false);
});

test('saving a reimbursement writes the editable fields and leaves the linked charge alone', () => {
  const created = reimbursementSaveWrite({
    userId: 'mike',
    householdId: 'home',
    draft: draft({ paid: true }),
    now: '2026-12-08T15:00:00.000Z',
  });
  assert.equal(created.op, 'insert');
  if (created.op !== 'insert') return;
  assert.equal(created.row.entity, 'personal');
  assert.equal(created.row.reimbursed_by, 'protocase');
  assert.equal(created.row.paid, true);
  assert.equal(created.row.paid_at, '2026-12-08T15:00:00.000Z');
  assert.equal(created.row.paid_source, 'manual');
  assert.equal(created.row.status, 'active');
  assert.equal(created.row.user_id, 'mike');
  assert.equal('linked_transaction_id' in created.row, false);
  assert.equal(writeDeletesRow(created), false);

  const edited = reimbursementSaveWrite({
    id: 'reimb-1',
    userId: 'mike',
    householdId: 'home',
    draft: draft({
      paid: true,
      wasPaid: true,
      paidAt: '2026-12-01T12:00:00.000Z',
      paidSource: 'accountant',
      entity: 'frameworks',
      reimbursedBy: 'mmp',
    }),
    now: '2026-12-08T15:00:00.000Z',
  });
  assert.equal(edited.op, 'update');
  if (edited.op !== 'update') return;
  assert.equal(edited.patch.paid_at, '2026-12-01T12:00:00.000Z');
  assert.equal(edited.patch.paid_source, 'accountant');
  assert.equal(edited.patch.entity, 'frameworks');
  assert.equal(edited.patch.reimbursed_by, 'mmp');
  assert.equal('linked_transaction_id' in edited.patch, false);
  assert.equal(writeDeletesRow(edited), false);
});

function source(overrides: Partial<ReimbursementSourceRow> & Pick<ReimbursementSourceRow, 'id' | 'date' | 'amount' | 'reason'>): ReimbursementSourceRow {
  return {
    paid: false,
    status: 'active',
    entity: 'personal',
    reimbursed_by: 'protocase',
    ...overrides,
  };
}

test('the reimbursements tab totals what is still owed and splits the current month from earlier ones', () => {
  const view = buildReimbursementView([
    toReimbursementListItem(source({ id: 'park', date: '2026-12-02', amount: 10.1, reason: 'Parking', notes: 'Airport' }), null),
    toReimbursementListItem(source({ id: 'lunch', date: '2026-12-03', amount: '0.2', reason: 'Lunch', paid: true, paid_at: '2026-12-04T00:00:00Z' }), null),
    toReimbursementListItem(source({ id: 'nov', date: '2026-11-20', amount: 20, reason: 'November tools', reimbursed_by: 'frameworks' }), null),
    toReimbursementListItem(source({ id: 'nov-early', date: '2026-11-02', amount: 1, reason: 'Earlier November', reimbursed_by: 'frameworks' }), null),
    toReimbursementListItem(source({ id: 'oct', date: '2026-10-09', amount: 4, reason: 'October', reimbursed_by: 'mmp' }), null),
    toReimbursementListItem(source({ id: 'matched', date: '2026-12-01', amount: 7, reason: 'Matched meal', reimbursed_by: 'mmp', matched_transaction_id: 'txn-1' }), 'Cafe ($7.00)'),
    toReimbursementListItem(source({ id: 'gone', date: '2026-12-01', amount: 100, reason: 'Archived', reimbursed_by: 'mmp', status: 'archived' }), null),
    toReimbursementListItem(source({ id: 'loose', date: '2026-12-08', amount: 3, reason: 'Loose receipt', reimbursed_by: null }), null),
    toReimbursementListItem(source({ id: 'later', date: '2027-01-04', amount: 8, reason: 'January trip', reimbursed_by: 'mmp' }), null),
  ], '2026-12-01');

  assert.deepEqual(view.totals, { protocase: 10.1, frameworks: 21, mmp: 12 });
  assert.deepEqual(view.thisMonth.map((row) => row.id), ['loose', 'lunch', 'park', 'matched']);
  assert.equal(view.thisMonth.find((row) => row.id === 'park')?.reason, 'Parking');
  assert.equal(view.thisMonth.find((row) => row.id === 'park')?.notes, 'Airport');
  assert.equal(view.thisMonth.find((row) => row.id === 'park')?.settled, false);
  assert.equal(view.thisMonth.find((row) => row.id === 'lunch')?.settled, true);
  assert.equal(view.thisMonth.find((row) => row.id === 'matched')?.settled, true);
  assert.equal(view.thisMonth.find((row) => row.id === 'matched')?.markedPaid, false);
  assert.equal(view.thisMonth.find((row) => row.id === 'matched')?.charge, 'Cafe ($7.00)');
  assert.deepEqual(view.earlier.map((group) => group.month), ['2026-11-01', '2026-10-01']);
  assert.deepEqual(view.earlier[0].rows.map((row) => row.id), ['nov', 'nov-early']);
  assert.deepEqual(view.upcoming.map((group) => group.month), ['2027-01-01']);
  assert.equal(view.thisMonth.some((row) => row.id === 'gone'), false);
  assert.equal(wantsEarlierMonths('earlier'), true);
  assert.equal(wantsEarlierMonths('all'), false);
  assert.equal(wantsEarlierMonths(null), false);
});
