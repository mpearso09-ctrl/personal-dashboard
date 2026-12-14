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
import { formatCurrencyDecimal } from './utils.ts';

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
  updatedAt?: string | null;
};

/** One debt_snapshots row. Balance is the amount owed, stored positive or negative. */
export type FinanceDebtSnapshot = {
  debtId: string;
  asOf: string;
  balance: unknown;
  status?: string | null;
};

/** gain is green, loss is red, flat is the muted zero. */
export type FinanceChangeTone = 'gain' | 'loss' | 'flat';

export type FinanceChangeLabel = {
  text: string;
  tone: FinanceChangeTone;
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
  /**
   * CAD change since the previous close. Null when that account has no row dated before today.
   * Positive means the balance went up.
   */
  changeCad: number | null;
  asOfLabel: string | null;
  staleLabel: string | null;
};

export type FinanceDebtLine = {
  id: string;
  name: string;
  lender: string | null;
  balance: number;
  /**
   * Change in the amount owed, in CAD. Positive means more is owed.
   * Null when there is no snapshot dated before today.
   */
  changeCad: number | null;
  /** Calendar day of debts.as_of, e.g. Dec 8. Null when the debt has no as-of date. */
  asOfLabel: string | null;
  /** Set when as_of is more than two days before today. */
  staleLabel: string | null;
};

export type FinanceCardModel = {
  id: string;
  title: string;
  subtitle: string;
  countLabel: string;
  subtotalCad: number;
  /**
   * Sum of the row changes on this card. Account cards sum account changes.
   * Credit & loans sums the change in amount owed. Null when no row has a prior close.
   */
  changeCad: number | null;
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
  /**
   * Sum of per-account CAD changes in this view. Debts are not included.
   * Null when no account in the view has a prior close.
   */
  totalChangeCad: number | null;
  owingCad: number;
  staleCount: number;
  statusLine: string | null;
  sections: FinanceSectionModel[];
};

