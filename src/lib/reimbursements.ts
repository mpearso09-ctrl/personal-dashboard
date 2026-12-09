export const REIMBURSEMENT_ENTITIES = ['personal', 'frameworks', 'mmp'] as const;
export type ReimbursementEntity = (typeof REIMBURSEMENT_ENTITIES)[number];

export const REIMBURSEMENT_PAYERS = ['protocase', 'frameworks', 'mmp'] as const;
export type ReimbursementPayer = (typeof REIMBURSEMENT_PAYERS)[number];

export const ENTITY_LABELS: Record<ReimbursementEntity, string> = {
  personal: 'Personal',
  frameworks: 'Frameworks',
  mmp: 'MMP',
};

export const PAYER_LABELS: Record<ReimbursementPayer, string> = {
  protocase: 'Protocase',
  frameworks: 'Frameworks',
  mmp: 'MMP',
};

export type ReimbursementDraft = {
  date: string;
  amount: number;
  reason: string;
  notes: string;
  paid: boolean;
  entity: ReimbursementEntity;
  reimbursedBy: ReimbursementPayer | '';
  wasPaid: boolean;
  paidAt: string | null;
  paidSource: 'manual' | 'accountant' | null;
};

export type ReimbursementEditorRow = {
  id: string;
  date: string;
  amount: number;
  reason: string;
  notes: string;
  paid: boolean;
  markedPaid: boolean;
  paidAt: string | null;
  paidSource: 'manual' | 'accountant' | null;
  entity: ReimbursementEntity;
  reimbursedBy: ReimbursementPayer | '';
  linkedTransactionId: string | null;
  charge: string | null;
};

export type ReimbursementInsert = {
  op: 'insert';
  row: Record<string, unknown>;
};

export type ReimbursementUpdate = {
  op: 'update';
  id: string;
  patch: Record<string, unknown>;
};

export type ReimbursementWrite = ReimbursementInsert | ReimbursementUpdate;

export function reimbursementEntity(value: string | null | undefined): ReimbursementEntity {
  if (value === 'frameworks' || value === 'mmp') return value;
  return 'personal';
}

export function reimbursementPayer(value: string | null | undefined): ReimbursementPayer | '' {
  if (value === 'protocase' || value === 'frameworks' || value === 'mmp') return value;
  return '';
}

export function reimbursementPaidSource(value: string | null | undefined): 'manual' | 'accountant' | null {
  if (value === 'manual' || value === 'accountant') return value;
  return null;
}

export function emptyReimbursementDraft(date: string, entity: ReimbursementEntity): ReimbursementDraft {
  return {
    date,
    amount: 0,
    reason: '',
    notes: '',
    paid: false,
    entity,
    reimbursedBy: '',
    wasPaid: false,
    paidAt: null,
    paidSource: null,
  };
}

export function draftFromReimbursement(row: ReimbursementEditorRow): ReimbursementDraft {
  return {
    date: row.date,
    amount: row.amount,
    reason: row.reason,
    notes: row.notes,
    paid: row.markedPaid,
    entity: row.entity,
    reimbursedBy: row.reimbursedBy,
    wasPaid: row.markedPaid,
    paidAt: row.paidAt,
    paidSource: row.paidSource,
  };
}

function savedFields(draft: ReimbursementDraft, now: string): Record<string, unknown> {
  const paidAt = draft.paid ? (draft.wasPaid && draft.paidAt ? draft.paidAt : now) : null;
  const paidSource = draft.paid ? (draft.wasPaid && draft.paidSource ? draft.paidSource : 'manual') : null;
  return {
    date: draft.date,
    amount: draft.amount,
    reason: draft.reason.trim(),
    notes: draft.notes.trim() ? draft.notes.trim() : null,
    paid: draft.paid,
    paid_at: paidAt,
    paid_source: paidSource,
    entity: draft.entity,
    reimbursed_by: draft.reimbursedBy || null,
    status: 'active',
  };
}

/** Insert or update. The linked original charge is never written from the form. */
export function reimbursementSaveWrite(args: {
  id?: string | null;
  userId: string;
  householdId: string;
  draft: ReimbursementDraft;
  now: string;
}): ReimbursementWrite {
  const fields = savedFields(args.draft, args.now);
  if (args.id) return { op: 'update', id: args.id, patch: fields };
  return {
    op: 'insert',
    row: {
      ...fields,
      user_id: args.userId,
      household_id: args.householdId,
    },
  };
}

/** Removing a reimbursement archives the row. There is no delete. */
export function reimbursementArchiveWrite(id: string): ReimbursementUpdate {
  return { op: 'update', id, patch: { status: 'archived' } };
}

export function writeDeletesRow(write: { op: string }): boolean {
  return write.op === 'delete';
}
