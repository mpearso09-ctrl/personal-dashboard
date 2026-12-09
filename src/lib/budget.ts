import { formatYmd, shiftDate, toNumber } from './utils.ts';

export const BUDGET_TIME_ZONE = 'America/Halifax';

export type BudgetEntity = 'personal' | 'frameworks' | 'mmp';
export type EntityFilter = 'all' | BudgetEntity;

export const ENTITY_FILTERS: { id: EntityFilter; label: string }[] = [
  { id: 'personal', label: 'Personal' },
  { id: 'frameworks', label: 'Frameworks' },
  { id: 'mmp', label: 'MMP' },
  { id: 'all', label: 'All' },
];

export const CATEGORY_GROUPS = [
  'Money in',
  'Housing',
  'Household',
  'Vehicles and transport',
  'Debt payments',
  'Kids and family',
  'Subscriptions',
  'Health and fitness',
  'Food',
  'Allowances',
  'Savings and investing',
  'Business & reimbursable',
  'Other',
] as const;

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number];

export const GROUP_COLORS: Record<CategoryGroup, string> = {
  'Money in': '#34d399',
  Housing: '#60a5fa',
  Household: '#f59e0b',
  'Vehicles and transport': '#38bdf8',
  'Debt payments': '#f87171',
  'Kids and family': '#fbbf24',
  Subscriptions: '#a78bfa',
  'Health and fitness': '#2dd4bf',
  Food: '#fb923c',
  Allowances: '#f472b6',
  'Savings and investing': '#4ade80',
  'Business & reimbursable': '#818cf8',
  Other: '#a1a1aa',
};

const EXTRA_GROUP_COLORS = ['#e879f9', '#fb7185', '#22d3ee', '#c084fc', '#facc15'];

/** Daily balances are read only for these accounts. */
export const SHORT_SAVINGS_LAST4 = '0870';
export const MIKE_ALLOWANCE_LAST4 = '6050';
export const MELISSA_ALLOWANCE_LAST4 = '5879';
export const PERSONAL_CHEQUING_LAST4 = ['5422', '1185'] as const;

/**
 * Business operating accounts. Their balances are never added to a personal
 * total, the chequing start, or the allowance sparklines.
 */
export const BUSINESS_ACCOUNT_LAST4 = new Set(['1719', '1310', '2011', '3220']);

export const SHORT_SAVINGS_KEY = 'cat:savings-short';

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

export function showsPersonalChapters(filter: EntityFilter): boolean {
  return filter === 'personal' || filter === 'all';
}

/** Known groups use their canonical name. Anything else keeps its own heading. */
export function categoryGroup(value: string | null | undefined): string {
  if (!value || !value.trim()) return 'Other';
  const trimmed = value.trim();
  const match = CATEGORY_GROUPS.find((group) => group.toLowerCase() === trimmed.toLowerCase());
  return match ?? trimmed;
}

export function groupColor(group: string): string {
  if ((CATEGORY_GROUPS as readonly string[]).includes(group)) return GROUP_COLORS[group as CategoryGroup];
  let hash = 0;
  for (let index = 0; index < group.length; index += 1) hash = (hash + group.charCodeAt(index)) % EXTRA_GROUP_COLORS.length;
  return EXTRA_GROUP_COLORS[hash];
}

/** Known groups stay in CATEGORY_GROUPS order. Unknown groups follow Other, A to Z. */
export function compareGroups(a: string, b: string): number {
  const rank = (group: string) => {
    const index = (CATEGORY_GROUPS as readonly string[]).indexOf(group);
    return index === -1 ? CATEGORY_GROUPS.length : index;
  };
  const diff = rank(a) - rank(b);
  return diff !== 0 ? diff : a.localeCompare(b);
}

function compactName(name: string): string {
  return name.trim().toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ');
}

/** The real savings sweep into account 0870. */
export function isShortSavingsSweep(category: { name: string; external_key?: string | null }): boolean {
  if ((category.external_key || '').trim() === SHORT_SAVINGS_KEY) return true;
  const name = compactName(category.name);
  return name === 'short savings' || name === 'short savings 0870';
}

/** Spending chosen out of 0870, such as Gifts & holidays (from Short Savings). The sweep line itself is not spending. */
export function isShortSavingsDecision(category: {
  name: string;
  external_key?: string | null;
  kind?: string | null;
}): boolean {
  if (category.kind === 'transfer' || category.kind === 'income') return false;
  if (isShortSavingsSweep(category)) return false;
  return /short savings/i.test(category.name) || /gifts\s*&\s*holidays/i.test(category.name);
}

