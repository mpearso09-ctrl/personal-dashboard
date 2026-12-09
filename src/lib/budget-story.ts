import {
  reimbursementEntity,
  reimbursementPaidSource,
  reimbursementPayer,
  type ReimbursementEditorRow,
} from './reimbursements.ts';
import { formatCurrency, formatCurrencyDecimal } from './utils.ts';
import {
  PERSONAL_CHEQUING_LAST4,
  MELISSA_ALLOWANCE_LAST4,
  MIKE_ALLOWANCE_LAST4,
  SHORT_SAVINGS_LAST4,
  accountBalanceSeries,
  allowanceOwner,
  buildCashDays,
  buildPaceSeries,
  categoryGroup,
  categorySpend,
  compareGroups,
  countsAsMoneyOut,
  daysInMonth,
  debtBalanceSeries,
  dividendHidden,
  dueThrough,
  expectedPace,
  isActiveStatus,
  isCurrentMonth,
  isIncomeCategory,
  isShortSavingsDecision,
  isShortSavingsSweep,
  lineBudget,
  matchesEntity,
  money,
  monthEnd,
  latestNetWorthItems,
  netWorthSeries,
  paceDay,
  payoffMonth,
  paymentForDebt,
  projectOccurrences,
  receivedAmount,
  shiftMonth,
  showsPersonalChapters,
  summedLatestBalance,
  type BillOccurrence,
  type CuratedNetWorthEntry,
  type EntityFilter,
  type PacePoint,
} from './budget.ts';

export const ALLOWANCE_NOTE =
  "Mike's Allowance and Melissa's Allowance each have their own budget. A purchase is categorised to that allowance. Moving money from 6050 or 5879 back to chequing is a transfer and is not counted.";

export const SHORT_SAVINGS_NOTE =
  'Short Savings 0870 is real savings and counts in Budgeted out with Savings and investing. Spending from it is a separate line, such as Gifts & holidays (from Short Savings).';

export const CHEQUING_NOTE =
  'The balance line starts from personal chequing (accounts ending 5422 and 1185). Business accounts are not included.';

export const BUSINESS_CHEQUING_NOTE =
  'This line starts at $0. Business account balances are not mixed into the chart.';

export type StoryCategory = {
  id: string;
  name: string;
  kind: string | null;
  entity: string | null;
  status: string | null;
  external_key?: string | null;
  category_group?: string | null;
  group_sort?: number | null;
  monthly_amount?: unknown;
};

export type StoryMonthRow = {
  category_id: string;
  budget_amount: unknown;
  actual_amount: unknown;
  status: string | null;
};

export type StoryTxn = {
  id?: string;
  txn_date: string;
  amount: unknown;
  category_id: string | null;
  entity: string | null;
  is_transfer: boolean | null;
  status: string | null;
  merchant?: string | null;
  description?: string | null;
};

export type StoryBill = {
  id: string;
  name: string;
  amount: unknown;
  cadence: string;
  next_due_date: string | null;
  ends_on?: string | null;
  direction?: string | null;
  autopay?: boolean | null;
  entity: string | null;
  status: string | null;
};