type LatestReading = {
  date: string;
  balance: number;
  createdAt: string | null;
  updatedAt: string | null;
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

function roundCents(amount: number): number {
  const rounded = Math.round(amount * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** Clock in Halifax, e.g. 9:02 AM. */
export function formatHalifaxClock(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Halifax',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const hour = get('hour');
  const minute = get('minute');
  const periodRaw = get('dayPeriod').replace(/\./g, '').toUpperCase();
  if (!hour || !minute || !periodRaw) return null;
  const period = periodRaw.startsWith('A') ? 'AM' : periodRaw.startsWith('P') ? 'PM' : periodRaw;
  return `${hour}:${minute} ${period}`;
}

/**
 * Time of the latest refresh. Today's row is the clock only ("9:02 AM").
 * An older balance keeps its date so the time is not read as this morning.
 */
export function formatBalanceAsOf(balanceDate: string, today: string, instant: string | null): string {
  const day = formatAsOfDay(balanceDate);
  const clock = instant ? formatHalifaxClock(instant) : null;
  if (clock && balanceDate === today) return clock;
  if (clock) return `${day}, ${clock}`;
  return day;
}

/** CAD change for an asset. Null when there is no previous close. USD is converted on each side at 1.37. */
export function accountChangeCad(
  currency: 'CAD' | 'USD',
  current: number,
  prior: number | null | undefined,
): number | null {
  if (prior == null) return null;
  const currentCad = currency === 'USD' ? usdInCad(current) : current;
  const priorCad = currency === 'USD' ? usdInCad(prior) : prior;
  return roundCents(currentCad - priorCad);
}

/**
 * Change in the amount owed. Debt rows are stored as a positive amount owed;
 * a negative balance is the same debt with the sign flipped. Comparing absolute
 * values keeps "less owed" negative either way.
 * Null when there is no previous close.
 */
export function debtOwedChangeCad(current: number, prior: number | null | undefined): number | null {
  if (prior == null) return null;
  return roundCents(Math.abs(current) - Math.abs(prior));
}

/** Signed CAD change. Debt passes debt=true so a lower amount owed is a gain. */
export function formatFinanceChange(amount: number, debt = false): FinanceChangeLabel {
  const rounded = roundCents(amount);
  if (rounded === 0) return { text: '$0', tone: 'flat' };
  const text = rounded > 0
    ? `+${formatCurrencyDecimal(rounded)}`
    : `\u2212${formatCurrencyDecimal(Math.abs(rounded))}`;
  const tone: FinanceChangeTone = debt
    ? (rounded < 0 ? 'gain' : 'loss')
    : (rounded > 0 ? 'gain' : 'loss');
  return { text, tone };
}

function sumChanges(values: Array<number | null>): number | null {
  let seen = false;
  let total = 0;
  for (const value of values) {
    if (value == null) continue;
    seen = true;
    total += value;
  }
  return seen ? roundCents(total) : null;
}

export function accountsNeedUpdateLabel(count: number): string {
  return count === 1 ? '1 account needs an update' : `${count} accounts need an update`;
}

/** Amber note beside a card subtotal when that card's debts include a stale balance. */
export function staleBalancesIncludedLabel(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? 'Includes 1 stale balance' : `Includes ${count} stale balances`;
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

function readingFrom(row: FinanceBalanceRow): LatestReading {
  return {
    date: row.date,
    balance: money(row.balance),
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

/**
 * Current reading is today's row when one exists, otherwise the newest row.
 * Prior is the newest row dated before today. The same row can be both when
 * nothing has been written today, and that comparison is a zero change.
 */
function balanceReadings(rows: FinanceBalanceRow[], today: string): {
  current: Map<string, LatestReading>;
  prior: Map<string, number>;
} {
  const latest = new Map<string, LatestReading>();
  const todayRow = new Map<string, LatestReading>();
  const prior = new Map<string, LatestReading>();
  for (const row of rows) {
    if (!row.accountId || !row.date) continue;
    const reading = readingFrom(row);
    const prevLatest = latest.get(row.accountId);
    if (!prevLatest || row.date >= prevLatest.date) latest.set(row.accountId, reading);
    if (row.date === today) {
      const prevToday = todayRow.get(row.accountId);
      if (!prevToday || row.date >= prevToday.date) todayRow.set(row.accountId, reading);
    }
    if (row.date < today) {
      const prevPrior = prior.get(row.accountId);
      if (!prevPrior || row.date >= prevPrior.date) prior.set(row.accountId, reading);
    }
  }
  const current = new Map(latest);
  for (const [id, reading] of todayRow) current.set(id, reading);
  const priorBalance = new Map<string, number>();
  for (const [id, reading] of prior) priorBalance.set(id, reading.balance);
  return { current, prior: priorBalance };
}

function priorDebtBalances(rows: FinanceDebtSnapshot[], today: string): Map<string, number> {
  const best = new Map<string, { asOf: string; balance: number }>();
  for (const row of rows) {
    if (!row.debtId || !row.asOf || row.asOf >= today) continue;
    if (!isActiveStatus(row.status)) continue;
    const prev = best.get(row.debtId);
    if (prev && row.asOf < prev.asOf) continue;
    best.set(row.debtId, { asOf: row.asOf, balance: money(row.balance) });
  }
  const prior = new Map<string, number>();
  for (const [id, row] of best) prior.set(id, row.balance);
  return prior;
}

function refreshedAt(reading: LatestReading): string | null {
  return reading.updatedAt ?? reading.createdAt;
}

function toLine(
  account: FinanceAccount,
  reading: LatestReading | undefined,
  prior: number | undefined,
  today: string,
): FinanceAccountLine {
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
      changeCad: null,
      asOfLabel: null,
      staleLabel: null,
    };
  }
  const cadAmount = currency === 'USD' ? usdInCad(reading.balance) : reading.balance;
  const stale = staleDayCount(reading.date, today) != null;
  const day = formatAsOfDay(reading.date);
  return {
    id: account.id,
    name: account.name,
    last4: account.last4,
    currency,
    manual,
    allowManualOverride,
    balance: reading.balance,
    cadAmount,
    changeCad: accountChangeCad(currency, reading.balance, prior),
    asOfLabel: formatBalanceAsOf(reading.date, today, refreshedAt(reading)),
    staleLabel: stale ? `Stale · last updated ${day}` : null,
  };
}

function debtAsOfDate(debt: StripDebt): string | null {
  const value = debt.as_of?.trim() ?? '';
  return value.length > 0 ? value : null;
}

function toDebt(debt: StripDebt, prior: number | undefined, today: string): FinanceDebtLine {
  const balance = money(debt.balance);
  const asOf = debtAsOfDate(debt);
  const stale = asOf != null && staleDayCount(asOf, today) != null;
  const day = asOf ? formatAsOfDay(asOf) : null;
  return {
    id: debt.id,
    name: debt.name,
    lender: debt.lender,
    balance,
    changeCad: debtOwedChangeCad(balance, prior),
    asOfLabel: asOf ? formatBalanceAsOf(asOf, today, null) : null,
    staleLabel: stale && day ? `Stale · last updated ${day}` : null,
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
  current: Map<string, LatestReading>,
  prior: Map<string, number>,
  today: string,
  debts: StripDebt[],
  debtPrior: Map<string, number>,
): FinanceCardModel | null {
  if (accounts.length === 0) return null;
  const lines = accounts.map((account) => toLine(account, current.get(account.id), prior.get(account.id), today));
  const debtLines = debts.map((debt) => toDebt(debt, debtPrior.get(debt.id), today)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    id: def.id,
    title: def.title,
    subtitle: def.subtitle,
    countLabel: countLabel(lines.length, 'account', 'accounts'),
    subtotalCad: sumAccounts(lines),
    changeCad: sumChanges(lines.map((line) => line.changeCad)),
    accounts: lines,
    debts: debtLines,
  };
}

/**
 * Accounts overview for one scope.
 * The big total is the latest account balances in CAD. Debts stay in owingCad.
 * USD uses the same 1.37 rate as the account strip.
 * Each change is against the newest account_balances row dated before today.
 */
export function buildFinanceOverview(input: {
  view: FinanceView;
  today: string;
  accounts: FinanceAccount[];
  balances: FinanceBalanceRow[];
  debts: StripDebt[];
  debtSnapshots?: FinanceDebtSnapshot[];
}): FinanceOverviewModel {
  const { current, prior } = balanceReadings(input.balances, input.today);
  const debtPrior = priorDebtBalances(input.debtSnapshots ?? [], input.today);
  const activeAccounts = input.accounts.filter((account) => isActiveStatus(account.status) && inView(account.entity, input.view));
  const activeDebts = input.debts.filter((debt) => isActiveStatus(debt.status) && inView(debt.entity, input.view));

  const lines = activeAccounts.map((account) => toLine(account, current.get(account.id), prior.get(account.id), input.today));
  const activeDebtLines = activeDebts.map((debt) => toDebt(debt, debtPrior.get(debt.id), input.today));
  const totalCad = sumAccounts(lines);
  const totalChangeCad = sumChanges(lines.map((line) => line.changeCad));
  const owingCad = sumDebts(activeDebtLines);
  const staleCount = lines.filter((line) => line.staleLabel != null).length
    + activeDebtLines.filter((line) => line.staleLabel != null).length;

  let latestFeedAt: string | null = null;
  let latestFeedMs = Number.NEGATIVE_INFINITY;
  for (const account of activeAccounts) {
    if (showsAsManualBalance(account)) continue;
    const at = current.get(account.id);
    const refreshed = at ? refreshedAt(at) : null;
    if (!refreshed) continue;
    const ms = Date.parse(refreshed);
    if (Number.isFinite(ms) && ms >= latestFeedMs) {
      latestFeedMs = ms;
      latestFeedAt = refreshed;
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
      .map((def) => accountCard(def, buckets.get(def.id) ?? [], current, prior, input.today, [], debtPrior))
      .filter((card): card is FinanceCardModel => card != null);
    if (cards.length > 0) sections.push({ label: null, cards });
  }
  if (input.view !== 'personal') {
    const cards = BUSINESS_CARDS
      .map((def) => accountCard(
        def,
        buckets.get(def.id) ?? [],
        current,
        prior,
        input.today,
        debtsByGroup.get(def.id as BalanceGroupId) ?? [],
        debtPrior,
      ))
      .filter((card): card is FinanceCardModel => card != null);
    if (cards.length > 0) sections.push({ label: input.view === 'both' ? 'BUSINESSES' : null, cards });
  }
  if (input.view !== 'business') {
    const personalDebts = (debtsByGroup.get('personal') ?? [])
      .map((debt) => toDebt(debt, debtPrior.get(debt.id), input.today))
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
          changeCad: sumChanges(personalDebts.map((debt) => debt.changeCad)),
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
    totalChangeCad,
    owingCad,
    staleCount,
    statusLine: financeStatusLine(latestFeedAt, staleCount),
    sections,
  };
}
