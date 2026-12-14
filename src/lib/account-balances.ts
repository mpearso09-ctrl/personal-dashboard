import { halifaxToday, isActiveStatus, money } from './budget.ts';

/** Canadian dollars per US dollar. The strip uses this fixed rate, not the live feed. */
export const USD_CAD_RATE = 1.37;

/** A balance dated more than this many Halifax days before today is stale. */
export const STALE_AFTER_DAYS = 2;

export const BALANCE_GROUPS = [
  { id: 'personal', label: 'Personal' },
  { id: 'frameworks', label: 'Frameworks' },
  { id: 'mmp', label: 'MMP' },
] as const;

export type BalanceGroupId = (typeof BALANCE_GROUPS)[number]['id'];

export type AccountBalanceRow = {
  accountId: string;
  date: string;
  balance: unknown;
};

export type StripAccount = {
  id: string;
  name: string;
  last4: string | null;
  entity: string | null;
  currency: string | null;
  status: string | null;
  sortOrder: number;
  balanceSource: string | null;
};

/** Same fields the Debt chapter reads. The printed figure is `balance` on the debt, not a snapshot. */
export type StripDebt = {
  id: string;
  name: string;
  lender: string | null;
  balance: unknown;
  entity: string | null;
  status: string | null;
  /** Calendar day on the debt. Optional so readers that do not select it still type-check. */
  as_of?: string | null;
};

export type LatestBalance = {
  accountId: string;
  date: string;
  balance: number;
};

export type AccountTileModel = {
  id: string;
  name: string;
  last4: string | null;
  currency: 'CAD' | 'USD';
  manual: boolean;
  balance: number | null;
  asOf: string | null;
  asOfLabel: string | null;
  cadAmount: number | null;
  staleDays: number | null;
};

export type DebtLineModel = {
  id: string;
  name: string;
  lender: string | null;
  balance: number;
};

export type BalanceGroupModel = {
  id: BalanceGroupId;
  label: string;
  accounts: AccountTileModel[];
  debts: DebtLineModel[];
  /** Sum of the latest account balances in CAD. Debts are not included. */
  subtotalCad: number;
  includesUsd: boolean;
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const BALANCE_PATTERN = /^-?(?:\d+\.?\d*|\.\d+)$/;
const MAX_BALANCE = 9_999_999_999.99;

export function balanceGroupId(entity: string | null | undefined): BalanceGroupId {
  if (entity === 'frameworks' || entity === 'mmp') return entity;
  return 'personal';
}

function calendarDayNumber(ymd: string): number | null {
  const match = DATE_PATTERN.exec(ymd);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.round(utc / 86_400_000);
}

/** Whole Halifax calendar days from the balance date to today. Negative when the balance is in the future. */
export function balanceAgeDays(balanceDate: string, todayYmd: string): number | null {
  const balanceDay = calendarDayNumber(balanceDate);
  const todayDay = calendarDayNumber(todayYmd);
  if (balanceDay == null || todayDay == null) return null;
  return todayDay - balanceDay;
}

/**
 * How many days stale this balance is.
 * Null when the date is missing, in the future, or not more than two days before today.
 */
export function staleDayCount(balanceDate: string, todayYmd: string): number | null {
  const age = balanceAgeDays(balanceDate, todayYmd);
  if (age == null || age <= STALE_AFTER_DAYS) return null;
  return age;
}

/** Same rule, with "today" taken from America/Halifax rather than the machine clock. */
export function staleDayCountAt(balanceDate: string, now: Date): number | null {
  return staleDayCount(balanceDate, halifaxToday(now));
}

export function staleLabel(days: number): string {
  return days === 1 ? 'stale · 1 day' : `stale · ${days} days`;
}

/** Short date for a stored calendar day, e.g. Dec 8. The day is not shifted by the machine timezone. */
export function formatAsOfLabel(ymd: string): string {
  const day = calendarDayNumber(ymd);
  if (day == null) return ymd;
  const match = DATE_PATTERN.exec(ymd);
  if (!match) return ymd;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}

export function formatNativeBalance(amount: number, currency: 'CAD' | 'USD'): string {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function usdInCad(amount: number): number {
  return Math.round(amount * USD_CAD_RATE * 100) / 100;
}

/**
 * Newest row per account. A later row with the same date replaces an earlier one.
 * Rows are not required to be sorted.
 */
export function latestBalanceByAccount(rows: AccountBalanceRow[]): Map<string, LatestBalance> {
  const best = new Map<string, LatestBalance>();
  for (const row of rows) {
    if (!row.accountId || !row.date) continue;
    const prev = best.get(row.accountId);
    if (prev && row.date < prev.date) continue;
    best.set(row.accountId, {
      accountId: row.accountId,
      date: row.date,
      balance: money(row.balance),
    });
  }
  return best;
}

export function parseBalanceInput(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  const text = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : typeof raw === 'string' ? raw : '';
  const cleaned = text.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return { ok: false, error: 'Enter a balance.' };
  if (!BALANCE_PATTERN.test(cleaned)) return { ok: false, error: 'Enter a number.' };
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { ok: false, error: 'Enter a number.' };
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded) > MAX_BALANCE) return { ok: false, error: 'That amount is too large.' };
  return { ok: true, value: rounded === 0 ? 0 : rounded };
}

