import { redirect } from 'next/navigation';
import { budgetPageRedirect } from '@/lib/finance-accounts';

export default async function BudgetRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.append(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    }
  }
  redirect(budgetPageRedirect(query.toString()));
}