export type StoryReimbursement = {
  id: string;
  date: string;
  amount: unknown;
  reason: string;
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

export type StoryCharge = {
  id: string;
  merchant?: string | null;
  description?: string | null;
  amount: unknown;
  txn_date: string;
};

export type StoryDebt = {
  id: string;
  name: string;
  lender: string | null;
  balance: unknown;
  apr: unknown;
  min_payment: unknown;
  planned_payment: unknown;
  entity: string | null;
  status: string | null;
};

export type StorySnapshot = {
  debt_id: string;
  as_of: string;
  balance: unknown;
  status: string | null;
};

export type StoryGoal = {
  id: string;
  user_id: string;
  title: string;
  target_amount: unknown;
  current_amount: unknown;
  target_date: string | null;
  monthly_contribution: unknown;
  is_private: boolean | null;
  status: string | null;
};

export type StoryAccount = {
  id: string;
  name: string;
  last4: string | null;
  entity: string | null;
  status: string | null;
};

export type StoryBalance = {
  account_id: string;
  date: string;
  balance: unknown;
};

export type BudgetStoryInput = {
  month: string;
  today: string;
  entity: EntityFilter;
  showDividends: boolean;
  viewerId: string | null;
  categories: StoryCategory[];
  months: StoryMonthRow[];
  transactions: StoryTxn[];
  bills: StoryBill[];
  reimbursements: StoryReimbursement[];
  charges: StoryCharge[];
  debts: StoryDebt[];
  snapshots: StorySnapshot[];
  netEntries: CuratedNetWorthEntry[];
  goals: StoryGoal[];
  accounts: StoryAccount[];
  balances: StoryBalance[];
};

export type MoneyRow = { id: string; name: string; expected: number; received: number; note: string | null };

export type ReimbursementBucket = {
  key: string;
  label: string;
  expected: number;
  received: number;
  items: ReimbursementEditorRow[];
};

export type DetailLine = {
  id: string;
  name: string;
  budget: number;
  actual: number;
  remaining: number;
  kind: string;
};

export type SavingsLine = {
  id: string;
  name: string;
  budget: number;
  spent: number;
  left: number;
};

export type AllowanceLine = SavingsLine & { owner: 'mike' | 'melissa' };

export type BudgetStory = {
  showPersonalChapters: boolean;
  dividendFootnote: string | null;
  month: {
    headline: string;
    empty: boolean;
    moneyIn: number;
    budgetedOut: number;
    spent: number;
    left: number;
    pace: number;
    series: PacePoint[];
    hasDaily: boolean;
    paceNote: string | null;
  };
  upcoming: {
    headline: string;
    empty: boolean;
    opening: number;
    note: string;
    days: { date: string; income: number; bills: number; balance: number }[];
    list: { id: string; name: string; date: string; amount: number; direction: 'in' | 'out'; cadence: string; autopay: boolean }[];
  };
  groups: {
    headline: string;
    empty: boolean;
    rows: { group: string; budget: number; spent: number }[];
    donutEmpty: string | null;
    historyEmpty: string | null;
    stacked: { month: string; label: string; values: Record<string, number> }[];
    stackKeys: string[];
  };
  moneyIn: {
    headline: string;
    empty: boolean;
    rows: MoneyRow[];
    reimbursements: ReimbursementBucket[];
  };
  savings: {
    headline: string;
    empty: boolean;
    sweptBudget: number;
    sweptActual: number;
    mikeLeft: number;
    melissaLeft: number;
    sweeps: SavingsLine[];
    decisions: SavingsLine[];
    allowances: AllowanceLine[];
    trend: { date: string; balance: number }[];
    shortBalance: number | null;
    mike: number[];
    melissa: number[];
    mikeBalance: number | null;
    melissaBalance: number | null;
  } | null;
  debt: {
    headline: string;
    empty: boolean;
    historyEmpty: string | null;
    debts: {
      id: string;
      name: string;
      lender: string | null;
      balance: number;
      apr: number;
      paymentLabel: string;
      payoffText: string;
    }[];
    series: { month: string; values: Record<string, number | null> }[];
  };
  netWorth: {
    headline: string;
    empty: boolean;
    series: { month: string; recorded: number | null; estimate: number | null }[];
    latestMonth: string | null;
    items: { id: string; name: string; value: number; isEstimate: boolean }[];
  } | null;
  goals: {
    headline: string;
    empty: boolean;
    rows: {
      id: string;
      title: string;
      current: number;
      target: number;
      pct: number;
      targetDate: string | null;
      monthly: number;
      isPrivate: boolean;
    }[];
  } | null;
  details: {
    empty: boolean;
    groups: { group: string; budget: number; actual: number; remaining: number; lines: DetailLine[] }[];
  };
};

const PAYER_ORDER = ['protocase', 'frameworks', 'mmp', 'unassigned'] as const;

const PAYER_LABELS: Record<(typeof PAYER_ORDER)[number], string> = {
  protocase: 'Protocase',
  frameworks: 'Frameworks',
  mmp: 'MMP',
  unassigned: 'Unassigned',
};

function payerKey(value: string | null | undefined): (typeof PAYER_ORDER)[number] {
  const key = (value || '').trim().toLowerCase();
  if (key === 'protocase' || key === 'frameworks' || key === 'mmp') return key;
  return 'unassigned';
}

function isProfitShare(name: string): boolean {
  return /protocase\s+profit\s+share/i.test(name);
}

function sortRank(value: number | null | undefined): number {
  return value == null || Number.isNaN(value) ? Number.POSITIVE_INFINITY : value;
}

function dayPhrase(days: number): string {
  if (days === 0) return 'today is the last day';
  if (days === 1) return '1 day to go';
  return `${days} days to go`;
}

function monthHeadline(budgetedOut: number, spent: number, monthStart: string, today: string): string {
  if (budgetedOut === 0 && spent === 0) return 'Nothing is budgeted or spent in this view yet.';
  const days = daysInMonth(monthStart);
  const elapsed = paceDay(monthStart, today);
  const daysLeft = Math.max(0, days - elapsed);
  if (today < monthStart) return 'This month has not started yet.';
  if (isCurrentMonth(monthStart, today)) {
    const pace = expectedPace(budgetedOut, monthStart, today);
    const gap = Math.abs(pace - spent);
    const when = dayPhrase(daysLeft);
    if (gap < 1) return daysLeft === 0 ? "You're on pace and today is the last day." : `You're on pace with ${when}.`;
    const direction = spent < pace ? 'under' : 'over';
    if (daysLeft === 0) return `You're ${formatCurrency(gap)} ${direction} pace and today is the last day.`;
    return `You're ${formatCurrency(gap)} ${direction} pace with ${when}.`;
  }
  if (spent <= budgetedOut) return `You finished ${formatCurrency(budgetedOut - spent)} under budget.`;
  return `You finished ${formatCurrency(spent - budgetedOut)} over budget.`;
}

function payoffText(debt: StoryDebt, asOfMonth: string): string {
  const balance = money(debt.balance);
  const payment = paymentForDebt(debt.planned_payment, debt.min_payment);
  const payoff = payoffMonth(asOfMonth, balance, money(debt.apr), payment);
  if (debt.balance == null) return 'No balance yet';
  if (!(balance > 0)) return 'Paid off';
  if (payment == null) return 'No payment set';
  if (payoff) return payoff;
  return 'Payment does not cover interest';
}

function chargeText(charge: StoryCharge | undefined): string | null {
  if (!charge) return null;
  const label = (charge.merchant || charge.description || 'Original charge').trim();
  return `${label} (${formatCurrencyDecimal(Math.abs(money(charge.amount)))})`;
}

function shortMonth(monthStart: string): string {
  const [year, month] = monthStart.split('-').map(Number);
  return new Intl.DateTimeFormat('en-CA', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, (month || 1) - 1, 1)),
  );
}