export function allowanceOwner(name: string): 'mike' | 'melissa' | null {
  const normalized = compactName(name);
  if (normalized === 'mikes allowance') return 'mike';
  if (normalized === 'melissas allowance') return 'melissa';
  return null;
}

export function isFrameworksDividend(name: string): boolean {
  return /frameworks\s+dividend/i.test(name);
}

/** Hidden only in the All view, where the Frameworks outflow and Mike's income cancel out. */
export function dividendHidden(name: string, filter: EntityFilter, showDividends: boolean): boolean {
  return filter === 'all' && !showDividends && isFrameworksDividend(name);
}

export function isIncomeCategory(category: { kind?: string | null; category_group?: string | null }): boolean {
  return category.kind === 'income' || categoryGroup(category.category_group) === 'Money in';
}

/** Spending, bills, subscriptions, debt, and savings, including Short Savings. Income and transfers stay out. Callers decide which inactive lines are in view. */
export function countsAsMoneyOut(category: {
  kind?: string | null;
  category_group?: string | null;
}): boolean {
  if (category.kind === 'transfer') return false;
  if (isIncomeCategory(category)) return false;
  return true;
}

export function lineBudget(monthAmount: unknown, categoryMonthly: unknown): number {
  if (monthAmount != null && monthAmount !== '') return money(monthAmount);
  return money(categoryMonthly);
}

/** Income stored as a negative transaction still reads as money received. */
export function receivedAmount(
  transactions: { amount: unknown; is_transfer?: boolean | null; status?: string | null }[],
  actual: unknown,
): number {
  const rows = transactions.filter((row) => !row.is_transfer && isActiveStatus(row.status));
  if (rows.length === 0) return Math.abs(money(actual));
  const sum = rows.reduce((total, row) => total + money(row.amount), 0);
  return sum < 0 ? -sum : sum;
}

