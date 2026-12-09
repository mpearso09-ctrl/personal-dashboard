'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useHousehold } from '@/components/household-provider';
import {
  USD_CAD_RATE,
  buildBalanceGroups,
  formatNativeBalance,
  parseBalanceInput,
  staleLabel,
  type AccountBalanceRow,
  type AccountTileModel,
  type StripAccount,
  type StripDebt,
} from '@/lib/account-balances';
import { halifaxToday } from '@/lib/budget';
import { createClient } from '@/lib/supabase-browser';
import { formatCurrencyDecimal } from '@/lib/utils';
import { updateManualBalance } from './update-balance';

type AccountQueryRow = {
  id: string;
  name: string;
  last4: string | null;
  entity: string | null;
  currency: string | null;
  status: string | null;
  sort_order: number | null;
  balance_source: string | null;
};

type DebtQueryRow = {
  id: string;
  name: string;
  lender: string | null;
  balance: unknown;
  entity: string | null;
  status: string | null;
};

type BalanceQueryRow = {
  account_id: string;
  date: string;
  balance: unknown;
};

export function AccountBalances() {
  const { householdId, canEditFinances, loading: householdLoading } = useHousehold();
  const canUpdate = !householdLoading && canEditFinances;
  const [accounts, setAccounts] = useState<StripAccount[]>([]);
  const [debts, setDebts] = useState<StripDebt[]>([]);
  const [balances, setBalances] = useState<AccountBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (generation: number) => {
    if (!householdId) {
      if (!householdLoading) setLoading(false);
      return;
    }
    const current = () => requestId.current === generation;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const [accountRes, debtRes] = await Promise.all([
      supabase
        .from('accounts')
        .select('id, name, last4, entity, currency, status, sort_order, balance_source')
        .eq('household_id', householdId)
        .order('sort_order'),
      supabase
        .from('debts')
        .select('id, name, lender, balance, apr, min_payment, planned_payment, entity, status')
        .eq('household_id', householdId)
        .order('name'),
    ]);
    if (!current()) return;
    if (accountRes.error || debtRes.error) {
      setError('Account balances are not available yet.');
      setLoading(false);
      return;
    }

    const nextAccounts = ((accountRes.data ?? []) as AccountQueryRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      last4: row.last4,
      entity: row.entity,
      currency: row.currency,
      status: row.status,
      sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
      balanceSource: row.balance_source,
    }));
    const nextDebts = ((debtRes.data ?? []) as DebtQueryRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      lender: row.lender,
      balance: row.balance,
      entity: row.entity,
      status: row.status,
    }));

    let nextBalances: AccountBalanceRow[] = [];
    if (nextAccounts.length > 0) {
      const pages = await Promise.all(nextAccounts.map(async (account) => {
        const { data, error: balanceError } = await supabase
          .from('account_balances')
          .select('account_id, date, balance')
          .eq('household_id', householdId)
          .eq('account_id', account.id)
          .order('date', { ascending: false })
          .limit(1);
        return { data, error: balanceError };
      }));
      if (!current()) return;
      if (pages.some((page) => page.error)) {
        setError('Account balances are not available yet.');
        setLoading(false);
        return;
      }
      nextBalances = pages.flatMap((page) =>
        ((page.data ?? []) as BalanceQueryRow[]).map((row) => ({
          accountId: row.account_id,
          date: row.date,
          balance: row.balance,
        })),
      );
    }

    if (!current()) return;
    setAccounts(nextAccounts);
    setDebts(nextDebts);
    setBalances(nextBalances);
    setLoading(false);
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

  const today = halifaxToday();
  const groups = useMemo(
    () => buildBalanceGroups({ accounts, balances, debts, today }),
    [accounts, balances, debts, today],
  );

  function openEditor(tile: AccountTileModel) {
    setEditingId(tile.id);
    setDraft(tile.balance == null ? '' : String(tile.balance));
    setFieldError(null);
  }

  async function saveBalance(accountId: string) {
    const parsed = parseBalanceInput(draft);
    if (!parsed.ok) {
      setFieldError(parsed.error);
      return;
    }
    setPendingId(accountId);
    setFieldError(null);
    const result = await updateManualBalance(accountId, draft);
    setPendingId(null);
    if (!result.ok) {
      setFieldError(result.error);
      return;
    }
    setBalances((rows) => [
      ...rows.filter((row) => row.accountId !== accountId || row.date !== result.date),
      { accountId, date: result.date, balance: result.balance },
    ]);
    setEditingId(null);
    setDraft('');
  }

  return (
    <section aria-label="Account balances" className="space-y-3">
      <h2 className="text-lg font-semibold text-white">Account balances</h2>
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading balances…
        </div>
      ) : error ? (
        <p className="text-sm text-zinc-400">{error}</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-zinc-400">No active accounts.</p>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.id} className="space-y-2">
              <h3 className="text-sm font-semibold text-zinc-200">{group.label}</h3>
              {group.accounts.length > 0 ? (
                <ul className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-2">
                  {group.accounts.map((tile) => (
                    <BalanceTile
                      key={tile.id}
                      tile={tile}
                      canUpdate={canUpdate}
                      editing={editingId === tile.id}
                      draft={editingId === tile.id ? draft : ''}
                      error={editingId === tile.id ? fieldError : null}
                      pending={pendingId === tile.id}
                      onEdit={() => openEditor(tile)}
                      onDraft={setDraft}
                      onCancel={() => {
                        setEditingId(null);
                        setFieldError(null);
                      }}
                      onSave={() => void saveBalance(tile.id)}
                    />
                  ))}
                </ul>
              ) : null}
              {group.debts.length > 0 ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2">
                  <p className="text-sm font-medium text-zinc-300">Credit & loans</p>
                  <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                    {group.debts.map((debt) => (
                      <li key={debt.id} className="flex items-baseline gap-2 text-sm min-w-0">
                        <span className="text-zinc-300">
                          {debt.name}
                          {debt.lender ? <span className="text-zinc-500"> · {debt.lender}</span> : null}
                        </span>
                        <span className="font-semibold text-white tabular-nums">{formatCurrencyDecimal(debt.balance)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {group.accounts.length > 0 ? (
                <p className="text-sm text-zinc-300">
                  Subtotal{' '}
                  <span className="font-semibold text-white tabular-nums">{formatCurrencyDecimal(group.subtotalCad)}</span>
                  {group.includesUsd ? <span className="text-zinc-500"> · USD at {USD_CAD_RATE}</span> : null}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function BalanceTile({
  tile,
  canUpdate,
  editing,
  draft,
  error,
  pending,
  onEdit,
  onDraft,
  onCancel,
  onSave,
}: {
  tile: AccountTileModel;
  canUpdate: boolean;
  editing: boolean;
  draft: string;
  error: string | null;
  pending: boolean;
  onEdit: () => void;
  onDraft: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `balance-error-${tile.id}`;

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  return (
    <li className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-3 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-white truncate" title={tile.name}>{tile.name}</p>
        {tile.manual ? <span className="shrink-0 text-sm font-medium text-zinc-300">Manual</span> : null}
      </div>
      {tile.last4 ? <p className="text-sm text-zinc-400">··{tile.last4}</p> : null}
      {tile.balance == null ? (
        <p className="text-sm text-zinc-500">No balance yet</p>
      ) : (
        <>
          <p className="text-base font-semibold text-white tabular-nums">{formatNativeBalance(tile.balance, tile.currency)}</p>
          {tile.currency === 'USD' && tile.cadAmount != null ? (
            <p className="text-sm text-zinc-400 tabular-nums">{formatCurrencyDecimal(tile.cadAmount)} CAD</p>
          ) : null}
          {tile.asOfLabel ? <p className="text-sm text-zinc-400">as of {tile.asOfLabel}</p> : null}
        </>
      )}
      {tile.staleDays != null ? (
        <p className="self-start rounded-full bg-amber-400/15 px-2 py-0.5 text-sm font-medium text-amber-300">
          {staleLabel(tile.staleDays)}
        </p>
      ) : null}
      {tile.manual && canUpdate ? (
        editing ? (
          <form
            className="mt-1 flex flex-wrap items-center gap-2"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              onSave();
            }}
          >
            <label className="sr-only" htmlFor={`balance-${tile.id}`}>New balance for {tile.name}</label>
            <input
              ref={inputRef}
              id={`balance-${tile.id}`}
              name="balance"
              type="number"
              inputMode="decimal"
              step="0.01"
              value={draft}
              onChange={(event) => onDraft(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={pending}
              className="min-w-[8rem] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-base text-white tabular-nums min-h-[44px]"
            />
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-blue-600 px-3 text-sm font-medium text-white min-h-[44px] disabled:opacity-60"
            >
              {pending ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={pending}
              className="rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-200 min-h-[44px]"
            >
              Cancel
            </button>
            {error ? (
              <p id={errorId} role="alert" className="basis-full text-sm text-red-400">{error}</p>
            ) : null}
          </form>
        ) : (
          <button
            type="button"
            onClick={onEdit}
            className="mt-1 self-start rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-100 min-h-[44px]"
          >
            Update
          </button>
        )
      ) : null}
    </li>
  );
}
