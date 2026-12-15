'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useHousehold } from '@/components/household-provider';
import { updateManualBalance } from '@/app/(app)/budget/update-balance';
import {
  USD_CAD_RATE,
  formatNativeBalance,
  parseBalanceInput,
  type StripDebt,
} from '@/lib/account-balances';
import {
  FINANCE_VIEWS,
  buildFinanceOverview,
  formatFinanceChange,
  parseFinanceView,
  staleBalancesIncludedLabel,
  type FinanceAccount,
  type FinanceAccountLine,
  type FinanceBalanceRow,
  type FinanceCardModel,
  type FinanceDebtLine,
  type FinanceDebtSnapshot,
  type FinanceView,
} from '@/lib/finance-accounts';
import { halifaxToday } from '@/lib/budget';
import { createClient } from '@/lib/supabase-browser';
import { useRefreshOnReturn } from '@/lib/use-refresh-on-return';
import { cn, formatCurrencyDecimal } from '@/lib/utils';

type AccountQueryRow = {
  id: string;
  name: string;
  last4: string | null;
  entity: string | null;
  currency: string | null;
  status: string | null;
  sort_order: number | null;
  balance_source: string | null;
  account_type: string | null;
};

type DebtQueryRow = {
  id: string;
  name: string;
  lender: string | null;
  balance: unknown;
  entity: string | null;
  status: string | null;
  as_of: string | null;
};

type BalanceQueryRow = {
  account_id: string;
  date: string;
  balance: unknown;
  created_at: string | null;
  updated_at?: string | null;
};

type DebtSnapshotQueryRow = {
  debt_id: string;
  as_of: string;
  balance: unknown;
  status: string | null;
};

function owingAmount(amount: number): string {
  return `−${formatCurrencyDecimal(Math.abs(amount))}`;
}

