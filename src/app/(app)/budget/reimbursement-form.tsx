'use client';

import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { InputField } from '@/app/(app)/finances/shared';
import {
  ENTITY_LABELS,
  PAYER_LABELS,
  REIMBURSEMENT_ENTITIES,
  REIMBURSEMENT_PAYERS,
  draftFromReimbursement,
  emptyReimbursementDraft,
  type ReimbursementDraft,
  type ReimbursementEditorRow,
  type ReimbursementEntity,
} from '@/lib/reimbursements';
import { cn, formatCurrencyDecimal, formatDate } from '@/lib/utils';

export function ReimbursementForm({
  rows,
  defaultDate,
  defaultEntity,
  busy,
  error,
  onSave,
  onArchive,
}: {
  rows: ReimbursementEditorRow[];
  defaultDate: string;
  defaultEntity: ReimbursementEntity;
  busy: boolean;
  error: string | null;
  onSave: (draft: ReimbursementDraft, id: string | null) => Promise<string | null>;
  onArchive: (id: string) => Promise<string | null>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReimbursementDraft>(() => emptyReimbursementDraft(defaultDate, defaultEntity));
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  function startNew() {
    setEditingId(null);
    setDraft(emptyReimbursementDraft(defaultDate, defaultEntity));
    setLocalError(null);
    setConfirmArchiveId(null);
  }

  function startEdit(row: ReimbursementEditorRow) {
    setEditingId(row.id);
    setDraft(draftFromReimbursement(row));
    setLocalError(null);
    setConfirmArchiveId(null);
  }

  async function save() {
    if (!draft.reason.trim() || !(draft.amount > 0) || !draft.date) {
      setLocalError('Add a date, an amount, and what it was for.');
      return;
    }
    setLocalError(null);
    const message = await onSave(draft, editingId);
    if (message) {
      setLocalError(message);
      return;
    }
    startNew();
  }

  async function archive(id: string) {
    setLocalError(null);
    const message = await onArchive(id);
    if (message) {
      setLocalError(message);
      return;
    }
    if (editingId === id) startNew();
    setConfirmArchiveId(null);
  }

  const shownError = localError || error;

  return (
    <div className="space-y-4 border-t border-zinc-800 pt-4">
      <div>
        <h3 className="text-sm font-semibold text-white">{editingId ? 'Edit reimbursement' : 'New reimbursement'}</h3>
        <p className="mt-1 text-xs text-zinc-500">The original charge stays read-only. The Accountant links it. The list follows the month and entity filter above.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <InputField label="Date" type="date" value={draft.date} onChange={(value) => setDraft((current) => ({ ...current, date: value }))} />
        <InputField
          label="Amount ($)"
          value={draft.amount || ''}
          step="0.01"
          onChange={(value) => setDraft((current) => ({ ...current, amount: Number.parseFloat(value) || 0 }))}
        />
        <InputField
          label="What it was for"
          type="text"
          value={draft.reason}
          onChange={(value) => setDraft((current) => ({ ...current, reason: value }))}
          className="sm:col-span-2"
        />
        <InputField
          label="Notes"
          type="text"
          value={draft.notes}
          placeholder="Optional"
          onChange={(value) => setDraft((current) => ({ ...current, notes: value }))}
          className="sm:col-span-2"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs text-zinc-400">Entity</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Entity">
          {REIMBURSEMENT_ENTITIES.map((entity) => (
            <button
              key={entity}
              type="button"
              aria-pressed={draft.entity === entity}
              onClick={() => setDraft((current) => ({ ...current, entity }))}
              className={cn(
                'px-3 py-2 rounded-lg text-sm font-medium min-h-[44px]',
                draft.entity === entity ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-300',
              )}
            >
              {ENTITY_LABELS[entity]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-xs text-zinc-400">Who owes it</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Who owes it">
          {REIMBURSEMENT_PAYERS.map((payer) => (
            <button
              key={payer}
              type="button"
              aria-pressed={draft.reimbursedBy === payer}
              onClick={() => setDraft((current) => ({ ...current, reimbursedBy: current.reimbursedBy === payer ? '' : payer }))}
              className={cn(
                'px-3 py-2 rounded-lg text-sm font-medium min-h-[44px]',
                draft.reimbursedBy === payer ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-300',
              )}
            >
              {PAYER_LABELS[payer]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-zinc-300 min-h-[44px]">
        <input
          type="checkbox"
          checked={draft.paid}
          onChange={(event) => setDraft((current) => ({ ...current, paid: event.target.checked }))}
          className="rounded bg-zinc-800 border-zinc-700"
        />
        Paid
      </label>

      {editingId ? <LinkedCharge row={rows.find((row) => row.id === editingId)} /> : (
        <p className="text-xs text-zinc-500">Original charge: left blank until the Accountant links it.</p>
      )}

      {shownError ? <p className="text-sm text-red-300" role="alert">{shownError}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium min-h-[44px]"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {editingId ? 'Save changes' : 'Add reimbursement'}
        </button>
        {editingId ? (
          <button type="button" onClick={startNew} disabled={busy} className="px-4 py-2 rounded-lg text-sm text-zinc-300 bg-zinc-800 min-h-[44px] disabled:opacity-50">
            Cancel
          </button>
        ) : null}
      </div>

      <ul className="space-y-2">
        {rows.length === 0 ? <li className="text-sm text-zinc-500">No reimbursements in this view.</li> : null}
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg bg-zinc-800 px-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white break-words">{row.reason}</div>
                <div className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  {formatDate(row.date)}
                  {' · '}
                  {ENTITY_LABELS[row.entity]}
                  {row.reimbursedBy ? ` · ${PAYER_LABELS[row.reimbursedBy]} owes it` : ' · Nobody assigned'}
                  {row.markedPaid ? ' · Paid' : ' · Outstanding'}
                  {row.notes ? ` · ${row.notes}` : ''}
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  {row.charge ? `Original charge: ${row.charge}` : 'No charge linked yet'}
                </div>
              </div>
              <div className="text-sm font-semibold text-white shrink-0">{formatCurrencyDecimal(row.amount)}</div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => startEdit(row)} disabled={busy} className="px-3 py-2 rounded-lg text-sm bg-zinc-700 text-white min-h-[44px] disabled:opacity-50">
                Edit
              </button>
              {confirmArchiveId === row.id ? (
                <button type="button" onClick={() => void archive(row.id)} disabled={busy} className="px-3 py-2 rounded-lg text-sm bg-red-600/80 text-white min-h-[44px] disabled:opacity-50">
                  Confirm archive
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmArchiveId(row.id)} disabled={busy} className="px-3 py-2 rounded-lg text-sm bg-zinc-700 text-zinc-200 min-h-[44px] disabled:opacity-50">
                  Archive
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LinkedCharge({ row }: { row: ReimbursementEditorRow | undefined }) {
  return (
    <div>
      <div className="text-xs text-zinc-400">Original charge</div>
      <p className="mt-1 text-sm text-zinc-200">
        {row?.charge ? row.charge : 'No charge linked yet'}
      </p>
      {row?.linkedTransactionId ? (
        <p className="text-xs text-zinc-500 mt-1">Linked, and not editable here.</p>
      ) : null}
    </div>
  );
}