function displayGroup(category: StoryCategory): string {
  if (isIncomeCategory(category)) return 'Money in';
  return categoryGroup(category.category_group);
}

function byGroupSort(a: StoryCategory, b: StoryCategory): number {
  return sortRank(a.group_sort) - sortRank(b.group_sort) || a.name.localeCompare(b.name);
}

function savingsHeadline(sweptActual: number, sweptBudget: number, mikeLeft: number, melissaLeft: number): string {
  return `Saved ${formatCurrency(sweptActual)} of ${formatCurrency(sweptBudget)} to Short Savings; Mike has ${formatCurrency(mikeLeft)} left, Melissa ${formatCurrency(melissaLeft)}.`;
}

export function buildBudgetStory(input: BudgetStoryInput): BudgetStory {
  const end = monthEnd(input.month);
  const asOfMonth = `${input.today.slice(0, 7)}-01`;
  const personal = showsPersonalChapters(input.entity);
  const monthByCategory = new Map<string, StoryMonthRow>();
  for (const row of input.months) {
    if (isActiveStatus(row.status)) monthByCategory.set(row.category_id, row);
  }

  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const inMonth = (txn: StoryTxn) => txn.txn_date >= input.month && txn.txn_date <= end;
  const txnVisible = (txn: StoryTxn) => isActiveStatus(txn.status) && matchesEntity(txn.entity, input.entity);
  const monthTxns = input.transactions.filter((txn) => inMonth(txn) && txnVisible(txn));
  const pastMonth = input.month.slice(0, 7) < input.today.slice(0, 7);
  const txnCategoryIds = new Set(monthTxns.map((txn) => txn.category_id).filter((id): id is string => !!id));

  const inThisView = (category: StoryCategory) =>
    matchesEntity(category.entity, input.entity) &&
    !dividendHidden(category.name, input.entity, input.showDividends);

  /** Archived and cancelled lines stay out of the current and future months. A past month keeps a line that has a budget row or a transaction. */
  const visible = (category: StoryCategory) => {
    if (!inThisView(category)) return false;
    if (isActiveStatus(category.status)) return true;
    if (!pastMonth) return false;
    return monthByCategory.has(category.id) || txnCategoryIds.has(category.id);
  };

  const categories = input.categories.filter(visible);

  const txnsFor = (categoryId: string, rows: StoryTxn[]) => rows.filter((txn) => txn.category_id === categoryId);

  const figures = new Map<string, { budget: number; actual: number }>();
  for (const category of categories) {
    const monthRow = monthByCategory.get(category.id);
    const txns = txnsFor(category.id, monthTxns);
    const budget = lineBudget(monthRow?.budget_amount, category.monthly_amount);
    const actual = isIncomeCategory(category)
      ? receivedAmount(txns, monthRow?.actual_amount)
      : categorySpend(txns, monthRow?.actual_amount);
    figures.set(category.id, { budget, actual });
  }

  const moneyOut = categories.filter((category) => countsAsMoneyOut(category));
  const budgetedOut = moneyOut.reduce((sum, category) => sum + (figures.get(category.id)?.budget ?? 0), 0);
  const spent = moneyOut.reduce((sum, category) => sum + (figures.get(category.id)?.actual ?? 0), 0);
  const incomeCategories = categories.filter((category) => isIncomeCategory(category));
  const moneyIn = incomeCategories.reduce((sum, category) => sum + (figures.get(category.id)?.actual ?? 0), 0);
  const left = budgetedOut - spent;

  const spendIds = new Set(moneyOut.map((category) => category.id));
  const spendByDay = new Map<string, number>();
  for (const txn of monthTxns) {
    if (txn.is_transfer || !txn.category_id || !spendIds.has(txn.category_id)) continue;
    spendByDay.set(txn.txn_date, (spendByDay.get(txn.txn_date) ?? 0) + money(txn.amount));
  }
  const tracked = [...spendByDay.values()].reduce((sum, value) => sum + value, 0);
  const series = buildPaceSeries(input.month, input.today, budgetedOut, spendByDay);
  const hasDaily = [...spendByDay.values()].some((value) => value !== 0);
  const paceNote =
    hasDaily && Math.abs(spent - tracked) > 0.5
      ? 'The line follows dated transactions. Categories with only a month total sit in the figures above.'
      : null;

  const balanceRows = input.balances.map((row) => ({
    accountId: row.account_id,
    date: row.date,
    balance: money(row.balance),
  }));
  const opening = summedLatestBalance(input.accounts, balanceRows, PERSONAL_CHEQUING_LAST4, input.entity);
  const windowEnd = dueThrough(input.today, 13);
  const upcomingList: BudgetStory['upcoming']['list'] = [];
  const occurrences: BillOccurrence[] = [];
  for (const bill of input.bills) {
    if (!matchesEntity(bill.entity, input.entity)) continue;
    const projected = projectOccurrences(bill, input.today, windowEnd);
    for (const item of projected) {
      occurrences.push(item);
      upcomingList.push({
        id: `${bill.id}-${item.date}`,
        name: bill.name,
        date: item.date,
        amount: item.amount,
        direction: item.direction,
        cadence: bill.cadence,
        autopay: bill.autopay === true,
      });
    }
  }
  upcomingList.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const days = buildCashDays(occurrences, input.today, windowEnd, opening);
  const incomeComing = upcomingList.filter((item) => item.direction === 'in').reduce((sum, item) => sum + item.amount, 0);
  const billsComing = upcomingList.filter((item) => item.direction === 'out').reduce((sum, item) => sum + item.amount, 0);
  const deposits = upcomingList.filter((item) => item.direction === 'in').length;
  const billCount = upcomingList.length - deposits;
  let upcomingHeadline = 'Nothing is scheduled in the next 14 days.';
  if (upcomingList.length > 0) {
    const billLabel = billCount === 1 ? '1 bill' : `${billCount} bills`;
    const depositLabel = deposits === 1 ? '1 expected deposit' : `${deposits} expected deposits`;
    const net = incomeComing - billsComing;
    const parts = [billCount > 0 ? billLabel : null, deposits > 0 ? depositLabel : null].filter(Boolean);
    upcomingHeadline = `${parts.join(' and ')} in the next 14 days, net ${formatCurrency(net)}.`;
  }

  const groupBudget = new Map<string, number>();
  const groupSpent = new Map<string, number>();
  for (const category of moneyOut) {
    const group = displayGroup(category);
    const figure = figures.get(category.id);
    groupBudget.set(group, (groupBudget.get(group) ?? 0) + (figure?.budget ?? 0));
    groupSpent.set(group, (groupSpent.get(group) ?? 0) + (figure?.actual ?? 0));
  }
  const groupNames = new Set<string>([...groupBudget.keys(), ...groupSpent.keys()]);
  const groupRows = [...groupNames]
    .filter((group) => group !== 'Money in')
    .map((group) => ({ group, budget: groupBudget.get(group) ?? 0, spent: groupSpent.get(group) ?? 0 }))
    .filter((row) => row.budget !== 0 || row.spent !== 0)
    .sort((a, b) => compareGroups(a.group, b.group));
  const top = [...groupRows].sort((a, b) => b.spent - a.spent)[0];
  let groupsHeadline = 'No spending plan or actuals for this month.';
  if (groupRows.length > 0 && top && top.spent > 0) groupsHeadline = `${top.group} is the largest share of spending at ${formatCurrency(top.spent)}.`;
  else if (groupRows.length > 0) groupsHeadline = 'Nothing has been spent in these groups yet.';

  const historyStart = shiftMonth(input.month, -11);
  const historyMonths: string[] = [];
  for (let cursor = historyStart; cursor <= input.month; cursor = shiftMonth(cursor, 1)) historyMonths.push(cursor);
  const stacked = historyMonths.map((month) => ({
    month: month.slice(0, 7),
    label: shortMonth(month),
    values: {} as Record<string, number>,
  }));
  const stackedByMonth = new Map(stacked.map((row) => [row.month, row]));
  for (const txn of input.transactions) {
    if (txn.is_transfer || !txnVisible(txn) || !txn.category_id) continue;
    const category = categoryById.get(txn.category_id);
    if (!category || !inThisView(category) || !countsAsMoneyOut(category)) continue;
    const txnMonth = txn.txn_date.slice(0, 7);
    if (!isActiveStatus(category.status) && txnMonth >= input.today.slice(0, 7)) continue;
    const bucket = stackedByMonth.get(txnMonth);
    if (!bucket) continue;
    const group = displayGroup(category);
    bucket.values[group] = (bucket.values[group] ?? 0) + money(txn.amount);
  }
  const stackNames = new Set<string>();
  for (const row of stacked) {
    for (const [group, value] of Object.entries(row.values)) {
      if (value !== 0 && group !== 'Money in') stackNames.add(group);
    }
  }
  const stackKeys = [...stackNames].sort(compareGroups);
  const historyEmpty = stackKeys.length === 0 ? 'No transaction history for the last 12 months yet.' : null;
  const donutEmpty = groupRows.every((row) => row.spent === 0) ? 'No spending to split yet.' : null;

  const moneyRows: MoneyRow[] = [...incomeCategories]
    .sort((a, b) => sortRank(a.group_sort) - sortRank(b.group_sort) || a.name.localeCompare(b.name))
    .map((category) => {
      const figure = figures.get(category.id);
      return {
        id: category.id,
        name: category.name,
        expected: figure?.budget ?? 0,
        received: figure?.actual ?? 0,
        note: isProfitShare(category.name) ? 'Upside or bonus when it comes' : null,
      };
    })
    .filter((row) => row.expected !== 0 || row.received !== 0 || row.note);

  const charges = new Map(input.charges.map((charge) => [charge.id, charge]));
  const buckets = new Map<string, ReimbursementBucket>();
  for (const key of PAYER_ORDER) buckets.set(key, { key, label: PAYER_LABELS[key], expected: 0, received: 0, items: [] });
  for (const row of input.reimbursements) {
    if (!isActiveStatus(row.status) || !matchesEntity(row.entity, input.entity)) continue;
    if (row.date < input.month || row.date > end) continue;
    const key = payerKey(row.reimbursed_by);
    const bucket = buckets.get(key)!;
    const amount = Math.abs(money(row.amount));
    const paid = row.paid === true || !!row.paid_at || !!row.matched_transaction_id;
    bucket.expected += amount;
    if (paid) bucket.received += amount;
    bucket.items.push({
      id: row.id,
      date: row.date,
      reason: row.reason,
      notes: row.notes ?? '',
      amount,
      paid,
      markedPaid: row.paid === true || !!row.paid_at,
      paidAt: row.paid_at ?? null,
      paidSource: reimbursementPaidSource(row.paid_source),
      entity: reimbursementEntity(row.entity),
      reimbursedBy: key === 'unassigned' ? '' : reimbursementPayer(key),
      linkedTransactionId: row.linked_transaction_id ?? null,
      charge: chargeText(row.linked_transaction_id ? charges.get(row.linked_transaction_id) : undefined),
    });
  }
  const reimbursements = [...buckets.values()].filter((bucket) => bucket.items.length > 0);
  const expectedIncome = moneyRows.reduce((sum, row) => sum + row.expected, 0);
  const receivedIncome = moneyRows.reduce((sum, row) => sum + row.received, 0);
  let incomeHeadline = 'No income is set up for this month.';
  if (moneyRows.length > 0) incomeHeadline = `Received ${formatCurrency(receivedIncome)} of ${formatCurrency(expectedIncome)} expected.`;
  else if (reimbursements.length > 0) {
    const expectedReimb = reimbursements.reduce((sum, bucket) => sum + bucket.expected, 0);
    const receivedReimb = reimbursements.reduce((sum, bucket) => sum + bucket.received, 0);
    incomeHeadline = `Reimbursements this month are ${formatCurrency(expectedReimb)}, with ${formatCurrency(receivedReimb)} paid.`;
  }

  const toSavingsLine = (category: StoryCategory): SavingsLine => {
    const figure = figures.get(category.id) ?? { budget: 0, actual: 0 };
    return {
      id: category.id,
      name: category.name,
      budget: figure.budget,
      spent: figure.actual,
      left: figure.budget - figure.actual,
    };
  };
  const sweepLines = categories.filter((category) => isShortSavingsSweep(category)).sort(byGroupSort);
  const decisionLines = categories.filter((category) => isShortSavingsDecision(category)).sort(byGroupSort);
  const allowanceCategories = categories
    .filter((category) => category.kind !== 'transfer' && category.kind !== 'income' && allowanceOwner(category.name))
    .sort((a, b) => {
      const order = { mike: 0, melissa: 1 };
      const diff = order[allowanceOwner(a.name) ?? 'mike'] - order[allowanceOwner(b.name) ?? 'melissa'];
      return diff !== 0 ? diff : byGroupSort(a, b);
    });
  const sweeps = sweepLines.map(toSavingsLine);
  const decisions = decisionLines.map(toSavingsLine);
  const allowanceRows: AllowanceLine[] = allowanceCategories.map((category) => ({
    ...toSavingsLine(category),
    owner: allowanceOwner(category.name) ?? 'mike',
  }));
  const sweptBudget = sweeps.reduce((sum, line) => sum + line.budget, 0);
  const sweptActual = sweeps.reduce((sum, line) => sum + line.spent, 0);
  const mikeLeft = allowanceRows.filter((line) => line.owner === 'mike').reduce((sum, line) => sum + line.left, 0);
  const melissaLeft = allowanceRows.filter((line) => line.owner === 'melissa').reduce((sum, line) => sum + line.left, 0);
  const trend = accountBalanceSeries(input.accounts, balanceRows, [SHORT_SAVINGS_LAST4], input.entity);
  const mikeSeries = accountBalanceSeries(input.accounts, balanceRows, [MIKE_ALLOWANCE_LAST4], input.entity);
  const melissaSeries = accountBalanceSeries(input.accounts, balanceRows, [MELISSA_ALLOWANCE_LAST4], input.entity);
  const savingsEmpty = sweeps.length === 0 && decisions.length === 0 && allowanceRows.length === 0 && trend.length === 0 && mikeSeries.length === 0 && melissaSeries.length === 0;

  const debts = input.debts
    .filter((debt) => isActiveStatus(debt.status) && matchesEntity(debt.entity, input.entity))
    .sort((a, b) => a.name.localeCompare(b.name));
  const debtSeries = debtBalanceSeries(
    input.snapshots.map((row) => ({
      debtId: row.debt_id,
      asOf: row.as_of,
      balance: money(row.balance),
      active: isActiveStatus(row.status),
    })),
    debts.map((debt) => debt.id),
  ).map((point) => {
    const values: Record<string, number | null> = {};
    for (const debt of debts) values[debt.id] = point.values[debt.id] ?? null;
    return { month: point.month, values };
  });
  const withHistory = new Set(debtSeries.flatMap((point) => debts.filter((debt) => point.values[debt.id] != null).map((debt) => debt.id)));
  const openDebts = debts.filter((debt) => money(debt.balance) > 0);
  const spotlight = [...openDebts].sort((a, b) => money(b.apr) - money(a.apr))[0];

  const netSeries = personal ? netWorthSeries(input.netEntries, input.entity) : [];
  const latestNet = personal ? latestNetWorthItems(input.netEntries, input.entity) : null;
  const recorded = netSeries.filter((point) => point.recorded != null);
  const estimates = netSeries.filter((point) => point.estimate != null);
  let netHeadline = 'No net worth has been recorded yet.';
  if (recorded.length > 0) {
    const latest = recorded[recorded.length - 1];
    const previous = recorded.length > 1 ? recorded[recorded.length - 2] : null;
    const latestValue = latest.recorded ?? 0;
    if (previous && previous.recorded != null) {
      const delta = latestValue - previous.recorded;
      const direction = delta >= 0 ? 'up' : 'down';
      netHeadline = `Net worth is ${formatCurrency(latestValue)}, ${direction} ${formatCurrency(Math.abs(delta))} from the previous recorded month.`;
    } else {
      netHeadline = `Net worth is ${formatCurrency(latestValue)}.`;
    }
  } else if (estimates.length > 0) {
    const latest = estimates[estimates.length - 1];
    netHeadline = `The latest net worth figure is an estimate of ${formatCurrency(latest.estimate ?? 0)}.`;
  }

  const goalRows = input.goals
    .filter((goal) => isActiveStatus(goal.status) && (!goal.is_private || goal.user_id === input.viewerId))
    .map((goal) => {
      const target = money(goal.target_amount);
      const current = money(goal.current_amount);
      return {
        id: goal.id,
        title: goal.title,
        current,
        target,
        pct: target > 0 ? (current / target) * 100 : 0,
        targetDate: goal.target_date,
        monthly: money(goal.monthly_contribution),
        isPrivate: goal.is_private === true,
      };
    })
    .sort((a, b) => b.pct - a.pct || a.title.localeCompare(b.title));
  const closest = goalRows[0];
  const goalsHeadline = closest
    ? `${closest.title} is ${Math.round(closest.pct)}% of the way there.`
    : 'No active goals yet.';

  const detailBuckets = new Map<string, StoryCategory[]>();
  for (const category of categories) {
    if (category.kind === 'transfer') continue;
    const group = displayGroup(category);
    const list = detailBuckets.get(group) ?? [];
    list.push(category);
    detailBuckets.set(group, list);
  }
  const detailGroups = [...detailBuckets.keys()].sort(compareGroups).map((group) => {
    const lines = (detailBuckets.get(group) ?? [])
      .sort(byGroupSort)
      .map((category) => {
        const figure = figures.get(category.id) ?? { budget: 0, actual: 0 };
        return {
          id: category.id,
          name: category.name,
          budget: figure.budget,
          actual: figure.actual,
          remaining: figure.budget - figure.actual,
          kind: category.kind || 'spending',
        };
      })
      .filter((line) => line.budget !== 0 || line.actual !== 0 || isProfitShare(line.name));
    const budget = lines.reduce((sum, line) => sum + line.budget, 0);
    const actual = lines.reduce((sum, line) => sum + line.actual, 0);
    return { group, budget, actual, remaining: budget - actual, lines };
  }).filter((group) => group.lines.length > 0);

  const dividendFootnote = input.entity !== 'all'
    ? null
    : input.showDividends
      ? 'Showing dividends that move from Frameworks to Mike. In the All view the company outflow and the personal income cancel out.'
      : 'Dividends that move from Frameworks to Mike are hidden because the company outflow and the personal income cancel out.';

  const debtCards = debts.map((debt) => {
    const payment = paymentForDebt(debt.planned_payment, debt.min_payment);
    const when = payoffText(debt, asOfMonth);
    return {
      id: debt.id,
      name: debt.name,
      lender: debt.lender,
      balance: money(debt.balance),
      apr: money(debt.apr),
      paymentLabel: payment == null ? 'No payment set' : `${money(debt.planned_payment) > 0 ? 'Planned' : 'Minimum'} ${formatCurrencyDecimal(payment)}`,
      payoffText: when.startsWith('20') || when.startsWith('19') ? formatPayoffMonth(when) : when,
    };
  });

  return {
    showPersonalChapters: personal,
    dividendFootnote,
    month: {
      headline: monthHeadline(budgetedOut, spent, input.month, input.today),
      empty: budgetedOut === 0 && spent === 0 && moneyIn === 0 && !hasDaily,
      moneyIn,
      budgetedOut,
      spent,
      left,
      pace: expectedPace(budgetedOut, input.month, input.today),
      series,
      hasDaily,
      paceNote,
    },
    upcoming: {
      headline: upcomingHeadline,
      empty: upcomingList.length === 0,
      opening,
      note: opening === 0 && input.entity !== 'personal' && input.entity !== 'all' ? BUSINESS_CHEQUING_NOTE : CHEQUING_NOTE,
      days,
      list: upcomingList,
    },
    groups: {
      headline: groupRows.length === 0 && stackKeys.length > 0
        ? 'Nothing is planned or spent this month. Earlier months are below.'
        : groupsHeadline,
      empty: groupRows.length === 0 && stackKeys.length === 0,
      rows: groupRows,
      donutEmpty,
      historyEmpty,
      stacked,
      stackKeys,
    },
    moneyIn: {
      headline: incomeHeadline,
      empty: moneyRows.length === 0 && reimbursements.length === 0,
      rows: moneyRows,
      reimbursements,
    },
    savings: personal
      ? {
          headline: savingsHeadline(sweptActual, sweptBudget, mikeLeft, melissaLeft),
          empty: savingsEmpty,
          sweptBudget,
          sweptActual,
          mikeLeft,
          melissaLeft,
          sweeps,
          decisions,
          allowances: allowanceRows,
          trend,
          shortBalance: trend.length ? trend[trend.length - 1].balance : null,
          mike: mikeSeries.map((point) => point.balance),
          melissa: melissaSeries.map((point) => point.balance),
          mikeBalance: mikeSeries.length ? mikeSeries[mikeSeries.length - 1].balance : null,
          melissaBalance: melissaSeries.length ? melissaSeries[melissaSeries.length - 1].balance : null,
        }
      : null,
    debt: {
      headline: debtHeadlineFor(spotlight, debts, openDebts, asOfMonth),
      empty: debts.length === 0,
      historyEmpty: withHistory.size === 0 ? 'No balance history yet.' : null,
      debts: debtCards,
      series: withHistory.size === 0 ? [] : debtSeries,
    },
    netWorth: personal
      ? {
          headline: netHeadline,
          empty: netSeries.every((point) => point.recorded == null && point.estimate == null),
          series: netSeries,
          latestMonth: latestNet?.month ?? null,
          items: latestNet?.items ?? [],
        }
      : null,
    goals: personal
      ? { headline: goalsHeadline, empty: goalRows.length === 0, rows: goalRows }
      : null,
    details: { empty: detailGroups.length === 0, groups: detailGroups },
  };
}

function formatPayoffMonth(monthStart: string): string {
  const [year, month] = monthStart.split('-').map(Number);
  return new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, (month || 1) - 1, 1)),
  );
}

function debtHeadlineFor(
  spotlight: StoryDebt | undefined,
  debts: StoryDebt[],
  openDebts: StoryDebt[],
  asOfMonth: string,
): string {
  if (debts.length === 0) return 'No active debts in this view.';
  if (openDebts.length === 0) return 'Every debt in this view is paid off.';
  if (!spotlight) return 'No active debts in this view.';
  const when = payoffText(spotlight, asOfMonth);
  const rate = `${money(spotlight.apr).toFixed(2)}%`;
  const balance = formatCurrency(money(spotlight.balance));
  if (when.startsWith('20') || when.startsWith('19')) {
    return `${spotlight.name} is ${balance} at ${rate}, on track to be paid off by ${formatPayoffMonth(when)}.`;
  }
  if (when === 'Payment does not cover interest') {
    return `${spotlight.name} is ${balance} at ${rate}. The payment does not cover interest yet.`;
  }
  return `${spotlight.name} is ${balance} at ${rate}. ${when}.`;
}