export function AccountsScreen() {
  const { user, loading: authLoading } = useAuth();
  const { householdId, canEditFinances, loading: householdLoading } = useHousehold();
  const canUpdate = !householdLoading && canEditFinances;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = parseFinanceView(searchParams.get('view'));
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [debts, setDebts] = useState<StripDebt[]>([]);
  const [balances, setBalances] = useState<FinanceBalanceRow[]>([]);
  const [debtSnapshots, setDebtSnapshots] = useState<FinanceDebtSnapshot[]>([]);
  // Halifax day these rows were loaded for. It updates with them, so the daily change stays on that day during a quiet refresh.
  const [today, setToday] = useState(() => halifaxToday());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [seenView, setSeenView] = useState(view);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const requestId = useRef(0);

  if (seenView !== view) {
    setSeenView(view);
    setOpenId(null);
    setEditingId(null);
    setDraft('');
    setFieldError(null);
  }

  const load = useCallback(async (generation: number, quiet = false) => {
    if (!householdId) {
      if (!householdLoading) setLoading(false);
      return;
    }
    const current = () => requestId.current === generation;
    if (!quiet) setLoading(true);
    if (!quiet) setError(null);
    const supabase = createClient();
    const [accountRes, debtRes] = await Promise.all([
      supabase
        .from('accounts')
        .select('id, name, last4, entity, currency, status, sort_order, balance_source, account_type')
        .eq('household_id', householdId)
        .order('sort_order'),
      supabase
        .from('debts')
        .select('id, name, lender, balance, entity, status, as_of')
        .eq('household_id', householdId)
        .order('name'),
    ]);
    if (!current()) return;
    if (accountRes.error || debtRes.error) {
      if (!quiet) setError('Account balances are not available yet.');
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
      accountType: row.account_type,
    }));
    const nextDebts = ((debtRes.data ?? []) as DebtQueryRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      lender: row.lender,
      balance: row.balance,
      entity: row.entity,
      status: row.status,
      as_of: row.as_of,
    }));

    const balanceDay = halifaxToday();
    let nextBalances: FinanceBalanceRow[] = [];
    if (nextAccounts.length > 0) {
      const loadBalancePage = async (accountId: string, withUpdated: boolean) => {
        if (withUpdated) {
          const { data, error } = await supabase
            .from('account_balances')
            .select('account_id, date, balance, created_at, updated_at')
            .eq('household_id', householdId)
            .eq('account_id', accountId)
            .lte('date', balanceDay)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(2);
          return { data: (data ?? null) as BalanceQueryRow[] | null, error };
        }
        const { data, error } = await supabase
          .from('account_balances')
          .select('account_id, date, balance, created_at')
          .eq('household_id', householdId)
          .eq('account_id', accountId)
          .lte('date', balanceDay)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(2);
        return {
          data: ((data ?? null) as Array<Omit<BalanceQueryRow, 'updated_at'>> | null)?.map((row) => ({
            ...row,
            updated_at: null,
          })) ?? null,
          error,
        };
      };
      let pages = await Promise.all(nextAccounts.map((account) => loadBalancePage(account.id, true)));
      if (!current()) return;
      const missingUpdatedAt = pages.some((page) => page.error && /updated_at/i.test(page.error.message));
      if (missingUpdatedAt) {
        pages = await Promise.all(nextAccounts.map((account) => loadBalancePage(account.id, false)));
        if (!current()) return;
      }
      if (pages.some((page) => page.error)) {
        if (!quiet) setError('Account balances are not available yet.');
        setLoading(false);
        return;
      }
      nextBalances = pages.flatMap((page) =>
        (page.data ?? []).map((row) => ({
          accountId: row.account_id,
          date: row.date,
          balance: row.balance,
          createdAt: row.created_at,
          updatedAt: row.updated_at ?? null,
        })),
      );
    }

    let nextSnapshots: FinanceDebtSnapshot[] = [];
    if (nextDebts.length > 0) {
      const snapPages = await Promise.all(nextDebts.map(async (debt) => {
        const { data, error: snapError } = await supabase
          .from('debt_snapshots')
          .select('debt_id, as_of, balance, status')
          .eq('household_id', householdId)
          .eq('debt_id', debt.id)
          .lte('as_of', balanceDay)
          .order('as_of', { ascending: false })
          .limit(2);
        return { data, error: snapError };
      }));
      if (!current()) return;
      if (!snapPages.some((page) => page.error)) {
        nextSnapshots = snapPages.flatMap((page) =>
          ((page.data ?? []) as DebtSnapshotQueryRow[]).map((row) => ({
            debtId: row.debt_id,
            asOf: row.as_of,
            balance: row.balance,
            status: row.status,
          })),
        );
      }
    }

    if (!current()) return;
    setToday(balanceDay);
    setError(null);
    setAccounts(nextAccounts);
    setDebts(nextDebts);
    setBalances(nextBalances);
    setDebtSnapshots(nextSnapshots);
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

  const refreshQuietly = useCallback(() => {
    const generation = ++requestId.current;
    void load(generation, true);
  }, [load]);
  useRefreshOnReturn(refreshQuietly);

  const overview = useMemo(
    () => buildFinanceOverview({ view, today, accounts, balances, debts, debtSnapshots }),
    [view, today, accounts, balances, debts, debtSnapshots],
  );

  function selectView(next: FinanceView) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'personal') params.delete('view');
    else params.set('view', next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function toggleCard(id: string) {
    setEditingId(null);
    setFieldError(null);
    setOpenId((current) => (current === id ? null : id));
  }

  function openEditor(line: FinanceAccountLine) {
    setEditingId(line.id);
    setDraft(line.balance == null ? '' : String(line.balance));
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
    const savedAt = new Date().toISOString();
    setBalances((rows) => [
      ...rows.filter((row) => row.accountId !== accountId || row.date !== result.date),
      { accountId, date: result.date, balance: result.balance, createdAt: savedAt, updatedAt: savedAt },
    ]);
    setEditingId(null);
    setDraft('');
  }

  if (authLoading || (user && !householdId)) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return <div className="text-center text-zinc-400 py-20">Please sign in to view your accounts.</div>;
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-6">
      <div role="group" aria-label="Whose accounts" className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
        {FINANCE_VIEWS.map((option) => {
          const selected = view === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => selectView(option.id)}
              className={cn(
                'rounded-lg px-2 text-sm font-medium min-h-[44px] transition-colors',
                selected ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
        </div>
      ) : error ? (
        <p className="text-center text-sm text-zinc-400">{error}</p>
      ) : (
        <>
          <div className="space-y-2 text-center" aria-live="polite">
            <h1 className="text-sm font-medium text-zinc-400">{overview.totalLabel}</h1>
            <p className="text-[clamp(2.5rem,12vw,3.5rem)] font-semibold leading-none tracking-tight text-white tabular-nums">
              {formatCurrencyDecimal(overview.totalCad)}
            </p>
            <ChangeFigure amount={overview.totalChangeCad} prominent />
            <p className="text-sm text-zinc-400 tabular-nums">
              {`Owing on credit & loans: ${owingAmount(overview.owingCad)}`}
            </p>
            {overview.statusLine ? (
              <p className="text-xs text-zinc-500">{overview.statusLine}</p>
            ) : null}
          </div>

          {overview.sections.length === 0 ? (
            <p className="text-center text-sm text-zinc-400">No accounts in this view.</p>
          ) : (
            <div className="space-y-6">
              {overview.sections.map((section) => (
                <section key={section.label ?? 'accounts'} className="space-y-2" aria-label={section.label ?? 'Accounts'}>
                  {section.label ? (
                    <h2 className="px-1 text-[11px] font-semibold tracking-[0.16em] text-zinc-500">{section.label}</h2>
                  ) : null}
                  <div className="space-y-2">
                    {section.cards.map((card) => (
                      <AccountCard
                        key={card.id}
                        card={card}
                        open={openId === card.id}
                        canUpdate={canUpdate}
                        editingId={editingId}
                        draft={draft}
                        fieldError={fieldError}
                        pendingId={pendingId}
                        onToggle={() => toggleCard(card.id)}
                        onEdit={openEditor}
                        onDraft={setDraft}
                        onCancel={() => {
                          setEditingId(null);
                          setFieldError(null);
                        }}
                        onSave={(accountId) => void saveBalance(accountId)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <p className="text-center text-sm text-zinc-500">
        Net worth is on the <Link href="/finance/budget" className="text-blue-400 underline">Budget tab</Link>.
      </p>
    </div>
  );
}

function AccountCard({
  card,
  open,
  canUpdate,
  editingId,
  draft,
  fieldError,
  pendingId,
  onToggle,
  onEdit,
  onDraft,
  onCancel,
  onSave,
}: {
  card: FinanceCardModel;
  open: boolean;
  canUpdate: boolean;
  editingId: string | null;
  draft: string;
  fieldError: string | null;
  pendingId: string | null;
  onToggle: () => void;
  onEdit: (line: FinanceAccountLine) => void;
  onDraft: (value: string) => void;
  onCancel: () => void;
  onSave: (accountId: string) => void;
}) {
  const panelId = `finance-card-${card.id}`;
  const amount = card.id === 'credit' ? owingAmount(card.subtotalCad) : formatCurrencyDecimal(card.subtotalCad);
  const staleDebtNote = staleBalancesIncludedLabel(card.debts.filter((debt) => debt.staleLabel != null).length);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left min-h-[44px]"
      >
        <span className="min-w-0">
          <span className="block text-base font-semibold text-white">{card.title}</span>
          <span className="block text-sm text-zinc-400">{card.subtitle}</span>
          <span className="block text-xs text-zinc-500">{card.countLabel}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-right">
            <span className="block text-base font-semibold text-white tabular-nums">{amount}</span>
            <ChangeFigure amount={card.changeCad} debt={card.id === 'credit'} />
            {staleDebtNote ? (
              <span className="block text-xs font-medium text-amber-300">{staleDebtNote}</span>
            ) : null}
          </span>
          <ChevronDown aria-hidden="true" className={cn('h-5 w-5 text-zinc-400 transition-transform', open && 'rotate-180')} />
        </span>
      </button>
      {open ? (
        <div id={panelId} className="border-t border-zinc-800">
          {card.accounts.length > 0 ? (
            <ul>
              {card.accounts.map((line) => (
                <li key={line.id} className="border-b border-zinc-800 px-4 py-3 last:border-b-0">
                  <AccountRow line={line} />
                  {line.allowManualOverride && canUpdate ? (
                    <ManualBalanceEditor
                      line={line}
                      editing={editingId === line.id}
                      draft={editingId === line.id ? draft : ''}
                      error={editingId === line.id ? fieldError : null}
                      pending={pendingId === line.id}
                      onEdit={() => onEdit(line)}
                      onDraft={onDraft}
                      onCancel={onCancel}
                      onSave={() => onSave(line.id)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {card.debts.length > 0 ? (
            <div className={card.accounts.length > 0 ? 'border-t border-zinc-800' : undefined}>
              {card.id !== 'credit' ? (
                <p className="px-4 pt-3 text-[11px] font-semibold tracking-[0.16em] text-zinc-500">CREDIT & LOANS</p>
              ) : null}
              <ul>
                {card.debts.map((debt) => (
                  <DebtRow key={debt.id} debt={debt} />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function AccountRow({ line }: { line: FinanceAccountLine }) {
  const title = line.last4 ? `${line.name} ··${line.last4}` : line.name;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-base font-medium text-white">{title}</p>
        {line.asOfLabel ? (
          <p className="text-sm text-zinc-400">as of {line.asOfLabel}</p>
        ) : (
          <p className="text-sm text-zinc-500">No balance yet</p>
        )}
        {line.staleLabel ? (
          <p className="text-sm font-medium text-amber-300">{line.staleLabel}</p>
        ) : null}
        {line.manual ? <p className="text-sm text-zinc-400">you enter this</p> : null}
      </div>
      {line.balance != null && line.cadAmount != null ? (
        <div className="shrink-0 text-right">
          <p className="text-base font-semibold text-white tabular-nums">{formatCurrencyDecimal(line.cadAmount)}</p>
          <ChangeFigure amount={line.changeCad} />
          {line.currency === 'USD' ? (
            <p className="text-xs text-zinc-500 tabular-nums">{formatNativeBalance(line.balance, 'USD')} at {USD_CAD_RATE}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function DebtRow({ debt }: { debt: FinanceDebtLine }) {
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="text-base font-medium text-white">
          {debt.name}
          {debt.lender ? <span className="text-zinc-400"> · {debt.lender}</span> : null}
        </p>
        {debt.asOfLabel ? (
          <p className="text-sm text-zinc-400">as of {debt.asOfLabel}</p>
        ) : null}
        {debt.staleLabel ? (
          <p className="text-sm font-medium text-amber-300">{debt.staleLabel}</p>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-base font-semibold text-white tabular-nums">{owingAmount(debt.balance)}</p>
        <ChangeFigure amount={debt.changeCad} debt />
      </div>
    </li>
  );
}

function ChangeFigure({ amount, debt = false, prominent = false }: { amount: number | null; debt?: boolean; prominent?: boolean }) {
  if (amount == null) return null;
  const change = formatFinanceChange(amount, debt);
  return (
    <span
      className={cn(
        'block font-medium tabular-nums',
        prominent ? 'text-sm' : 'text-xs',
        change.tone === 'gain' && 'text-emerald-400',
        change.tone === 'loss' && 'text-red-400',
        change.tone === 'flat' && 'text-zinc-500',
      )}
    >
      {change.text}
    </span>
  );
}

function ManualBalanceEditor({
  line,
  editing,
  draft,
  error,
  pending,
  onEdit,
  onDraft,
  onCancel,
  onSave,
}: {
  line: FinanceAccountLine;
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
  const errorId = `balance-error-${line.id}`;

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={onEdit}
        className="mt-2 rounded-lg bg-zinc-800 px-3 text-sm font-medium text-zinc-100 min-h-[44px]"
      >
        Update
      </button>
    );
  }

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <label className="sr-only" htmlFor={`balance-${line.id}`}>New balance for {line.name}</label>
      <input
        ref={inputRef}
        id={`balance-${line.id}`}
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
  );
}
