import { isActiveStatus, money, monthEnd } from './budget.ts';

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

export type ReimbursementSourceRow = {
  id: string;
  date: string;
  amount: unknown;
  reason?: string | null;
  notes?: string | null;
  paid?: boolean | null;
  paid_at?: string | null;
  paid_source?: string | null;
  status?: string | null;
  entity?: string | null;
  reimbursed_by?: string | null;
  linked_transaction_id?: string | null;
  matched_transaction_id?: string | null;
};

export type ReimbursementListItem = ReimbursementEditorRow & {
  settled: boolean;
  status: string | null;
};

export type ReimbursementMonthGroup = {
  month: string;
  rows: ReimbursementListItem[];
};

export type ReimbursementView = {
  totals: Record<ReimbursementPayer, number>;
  thisMonth: ReimbursementListItem[];
  upcoming: ReimbursementMonthGroup[];
  earlier: ReimbursementMonthGroup[];
};

/** Paid in the app, or already taken care of by a matched transaction. */
export function reimbursementSettled(row: {
  paid?: boolean | null;
  paid_at?: string | null;
  matched_transaction_id?: string | null;
}): boolean {
  return row.paid === true || !!row.paid_at || !!row.matched_transaction_id;
}

export function wantsEarlierMonths(value: string | null | undefined): boolean {
  return value === 'earlier';
}

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function monthKey(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return `${match[1]}-${match[2]}-01`;
}

function byNewest(a: ReimbursementListItem, b: ReimbursementListItem): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

export function toReimbursementListItem(row: ReimbursementSourceRow, charge: string | null): ReimbursementListItem {
  const markedPaid = row.paid === true || !!row.paid_at;
  return {
    id: row.id,
    date: row.date,
    amount: Math.abs(money(row.amount)),
    reason: row.reason?.trim() ?? '',
    notes: row.notes ?? '',
    paid: reimbursementSettled(row),
    markedPaid,
    paidAt: row.paid_at ?? null,
    paidSource: reimbursementPaidSource(row.paid_source),
    entity: reimbursementEntity(row.entity),
    reimbursedBy: reimbursementPayer(row.reimbursed_by),
    linkedTransactionId: row.linked_transaction_id ?? null,
    charge,
    settled: reimbursementSettled(row),
    status: row.status ?? null,
  };
}

function groupMonths(rows: ReimbursementListItem[]): ReimbursementMonthGroup[] {
  const groups = new Map<string, ReimbursementListItem[]>();
  for (const row of rows) {
    const month = monthKey(row.date);
    if (!month) continue;
    const list = groups.get(month) ?? [];
    list.push(row);
    groups.set(month, list);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([month, monthRows]) => ({ month, rows: monthRows.sort(byNewest) }));
}

/**
 * Outstanding totals cover every unpaid, non-archived row.
 * The default list is the Halifax month in `currentMonth`. Older months stay grouped for the earlier toggle.
 * A later month stays out of that toggle so it is not hidden as "earlier".
 */
export function buildReimbursementView(items: ReimbursementListItem[], currentMonth: string): ReimbursementView {
  const totals: Record<ReimbursementPayer, number> = { protocase: 0, frameworks: 0, mmp: 0 };
  const active = items.filter((row) => isActiveStatus(row.status));
  for (const row of active) {
    if (row.settled || !row.reimbursedBy) continue;
    totals[row.reimbursedBy] = cents(totals[row.reimbursedBy] + Math.abs(row.amount));
  }

  const end = monthEnd(currentMonth);

  const thisMonth: ReimbursementListItem[] = [];
  const upcoming: ReimbursementListItem[] = [];
  const earlier: ReimbursementListItem[] = [];
  for (const row of active) {
    const month = monthKey(row.date);
    if (!month || (row.date >= currentMonth && row.date <= end)) thisMonth.push(row);
    else if (row.date > end) upcoming.push(row);
    else earlier.push(row);
  }

  return {
    totals,
    thisMonth: thisMonth.sort(byNewest),
    upcoming: groupMonths(upcoming),
    earlier: groupMonths(earlier),
  };
}

export function writeDeletesRow(write: { op: string }): boolean {
  return write.op === 'delete';
}
