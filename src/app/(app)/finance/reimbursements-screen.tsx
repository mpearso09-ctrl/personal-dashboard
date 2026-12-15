'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useHousehold } from '@/components/household-provider';
import { ReimbursementForm } from './reimbursement-form';
import { formatMonthTitle, halifaxToday, isActiveStatus, money } from '@/lib/budget';
import {
  ENTITY_LABELS,
  PAYER_LABELS,
  REIMBURSEMENT_PAYERS,
  buildReimbursementView,
  draftFromReimbursement,
  reimbursementArchiveWrite,
  reimbursementSaveWrite,
  toReimbursementListItem,
  wantsEarlierMonths,
  writeDeletesRow,
  type ReimbursementDraft,
  type ReimbursementListItem,
  type ReimbursementSourceRow,
} from '@/lib/reimbursements';
import { createClient } from '@/lib/supabase-browser';
import { useRefreshOnReturn } from '@/lib/use-refresh-on-return';
import { cn, formatCurrencyDecimal, formatDate } from '@/lib/utils';

type ChargeRow = {
  id: string;
  merchant: string | null;
  description: string | null;
  amount: unknown;
};

async function loadAll<T>(
  make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: string | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) return { data: [], error: error.message };
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return { data: all, error: null };
}

function chargeLabel(row: ChargeRow | undefined): string | null {
  if (!row) return null;
  const label = (row.merchant || row.description || 'Original charge').trim();
  return `${label} (${formatCurrencyDecimal(Math.abs(money(row.amount)))})`;
}

