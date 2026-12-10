import {
  balanceGroupId,
  staleDayCount,
  usdInCad,
  type AccountBalanceRow,
  type BalanceGroupId,
  type StripAccount,
  type StripDebt,
} from './account-balances.ts';
import { isActiveStatus, money, type EntityFilter } from './budget.ts';

export const FINANCE_VIEWS = [
  { id: 'personal', label: 'Personal' },
  { id: 'business', label: 'Business' },
  { id: 'both', label: 'Both' },
] as const;

export type FinanceView = (typeof FINANCE_VIEWS)[number]['id'];

export const FINANCE_TOTAL_LABEL: Record<FinanceView, string> = {
  personal: 'Total in your accounts',
  business: 'Total in business accounts',
  both: 'Total, personal and business',
};

const PERSONAL_CARDS = [
  { id: 'chequing', title: 'Chequing', subtitle: 'Everyday spending' },
  { id: 'savings', title: 'Savings', subtitle: 'Savings and allowances' },
  { id: 'investments', title: 'Investments', subtitle: 'iTRADE, TFSA, and Kraken' },
] as const;

const BUSINESS_CARDS = [
  { id: 'frameworks', title: 'Frameworks', subtitle: 'Frameworks accounts' },
  { id: 'mmp', title: 'MMP', subtitle: 'MMP accounts' },
] as const;

const MONTH_START = /^(\d{4})-(\d{2})-01$/;

export type FinanceAccount = StripAccount & {
  accountType: string | null;
};

export type FinanceBalanceRow = AccountBalanceRow & {
  createdAt?: string | null;
};

export type FinanceAccountLine = {
  id: string;
  name: string;
  last4: string | null;
  currency: 'CAD' | 'USD';
  /** Hand-entered account. Kraken is a feed, so this stays false for it. */
  manual: boolean;
  /** Update button. Manual accounts, plus Kraken as an optional override. */
  allowManualOverride: boolean;
  balance: number | null;
  /** CAD amount counted in the total. Null when the account has no balance yet. */
  cadAmount: number | null;
  asOfLabel: string | null;
  staleLabel: string | null;
};

export type FinanceDebtLine = {
  id: string;
  name: string;
  lender: string | null;
  balance: number;
};

export type FinanceCardModel = {
  id: string;
  title: string;
  subtitle: string;
  countLabel: string;
  subtotalCad: number;
  accounts: FinanceAccountLine[];
  debts: FinanceDebtLine[];
};

export type FinanceSectionModel = {
  label: 'BUSINESSES' | 'OWING' | null;
  cards: FinanceCardModel[];
};

export type FinanceOverviewModel = {
  view: FinanceView;
  totalLabel: string;
  totalCad: number;
  owingCad: number;
  staleCount: number;
  statusLine: string | null;
  sections: FinanceSectionModel[];
};

type LatestReading = {
  date: string;
  balance: number;
  createdAt: string | null;
};

export function parseFinanceView(value: string | null | undefined): FinanceView {
  if (value === 'business' || value === 'both' || value === 'personal') return value;
  return 'personal';
}

/** Where /budget sends people. The query string is kept, including month and entity. */
export function budgetPageRedirect(search: string): string {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  const qs = params.toString();
  return qs ? `/finance/budget?${qs}` : '/finance/budget';
}

export function parseBudgetMonth(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = MONTH_START.exec(value);
  if (!match) return fallback;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return fallback;
  return `${match[1]}-${match[2]}-01`;
}

export function parseBudgetEntity(value: string | null | undefined): EntityFilter {
  if (value === 'personal' || value === 'frameworks' || value === 'mmp' || value === 'all') return value;
  return 'personal';
}

/** Date and time in Halifax, e.g. Dec 9, 11:00 a.m. */
export function formatHalifaxDateTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Halifax',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const minute = get('minute');
  const periodRaw = get('dayPeriod').toLowerCase();
  if (!month || !day || !hour || !minute || !periodRaw) return null;
  const period = periodRaw.startsWith('a') ? 'a.m.' : periodRaw.startsWith('p') ? 'p.m.' : periodRaw;
  return `${month} ${day}, ${hour}:${minute} ${period}`;
}

function formatAsOfDay(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return ymd;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return ymd;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(utc);
}

export function accountsNeedUpdateLabel(count: number): string {
  return count === 1 ? '1 account needs an update' : `${count} accounts need an update`;
}

