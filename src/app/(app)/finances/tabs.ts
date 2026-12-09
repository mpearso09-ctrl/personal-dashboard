export const FINANCE_TABS = [
  'Overview',
  'Income',
  'Budget',
  'Cash Flow',
  'Reimbursements',
  'Net Worth',
  'Reports',
] as const;

export type FinanceTab = (typeof FINANCE_TABS)[number];

export function financeTabHref(tab: FinanceTab): string {
  return `/finances?tab=${encodeURIComponent(tab)}`;
}

export function isFinanceTab(value: string | null): value is FinanceTab {
  return !!value && (FINANCE_TABS as readonly string[]).includes(value);
}