export function ReimbursementsScreen() {
  const { user, loading: authLoading } = useAuth();
  const { householdId, canEditFinances, loading: householdLoading } = useHousehold();
  const canEdit = !householdLoading && canEditFinances;
  const searchParams = useSearchParams();
  const showEarlier = wantsEarlierMonths(searchParams.get('show'));
  const [items, setItems] = useState<ReimbursementListItem[]>([]);
  // Halifax day this list was loaded for. The month bucket follows it, and both update with the rows.
  const [today, setToday] = useState(() => halifaxToday());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editRequest, setEditRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const requestId = useRef(0);

  const month = `${today.slice(0, 7)}-01`;

  const load = useCallback(async (generation: number, quiet = false): Promise<boolean> => {
    if (!householdId) {
      if (!householdLoading) setLoading(false);
      return false;
    }
    const current = () => requestId.current === generation;
    if (!quiet) setLoading(true);
    if (!quiet) setError(null);
    const supabase = createClient();
    const page = await loadAll<ReimbursementSourceRow>((from, to) =>
      supabase
        .from('reimbursements')
        .select('id, date, amount, reason, notes, paid, paid_at, paid_source, status, entity, reimbursed_by, linked_transaction_id, matched_transaction_id')
        .eq('household_id', householdId)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    if (!current()) return false;
    if (page.error) {
      if (!quiet) {
        setError('Reimbursements are not available yet.');
        setItems([]);
      }
      setLoading(false);
      return false;
    }

    const chargeIds = [...new Set(page.data.map((row) => row.linked_transaction_id).filter((id): id is string => !!id))];
    const charges = new Map<string, ChargeRow>();
    if (chargeIds.length > 0) {
      const chargePage = await loadAll<ChargeRow>((from, to) =>
        supabase
          .from('transactions')
          .select('id, merchant, description, amount')
          .eq('household_id', householdId)
          .in('id', chargeIds)
          .order('id')
          .range(from, to),
      );
      if (!current()) return false;
      if (chargePage.error) {
        if (!quiet) {
          setError('Reimbursements are not available yet.');
          setItems([]);
        }
        setLoading(false);
        return false;
      }
      for (const charge of chargePage.data) charges.set(charge.id, charge);
    }

    if (!current()) return false;
    setToday(halifaxToday());
    setError(null);
    setItems(page.data.map((row) => toReimbursementListItem(
      row,
      chargeLabel(row.linked_transaction_id ? charges.get(row.linked_transaction_id) : undefined),
    )));
    setLoading(false);
    return true;
  }, [householdId, householdLoading]);

  useEffect(() => {
    const generation = ++requestId.current;
    let cancelled = false;
    async function run() {
      await Promise.resolve();
      if (!cancelled) await load(generation);
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const refreshQuietly = useCallback(() => {
    const generation = ++requestId.current;
    void load(generation, true);
  }, [load]);
  useRefreshOnReturn(refreshQuietly);

  const view = useMemo(() => buildReimbursementView(items, month), [items, month]);
  const editorRows = [
    ...view.upcoming.flatMap((group) => group.rows),
    ...view.thisMonth,
    ...view.earlier.flatMap((group) => group.rows),
  ];

  const saveReimbursement = useCallback(async (draft: ReimbursementDraft, id: string | null) => {
    if (!user || !householdId) return 'Sign in to save a reimbursement.';
    const write = reimbursementSaveWrite({
      id,
      userId: user.id,
      householdId,
      draft,
      now: new Date().toISOString(),
    });
    if (writeDeletesRow(write)) return 'Reimbursements are archived, not deleted.';
    setBusy(true);
    setFormError(null);
    const supabase = createClient();
    const result = write.op === 'insert'
      ? await supabase.from('reimbursements').insert(write.row)
      : await supabase.from('reimbursements').update(write.patch).eq('id', write.id).eq('household_id', householdId);
    if (result.error) {
      setBusy(false);
      return 'Could not save that reimbursement.';
    }
    const generation = ++requestId.current;
    const refreshed = await load(generation, true);
    setBusy(false);
    if (!refreshed) setFormError('Saved, but the page could not refresh.');
    return refreshed ? null : 'Saved, but the page could not refresh.';
  }, [user, householdId, load]);

  const archiveReimbursement = useCallback(async (id: string) => {
    if (!householdId) return 'Sign in to archive a reimbursement.';
    const write = reimbursementArchiveWrite(id);
    if (write.op !== 'update' || write.patch.status !== 'archived' || writeDeletesRow(write)) {
      return 'Could not archive that reimbursement.';
    }
    setBusy(true);
    setFormError(null);
    const supabase = createClient();
    const { error: archiveError } = await supabase
      .from('reimbursements')
      .update(write.patch)
      .eq('id', write.id)
      .eq('household_id', householdId);
    if (archiveError) {
      setBusy(false);
      setFormError('Could not archive that reimbursement.');
      return 'Could not archive that reimbursement.';
    }
    const generation = ++requestId.current;
    const refreshed = await load(generation, true);
    setBusy(false);
    setConfirmId(null);
    if (editRequest?.id === id) setEditRequest(null);
    if (!refreshed) setFormError('Archived, but the page could not refresh.');
    return refreshed ? null : 'Archived, but the page could not refresh.';
  }, [householdId, load, editRequest?.id]);

  async function togglePaid(row: ReimbursementListItem) {
    const draft = { ...draftFromReimbursement(row), paid: !row.markedPaid };
    const message = await saveReimbursement(draft, row.id);
    if (message) setFormError(message);
  }

  if (authLoading || (user && !householdId)) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return <div className="text-center text-zinc-400 py-20">Please sign in to view reimbursements.</div>;
  }

  const earlierHref = showEarlier ? '/finance/reimbursements' : '/finance/reimbursements?show=earlier';

  return (
    <div className="mx-auto w-full max-w-lg space-y-6">
      <section aria-label="Still owed" className="space-y-3">
        <h1 className="text-center text-sm font-medium text-zinc-400">Still owed</h1>
        <div className="grid grid-cols-3 gap-2">
          {REIMBURSEMENT_PAYERS.map((payer) => (
            <div key={payer} className="rounded-xl border border-zinc-800 bg-zinc-900 px-2 py-4 text-center">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-zinc-500">{PAYER_LABELS[payer].toUpperCase()}</p>
              <p className="mt-2 text-lg font-semibold leading-tight tracking-tight text-white tabular-nums break-words sm:text-2xl">
                {formatCurrencyDecimal(view.totals[payer])}
              </p>
              <p className="mt-2 text-xs text-zinc-500">owed</p>
            </div>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
        </div>
      ) : error ? (
        <p className="text-center text-sm text-zinc-400">{error}</p>
      ) : (
        <>
          <MonthBlock
            title={formatMonthTitle(month)}
            rows={view.thisMonth}
            empty="Nothing this month."
            canEdit={canEdit}
            busy={busy}
            confirmId={confirmId}
            onEdit={(id) => setEditRequest({ id, nonce: Date.now() })}
            onTogglePaid={(row) => void togglePaid(row)}
            onAskArchive={setConfirmId}
            onArchive={(id) => void archiveReimbursement(id)}
          />

          {view.upcoming.map((group) => (
            <MonthBlock
              key={group.month}
              title={formatMonthTitle(group.month)}
              rows={group.rows}
              empty=""
              canEdit={canEdit}
              busy={busy}
              confirmId={confirmId}
              onEdit={(id) => setEditRequest({ id, nonce: Date.now() })}
              onTogglePaid={(row) => void togglePaid(row)}
              onAskArchive={setConfirmId}
              onArchive={(id) => void archiveReimbursement(id)}
            />
          ))}

          {canEdit ? (
            <ReimbursementForm
              rows={editorRows}
              defaultDate={today}
              defaultEntity="personal"
              editRequest={editRequest}
              busy={busy}
              error={formError}
              onSave={saveReimbursement}
            />
          ) : null}

          <Link
            href={earlierHref}
            className="flex w-full items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-white min-h-[44px]"
          >
            {showEarlier ? 'Hide earlier months' : 'Earlier months'}
          </Link>

          {showEarlier ? (
            view.earlier.length === 0 ? (
              <p className="text-center text-sm text-zinc-500">No earlier reimbursements.</p>
            ) : (
              view.earlier.map((group) => (
                <MonthBlock
                  key={group.month}
                  title={formatMonthTitle(group.month)}
                  rows={group.rows}
                  empty=""
                  canEdit={canEdit}
                  busy={busy}
                  confirmId={confirmId}
                  onEdit={(id) => setEditRequest({ id, nonce: Date.now() })}
                  onTogglePaid={(row) => void togglePaid(row)}
                  onAskArchive={setConfirmId}
                  onArchive={(id) => void archiveReimbursement(id)}
                />
              ))
            )
          ) : null}
        </>
      )}
    </div>
  );
}

function MonthBlock({
  title,
  rows,
  empty,
  canEdit,
  busy,
  confirmId,
  onEdit,
  onTogglePaid,
  onAskArchive,
  onArchive,
}: {
  title: string;
  rows: ReimbursementListItem[];
  empty: string;
  canEdit: boolean;
  busy: boolean;
  confirmId: string | null;
  onEdit: (id: string) => void;
  onTogglePaid: (row: ReimbursementListItem) => void;
  onAskArchive: (id: string | null) => void;
  onArchive: (id: string) => void;
}) {
  const headingId = `reimb-${title.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className="px-1 text-[11px] font-semibold tracking-[0.16em] text-zinc-500">{title.toUpperCase()}</h2>
      {rows.length === 0 ? (
        empty ? <p className="px-1 text-sm text-zinc-500">{empty}</p> : null
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <ReimbursementRow
              key={row.id}
              row={row}
              canEdit={canEdit}
              busy={busy}
              confirming={confirmId === row.id}
              onEdit={() => onEdit(row.id)}
              onTogglePaid={() => onTogglePaid(row)}
              onAskArchive={() => onAskArchive(row.id)}
              onCancelArchive={() => onAskArchive(null)}
              onArchive={() => onArchive(row.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ReimbursementRow({
  row,
  canEdit,
  busy,
  confirming,
  onEdit,
  onTogglePaid,
  onAskArchive,
  onCancelArchive,
  onArchive,
}: {
  row: ReimbursementListItem;
  canEdit: boolean;
  busy: boolean;
  confirming: boolean;
  onEdit: () => void;
  onTogglePaid: () => void;
  onAskArchive: () => void;
  onCancelArchive: () => void;
  onArchive: () => void;
}) {
  const payer = row.reimbursedBy ? `${PAYER_LABELS[row.reimbursedBy]} owes it` : 'Nobody assigned';
  return (
    <li className={cn('rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3', row.settled && 'opacity-60')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-start gap-2 text-base font-medium text-white">
            {row.settled ? <Check aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> : null}
            <span className="break-words">
              {row.settled ? <span className="sr-only">Paid. </span> : null}
              {row.reason || 'Reimbursement'}
            </span>
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            {formatDate(row.date)}
            {' · '}
            {ENTITY_LABELS[row.entity]}
            {' · '}
            {payer}
          </p>
          {row.notes ? <p className="mt-1 text-sm text-zinc-500 break-words">{row.notes}</p> : null}
          {row.charge ? <p className="mt-1 text-sm text-zinc-500">Original charge: {row.charge}</p> : null}
        </div>
        <p className="shrink-0 text-base font-semibold text-white tabular-nums">{formatCurrencyDecimal(row.amount)}</p>
      </div>
      {canEdit && isActiveStatus(row.status) ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onTogglePaid}
            disabled={busy}
            aria-pressed={row.markedPaid}
            className="rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-100 min-h-[44px] disabled:opacity-50"
          >
            {row.markedPaid ? 'Mark unpaid' : 'Mark paid'}
          </button>
          <button type="button" onClick={onEdit} disabled={busy} className="rounded-lg bg-zinc-800 px-3 text-sm font-medium text-white min-h-[44px] disabled:opacity-50">
            Edit
          </button>
          {confirming ? (
            <>
              <button type="button" onClick={onArchive} disabled={busy} className="rounded-lg bg-red-600/80 px-3 text-sm font-medium text-white min-h-[44px] disabled:opacity-50">
                Confirm archive
              </button>
              <button type="button" onClick={onCancelArchive} disabled={busy} className="rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-200 min-h-[44px] disabled:opacity-50">
                Cancel
              </button>
            </>
          ) : (
            <button type="button" onClick={onAskArchive} disabled={busy} className="rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-200 min-h-[44px] disabled:opacity-50">
              Archive
            </button>
          )}
        </div>
      ) : null}
    </li>
  );
}