export function addMonths(date: string, count: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const index = (month || 1) - 1 + count;
  const nextYear = year + Math.floor(index / 12);
  const monthIndex = ((index % 12) + 12) % 12;
  const monthNumber = monthIndex + 1;
  const monthStart = `${nextYear}-${String(monthNumber).padStart(2, '0')}-01`;
  const dayNumber = Math.min(day || 1, daysInMonth(monthStart));
  return `${nextYear}-${String(monthNumber).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
}

export function advanceCadence(date: string, cadence: string): string {
  if (cadence === 'weekly') return shiftDate(date, 7);
  if (cadence === 'biweekly') return shiftDate(date, 14);
  if (cadence === 'quarterly') return addMonths(date, 3);
  if (cadence === 'annual') return addMonths(date, 12);
  return addMonths(date, 1);
}

export type BillOccurrence = { date: string; amount: number; direction: 'in' | 'out' };

function daysBetween(from: string, to: string): number {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
  const [toYear, toMonth, toDay] = to.split('-').map(Number);
  const ms = Date.UTC(toYear, (toMonth || 1) - 1, toDay || 1) - Date.UTC(fromYear, (fromMonth || 1) - 1, fromDay || 1);
  return Math.round(ms / 86400000);
}

function jumpToWindow(cursor: string, cadence: string, windowStart: string): string {
  if (cursor >= windowStart) return cursor;
  if (cadence === 'weekly' || cadence === 'biweekly') {
    const step = cadence === 'weekly' ? 7 : 14;
    const jumps = Math.max(0, Math.floor(daysBetween(cursor, windowStart) / step));
    return shiftDate(cursor, jumps * step);
  }
  const stepMonths = cadence === 'quarterly' ? 3 : cadence === 'annual' ? 12 : 1;
  const [cursorYear, cursorMonth] = cursor.split('-').map(Number);
  const [startYear, startMonth] = windowStart.split('-').map(Number);
  const gapMonths = (startYear - cursorYear) * 12 + ((startMonth || 1) - (cursorMonth || 1));
  const jumps = Math.max(0, Math.floor(gapMonths / stepMonths) - 1);
  return jumps > 0 ? addMonths(cursor, jumps * stepMonths) : cursor;
}

/** Occurrences of one bill inside the window, stepping from next_due_date and stopping after ends_on. */
export function projectOccurrences(
  bill: {
    next_due_date: string | null;
    cadence: string;
    ends_on?: string | null;
    amount: unknown;
    direction?: string | null;
    status?: string | null;
  },
  windowStart: string,
  windowEnd: string,
): BillOccurrence[] {
  if (!isActiveStatus(bill.status) || !bill.next_due_date) return [];
  if (bill.ends_on && bill.next_due_date > bill.ends_on) return [];
  let cursor = jumpToWindow(bill.next_due_date, bill.cadence, windowStart);
  const occurrences: BillOccurrence[] = [];
  for (let guard = 0; guard < 80; guard += 1) {
    if (bill.ends_on && cursor > bill.ends_on) break;
    if (cursor > windowEnd) break;
    if (cursor >= windowStart) {
      occurrences.push({
        date: cursor,
        amount: Math.abs(money(bill.amount)),
        direction: bill.direction === 'in' ? 'in' : 'out',
      });
    }
    const next = advanceCadence(cursor, bill.cadence);
    if (next <= cursor) break;
    cursor = next;
  }
  return occurrences;
}

export type PacePoint = {
  day: number;
  ideal: number;
  actual: number | null;
  projected: number | null;
};

/** Cumulative spend against a straight ideal line, with a dotted run-rate projection after today. */
export function buildPaceSeries(
  monthStart: string,
  todayYmd: string,
  budget: number,
  spendByDay: ReadonlyMap<string, number>,
): PacePoint[] {
  const totalDays = daysInMonth(monthStart);
  const elapsed = paceDay(monthStart, todayYmd);
  const current = isCurrentMonth(monthStart, todayYmd);
  const prefix = monthStart.slice(0, 7);
  const cumulative = [0];
  for (let day = 1; day <= totalDays; day += 1) {
    const key = `${prefix}-${String(day).padStart(2, '0')}`;
    cumulative[day] = cumulative[day - 1] + (spendByDay.get(key) ?? 0);
  }
  const spent = elapsed > 0 ? cumulative[elapsed] : 0;
  const projecting = current && elapsed > 0 && elapsed < totalDays;
  const endProjected = projecting ? (spent / elapsed) * totalDays : 0;
  const points: PacePoint[] = [];
  for (let day = 1; day <= totalDays; day += 1) {
    let projected: number | null = null;
    if (projecting && day >= elapsed) {
      projected = spent + ((endProjected - spent) * (day - elapsed)) / (totalDays - elapsed);
    }
    points.push({
      day,
      ideal: (budget * day) / totalDays,
      actual: day <= elapsed ? cumulative[day] : null,
      projected,
    });
  }
  return points;
}

export type CashDay = { date: string; income: number; bills: number; balance: number };

export function buildCashDays(
  occurrences: BillOccurrence[],
  windowStart: string,
  windowEnd: string,
  opening: number,
): CashDay[] {
  const days: CashDay[] = [];
  let balance = opening;
  for (let date = windowStart; date <= windowEnd; date = shiftDate(date, 1)) {
    let income = 0;
    let bills = 0;
    for (const item of occurrences) {
      if (item.date !== date) continue;
      if (item.direction === 'in') income += item.amount;
      else bills += item.amount;
    }
    balance = balance + income - bills;
    days.push({ date, income, bills, balance });
  }
  return days;
}

export function enumerateMonths(startYm: string, endYm: string): string[] {
  const months: string[] = [];
  let cursor = `${startYm}-01`;
  const end = `${endYm}-01`;
  while (cursor <= end && months.length < 600) {
    months.push(cursor.slice(0, 7));
    cursor = shiftMonth(cursor, 1);
  }
  return months;
}

export type DebtMonth = { month: string; values: Record<string, number | null> };

/** One balance per debt per month. Months with no snapshot are null and must not be filled in. */
export function debtBalanceSeries(
  snapshots: { debtId: string; asOf: string; balance: number; active: boolean }[],
  debtIds: string[],
): DebtMonth[] {
  const latest = new Map<string, { asOf: string; balance: number }>();
  const seen = new Set<string>();
  for (const row of snapshots) {
    if (!row.active || !debtIds.includes(row.debtId)) continue;
    const month = row.asOf.slice(0, 7);
    seen.add(month);
    const key = `${row.debtId}|${month}`;
    const prev = latest.get(key);
    if (!prev || row.asOf >= prev.asOf) latest.set(key, { asOf: row.asOf, balance: row.balance });
  }
  if (seen.size === 0) return [];
  const ordered = [...seen].sort();
  return enumerateMonths(ordered[0], ordered[ordered.length - 1]).map((month) => {
    const values: Record<string, number | null> = {};
    for (const id of debtIds) values[id] = latest.get(`${id}|${month}`)?.balance ?? null;
    return { month, values };
  });
}

export type NetWorthPoint = { month: string; recorded: number | null; estimate: number | null };

export type CuratedNetWorthEntry = {
  month: string;
  value: unknown;
  isEstimate: boolean;
  itemType: string | null;
  itemEntity: string | null;
  active: boolean;
  itemId?: string;
  itemName?: string | null;
};

export type LatestNetWorthItem = {
  id: string;
  name: string;
  value: number;
  isEstimate: boolean;
};

/** Items from the newest month that has active rows for this filter. Estimates stay marked. */
export function latestNetWorthItems(
  entries: CuratedNetWorthEntry[],
  filter: EntityFilter,
): { month: string; items: LatestNetWorthItem[] } | null {
  const visible = entries.filter((entry) => entry.active && matchesEntity(entry.itemEntity, filter));
  if (visible.length === 0) return null;
  const month = visible.reduce((latest, entry) => {
    const key = String(entry.month).slice(0, 7);
    return key > latest ? key : latest;
  }, '');
  const byId = new Map<string, LatestNetWorthItem>();
  visible.forEach((entry, index) => {
    if (String(entry.month).slice(0, 7) !== month) return;
    const id = entry.itemId || `row-${index}`;
    const name = (entry.itemName || '').trim() || 'Unnamed';
    byId.set(id, { id, name, value: money(entry.value), isEstimate: entry.isEstimate });
  });
  const items = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { month, items };
}

/**
 * Monthly net worth from curated net_worth_entries only.
 * Estimates stay on their own series. Missing months stay null.
 * Account balances are not an input.
 */
export function netWorthSeries(entries: CuratedNetWorthEntry[], filter: EntityFilter): NetWorthPoint[] {
  type Bucket = { assets: number; liabilities: number; count: number; estimateAssets: number; estimateLiabilities: number; estimateCount: number };
  const buckets = new Map<string, Bucket>();
  for (const entry of entries) {
    if (!entry.active || !matchesEntity(entry.itemEntity, filter)) continue;
    const month = String(entry.month).slice(0, 7);
    const bucket = buckets.get(month) ?? { assets: 0, liabilities: 0, count: 0, estimateAssets: 0, estimateLiabilities: 0, estimateCount: 0 };
    const amount = money(entry.value);
    if (entry.isEstimate) {
      if (entry.itemType === 'asset') bucket.estimateAssets += amount;
      else if (entry.itemType === 'liability') bucket.estimateLiabilities += amount;
      if (entry.itemType === 'asset' || entry.itemType === 'liability') bucket.estimateCount += 1;
    } else if (entry.itemType === 'asset') {
      bucket.assets += amount;
      bucket.count += 1;
    } else if (entry.itemType === 'liability') {
      bucket.liabilities += amount;
      bucket.count += 1;
    }
    buckets.set(month, bucket);
  }
  const months = [...buckets.keys()].sort();
  if (months.length === 0) return [];
  return enumerateMonths(months[0], months[months.length - 1]).map((month) => {
    const bucket = buckets.get(month);
    if (!bucket) return { month, recorded: null, estimate: null };
    return {
      month,
      recorded: bucket.count > 0 ? bucket.assets - bucket.liabilities : null,
      estimate: bucket.estimateCount > 0 ? bucket.estimateAssets - bucket.estimateLiabilities : null,
    };
  });
}

type BalanceAccount = { id: string; last4: string | null; entity: string | null; status: string | null };
type BalanceRow = { accountId: string; date: string; balance: number };

function allowedAccountIds(
  accounts: BalanceAccount[],
  last4s: readonly string[],
  filter: EntityFilter,
): Set<string> {
  const allowed = new Set(last4s);
  return new Set(
    accounts
      .filter((account) => {
        const last4 = account.last4 ?? '';
        if (BUSINESS_ACCOUNT_LAST4.has(last4) || !allowed.has(last4)) return false;
        if (!isActiveStatus(account.status)) return false;
        return matchesEntity(account.entity, filter);
      })
      .map((account) => account.id),
  );
}

/** Latest balance summed across the allowed accounts. Missing accounts contribute nothing. */
export function summedLatestBalance(
  accounts: BalanceAccount[],
  balances: BalanceRow[],
  last4s: readonly string[],
  filter: EntityFilter,
): number {
  const ids = allowedAccountIds(accounts, last4s, filter);
  const latest = new Map<string, { date: string; balance: number }>();
  for (const row of balances) {
    if (!ids.has(row.accountId)) continue;
    const prev = latest.get(row.accountId);
    if (!prev || row.date >= prev.date) latest.set(row.accountId, { date: row.date, balance: row.balance });
  }
  let total = 0;
  for (const id of ids) total += latest.get(id)?.balance ?? 0;
  return total;
}

/** Observed balances only. Missing days are left out rather than filled in. */
export function accountBalanceSeries(
  accounts: BalanceAccount[],
  balances: BalanceRow[],
  last4s: readonly string[],
  filter: EntityFilter,
): { date: string; balance: number }[] {
  const ids = allowedAccountIds(accounts, last4s, filter);
  const byDate = new Map<string, number>();
  for (const row of balances) {
    if (!ids.has(row.accountId)) continue;
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + row.balance);
  }
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, balance]) => ({ date, balance }));
}
