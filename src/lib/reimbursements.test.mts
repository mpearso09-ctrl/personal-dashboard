import assert from 'node:assert/strict';
import test from 'node:test';
import {
  reimbursementArchiveWrite,
  reimbursementSaveWrite,
  writeDeletesRow,
  type ReimbursementDraft,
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