export function financeStatusLine(latestFeedAt: string | null, staleCount: number): string | null {
  if (staleCount <= 0) return null;
  const need = accountsNeedUpdateLabel(staleCount);
  if (!latestFeedAt) return need;
  const when = formatHalifaxDateTime(latestFeedAt);
  if (!when) return need;
  return `Updated ${when} · ${need}`;
}

function currencyOf(value: string | null | undefined): 'CAD' | 'USD' {
  return value?.trim().toUpperCase() === 'USD' ? 'USD' : 'CAD';
}

/** Kraken's daily sync writes account_balances with source feed. The name is the stable flag. */
export function isKrakenAccount(name: string | null | undefined): boolean {
  return (name ?? '').toLowerCase().includes('kraken');
}

/** The "you enter this" label, and exclusion from the automatic-update clock. */
export function showsAsManualBalance(account: { name?: string | null; balanceSource: string | null }): boolean {
  if (isKrakenAccount(account.name)) return false;
  return account.balanceSource === 'manual';
}

/**
 * Who gets the Update button. This is not "balance_source === manual":
 * Kraken stays overridable after it is classified as a feed.
 */
export function allowsManualBalanceOverride(account: { name?: string | null; balanceSource: string | null }): boolean {
  return account.balanceSource === 'manual' || isKrakenAccount(account.name);
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function personalBucket(accountType: string | null | undefined): 'chequing' | 'savings' | 'investments' {
  const type = accountType?.trim().toLowerCase();
  if (type === 'savings' || type === 'allowance') return 'savings';
  if (type === 'investments') return 'investments';
  return 'chequing';
}

function inView(entity: string | null | undefined, view: FinanceView): boolean {
  const group = balanceGroupId(entity);
  if (view === 'personal') return group === 'personal';
  if (view === 'business') return group === 'frameworks' || group === 'mmp';
  return true;
}

function latestByAccount(rows: FinanceBalanceRow[]): Map<string, LatestReading> {
  const best = new Map<string, LatestReading>();
  for (const row of rows) {
    if (!row.accountId || !row.date) continue;
    const prev = best.get(row.accountId);
    if (prev && row.date < prev.date) continue;
    best.set(row.accountId, {
      date: row.date,
      balance: money(row.balance),
      createdAt: row.createdAt ?? null,
    });
  }
  return best;
}

function toLine(account: FinanceAccount, reading: LatestReading | undefined, today: string): FinanceAccountLine {
  const currency = currencyOf(account.currency);
  const manual = showsAsManualBalance(account);
  const allowManualOverride = allowsManualBalanceOverride(account);
  if (!reading) {
    return {
      id: account.id,
      name: account.name,
      last4: account.last4,
      currency,
      manual,
      allowManualOverride,
      balance: null,
      cadAmount: null,
      asOfLabel: null,
      staleLabel: null,
    };
  }
  const cadAmount = currency === 'USD' ? usdInCad(reading.balance) : reading.balance;
  const stale = staleDayCount(reading.date, today) != null;
  const day = formatAsOfDay(reading.date);
  const stamped = reading.createdAt ? formatHalifaxDateTime(reading.createdAt) : null;
  const sameDay = stamped != null && stamped.split(',')[0] === day;
  return {
    id: account.id,
    name: account.name,
    last4: account.last4,
    currency,
    manual,
    allowManualOverride,
    balance: reading.balance,
    cadAmount,
    asOfLabel: sameDay && stamped ? stamped : day,
    staleLabel: stale ? `Stale · last updated ${day}` : null,
  };
}

function toDebt(debt: StripDebt): FinanceDebtLine {
  return {
    id: debt.id,
    name: debt.name,
    lender: debt.lender,
    balance: money(debt.balance),
  };
}

function sumAccounts(lines: FinanceAccountLine[]): number {
  return lines.reduce((sum, line) => sum + (line.cadAmount ?? 0), 0);
}

function sumDebts(lines: FinanceDebtLine[]): number {
  return lines.reduce((sum, line) => sum + line.balance, 0);
}

function byAccount(a: FinanceAccount, b: FinanceAccount): number {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

function accountCard(
  def: { id: string; title: string; subtitle: string },
  accounts: FinanceAccount[],
  latest: Map<string, LatestReading>,
  today: string,
  debts: StripDebt[],
): FinanceCardModel | null {
  if (accounts.length === 0) return null;
  const lines = accounts.map((account) => toLine(account, latest.get(account.id), today));
  const debtLines = debts.map(toDebt).sort((a, b) => a.name.localeCompare(b.name));
  return {
    id: def.id,
    title: def.title,
    subtitle: def.subtitle,
    countLabel: countLabel(lines.length, 'account', 'accounts'),
    subtotalCad: sumAccounts(lines),
    accounts: lines,
    debts: debtLines,
  };
}

/**
 * Accounts overview for one scope.
 * The big total is the latest account balances in CAD. Debts stay in owingCad.
 * USD uses the same 1.37 rate as the account strip.
 */
export function buildFinanceOverview(input: {
  view: FinanceView;
  today: string;
  accounts: FinanceAccount[];
  balances: FinanceBalanceRow[];
  debts: StripDebt[];
}): FinanceOverviewModel {
  const latest = latestByAccount(input.balances);
  const activeAccounts = input.accounts.filter((account) => isActiveStatus(account.status) && inView(account.entity, input.view));
  const activeDebts = input.debts.filter((debt) => isActiveStatus(debt.status) && inView(debt.entity, input.view));

  const lines = activeAccounts.map((account) => toLine(account, latest.get(account.id), input.today));
  const totalCad = sumAccounts(lines);
  const owingCad = sumDebts(activeDebts.map(toDebt));
  const staleCount = lines.filter((line) => line.staleLabel != null).length;

  let latestFeedAt: string | null = null;
  let latestFeedMs = Number.NEGATIVE_INFINITY;
  for (const account of activeAccounts) {
    if (showsAsManualBalance(account)) continue;
    const createdAt = latest.get(account.id)?.createdAt;
    if (!createdAt) continue;
    const ms = Date.parse(createdAt);
    if (Number.isFinite(ms) && ms >= latestFeedMs) {
      latestFeedMs = ms;
      latestFeedAt = createdAt;
    }
  }

  const buckets = new Map<string, FinanceAccount[]>();
  const debtsByGroup = new Map<BalanceGroupId, StripDebt[]>();
  for (const account of activeAccounts) {
    const group = balanceGroupId(account.entity);
    const key = group === 'personal' ? personalBucket(account.accountType) : group;
    const list = buckets.get(key) ?? [];
    list.push(account);
    buckets.set(key, list);
  }
  for (const debt of input.debts) {
    if (!isActiveStatus(debt.status)) continue;
    const group = balanceGroupId(debt.entity);
    const list = debtsByGroup.get(group) ?? [];
    list.push(debt);
    debtsByGroup.set(group, list);
  }
  for (const list of buckets.values()) list.sort(byAccount);

  const sections: FinanceSectionModel[] = [];
  if (input.view !== 'business') {
    const cards = PERSONAL_CARDS
      .map((def) => accountCard(def, buckets.get(def.id) ?? [], latest, input.today, []))
      .filter((card): card is FinanceCardModel => card != null);
    if (cards.length > 0) sections.push({ label: null, cards });
  }
  if (input.view !== 'personal') {
    const cards = BUSINESS_CARDS
      .map((def) => accountCard(
        def,
        buckets.get(def.id) ?? [],
        latest,
        input.today,
        debtsByGroup.get(def.id as BalanceGroupId) ?? [],
      ))
      .filter((card): card is FinanceCardModel => card != null);
    if (cards.length > 0) sections.push({ label: input.view === 'both' ? 'BUSINESSES' : null, cards });
  }
  if (input.view !== 'business') {
    const personalDebts = (debtsByGroup.get('personal') ?? [])
      .map(toDebt)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (personalDebts.length > 0) {
      sections.push({
        label: 'OWING',
        cards: [{
          id: 'credit',
          title: 'Credit & loans',
          subtitle: 'Kept out of the total',
          countLabel: countLabel(personalDebts.length, 'debt', 'debts'),
          subtotalCad: sumDebts(personalDebts),
          accounts: [],
          debts: personalDebts,
        }],
      });
    }
  }

  return {
    view: input.view,
    totalLabel: FINANCE_TOTAL_LABEL[input.view],
    totalCad,
    owingCad,
    staleCount,
    statusLine: financeStatusLine(latestFeedAt, staleCount),
    sections,
  };
}
