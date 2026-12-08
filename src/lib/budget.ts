import { formatYmd, shiftDate, toNumber } from './utils.ts';

export const BUDGET_TIME_ZONE = 'America/Halifax';

/** First day the Accountant is expected to fill the new budget tables. */
export const AUTOMATIC_BUDGET_START = '2027-01-01';

export const WAITING_FOR_ACCOUNTANT = "Waiting for the Accountant's first import";

export type BudgetEntity = 'personal' | 'frameworks' | 'mmp';
export type EntityFilter = 'all' | BudgetEntity;

export const ENTITY_FILTERS: { id: EntityFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'Personal' },
  { id: 'frameworks', label: 'Frameworks' },
  { id: 'mmp', label: 'MMP' },
];

const SPEND_KINDS = new Set(['spending', 'bill', 'subscription', 'debt']);

export function isActiveStatus(status: string | null | undefined): boolean {
  return status == null || status === 'active';
}

export function matchesEntity(entity: string | null | undefined, filter: EntityFilter): boolean {
  if (filter === 'all') return true;
  return (entity || 'personal') === filter;
}

export function isSpendKind(kind: string | null | undefined): boolean {
  return SPEND_KINDS.has(kind || 'spending');
}

export function halifaxToday(now = new Date()): string {
  return formatYmd(now, BUDGET_TIME_ZONE);
}

export function halifaxMonthStart(now = new Date()): string {
  return `${halifaxToday(now).slice(0, 7)}-01`;
}

export function shiftMonth(monthStart: string, delta: number): string {
  const [year, month] = monthStart.split('-').map(Number);
  const utc = new Date(Date.UTC(year, (month || 1) - 1 + delta, 1));
  return utc.toISOString().slice(0, 10);
}

export function daysInMonth(monthStart: string): number {
  const [year, month] = monthStart.split('-').map(Number);
  return new Date(Date.UTC(year, month || 1, 0)).getUTCDate();
}

export function monthEnd(monthStart: string): string {
  return `${monthStart.slice(0, 7)}-${String(daysInMonth(monthStart)).padStart(2, '0')}`;
}

export function formatMonthTitle(monthStart: string): string {
  const [year, month] = monthStart.split('-').map(Number);
  const utc = new Date(Date.UTC(year, (month || 1) - 1, 1));
  return new Intl.DateTimeFormat('en-CA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utc);
}

/** Day used for pace. Current month uses today's date. A past month uses the whole month. A future month uses 0. */
export function paceDay(monthStart: string, todayYmd: string): number {
  if (todayYmd.slice(0, 7) === monthStart.slice(0, 7)) return Number(todayYmd.slice(8, 10));
  if (todayYmd < monthStart) return 0;
  return daysInMonth(monthStart);
}

export function isCurrentMonth(monthStart: string, todayYmd: string): boolean {
  return monthStart.slice(0, 7) === todayYmd.slice(0, 7);
}

/** Expected spend by this point in the month: budget × day ÷ days in the month. */
export function expectedPace(budget: number, monthStart: string, todayYmd: string): number {
  const days = daysInMonth(monthStart);
  if (days <= 0) return 0;
  return (budget * paceDay(monthStart, todayYmd)) / days;
}

export function money(value: unknown): number {
  return toNumber(value) ?? 0;
}

/**
 * Number of monthly payments to clear a balance.
 * aprPercent is the annual rate in percent (12 means 12% a year).
 * Returns null when the payment does not cover a month of interest.
 */
export function payoffMonths(balance: number, aprPercent: number, payment: number): number | null {
  if (!(balance > 0) || !(payment > 0)) return null;
  const monthlyRate = aprPercent / 100 / 12;
  if (monthlyRate <= 0) return balance / payment;
  if (payment <= balance * monthlyRate) return null;
  const months = -Math.log(1 - (monthlyRate * balance) / payment) / Math.log(1 + monthlyRate);
  if (!Number.isFinite(months) || months < 0) return null;
  return months;
}

export function paymentForDebt(planned: unknown, minimum: unknown): number | null {
  const plannedAmount = toNumber(planned);
  if (plannedAmount != null && plannedAmount > 0) return plannedAmount;
  const minimumAmount = toNumber(minimum);
  if (minimumAmount != null && minimumAmount > 0) return minimumAmount;
  return null;
}

/** Month the debt is paid off, counting the current month as the first payment month. */
export function payoffMonth(asOfMonth: string, balance: number, aprPercent: number, payment: number | null): string | null {
  if (payment == null) return null;
  const months = payoffMonths(balance, aprPercent, payment);
  if (months == null) return null;
  const steps = Math.max(0, Math.ceil(months - 1e-9) - 1);
  return shiftMonth(asOfMonth, steps);
}

export function dueThrough(todayYmd: string, days = 30): string {
  return shiftDate(todayYmd, days);
}

/** Prefer the sum of non-transfer transactions. Fall back to the month's rolled-up actual when there are none. */
export function categorySpend(
  transactions: { amount: unknown; is_transfer?: boolean | null; status?: string | null }[],
  actual: unknown,
): number {
  const rows = transactions.filter((row) => !row.is_transfer && isActiveStatus(row.status));
  if (rows.length > 0) return rows.reduce((sum, row) => sum + money(row.amount), 0);
  return money(actual);
}

export function latestByAccount(
  rows: { account_id: string; date: string; balance: unknown }[]
): Map<string, number> {
  const best = new Map<string, { date: string; balance: number }>();
  for (const row of rows) {
    const prev = best.get(row.account_id);
    if (!prev || row.date >= prev.date) {
      best.set(row.account_id, { date: row.date, balance: money(row.balance) });
    }
  }
  return new Map([...best].map(([id, row]) => [id, row.balance]));
}