function currencyOf(value: string | null | undefined): 'CAD' | 'USD' {
  return value?.trim().toUpperCase() === 'USD' ? 'USD' : 'CAD';
}

/**
 * Active accounts and debts for the strip.
 * Debt amounts match the Debt chapter cards: the balance stored on the debt, for every active debt.
 * The chapter's entity picker is not applied here.
 */
export function buildBalanceGroups(input: {
  accounts: StripAccount[];
  balances: AccountBalanceRow[];
  debts: StripDebt[];
  today: string;
}): BalanceGroupModel[] {
  const latest = latestBalanceByAccount(input.balances);
  const accounts = new Map<BalanceGroupId, StripAccount[]>();
  const debts = new Map<BalanceGroupId, StripDebt[]>();
  for (const group of BALANCE_GROUPS) {
    accounts.set(group.id, []);
    debts.set(group.id, []);
  }

  for (const account of input.accounts) {
    if (!isActiveStatus(account.status)) continue;
    accounts.get(balanceGroupId(account.entity))?.push(account);
  }
  for (const debt of input.debts) {
    if (!isActiveStatus(debt.status)) continue;
    debts.get(balanceGroupId(debt.entity))?.push(debt);
  }

  const groups: BalanceGroupModel[] = [];
  for (const group of BALANCE_GROUPS) {
    const groupAccounts = accounts.get(group.id) ?? [];
    const groupDebts = debts.get(group.id) ?? [];
    if (groupAccounts.length === 0 && groupDebts.length === 0) continue;

    groupAccounts.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    groupDebts.sort((a, b) => a.name.localeCompare(b.name));

    let subtotalCad = 0;
    let includesUsd = false;
    const tiles: AccountTileModel[] = groupAccounts.map((account) => {
      const currency = currencyOf(account.currency);
      const reading = latest.get(account.id);
      if (!reading) {
        return {
          id: account.id,
          name: account.name,
          last4: account.last4,
          currency,
          manual: account.balanceSource === 'manual',
          balance: null,
          asOf: null,
          asOfLabel: null,
          cadAmount: null,
          staleDays: null,
        };
      }
      const cadAmount = currency === 'USD' ? usdInCad(reading.balance) : reading.balance;
      subtotalCad += cadAmount;
      if (currency === 'USD') includesUsd = true;
      return {
        id: account.id,
        name: account.name,
        last4: account.last4,
        currency,
        manual: account.balanceSource === 'manual',
        balance: reading.balance,
        asOf: reading.date,
        asOfLabel: formatAsOfLabel(reading.date),
        cadAmount: currency === 'USD' ? cadAmount : null,
        staleDays: staleDayCount(reading.date, input.today),
      };
    });

    groups.push({
      id: group.id,
      label: group.label,
      accounts: tiles,
      debts: groupDebts.map((debt) => ({
        id: debt.id,
        name: debt.name,
        lender: debt.lender,
        balance: money(debt.balance),
      })),
      subtotalCad,
      includesUsd,
    });
  }
  return groups;
}
