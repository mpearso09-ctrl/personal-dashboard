export type Posting = {
  txn_date: string;
  amount: number;
  category_id: string | null;
  entity: string | null;
  currency: string;
};
export type Category = {
  id: string;
  name: string;
  kind: string | null;
  entity: string | null;
  status: string;
};
export type Plan = {
  month: string;
  category_id: string;
  budget_amount: number | null;
  actual_amount: number | null;
  entity: string;
};
export function cashFlow(
  postings: Posting[],
  categories: Category[],
  plans: Plan[],
  month: string,
  entity: string,
  currency: string,
) {
  const match = (s: string | null) =>
    entity === 'all' || (s || 'personal') === entity;
  const rows = postings.filter(
    (t) =>
      t.txn_date.startsWith(month) &&
      match(t.entity) &&
      t.currency === currency,
  );
  const totals = new Map<string, number>();
  const daily = new Map<string, number>();
  let incoming = 0,
    outgoing = 0;
  for (const r of rows) {
    const amount = Number(r.amount);
    if (amount < 0) incoming -= amount;
    else outgoing += amount;
    const key = r.category_id || 'unknown';
    totals.set(key, (totals.get(key) || 0) + amount);
    daily.set(r.txn_date, (daily.get(r.txn_date) || 0) - amount);
  }
  const targets = new Map(
    plans
      .filter(
        (p) =>
          p.month.startsWith(month) && match(p.entity) && currency === 'CAD',
      )
      .map((p) => [p.category_id, p]),
  );
  const groups = [...new Set([...totals.keys(), ...targets.keys()])]
    .map((id) => {
      const cat = categories.find((x) => x.id === id),
        plan = targets.get(id);
      return {
        id,
        name: cat?.name || 'Uncategorised',
        kind: cat?.kind || 'spending',
        amount: totals.get(id) ?? null,
        budget: plan?.budget_amount ?? null,
        actual: totals.get(id) ?? plan?.actual_amount ?? null,
      };
    })
    .sort((a, b) => Math.abs(b.amount || 0) - Math.abs(a.amount || 0));
  const spend = groups.filter((g) =>
    ['spending', 'bill', 'subscription', 'debt'].includes(g.kind),
  );
  const target = spend.reduce((a, x) => a + Number(x.budget || 0), 0);
  const used = spend.reduce((a, x) => a + Number(x.actual || 0), 0);
  let sum = 0;
  const trend = [...daily.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, v]) => ({ day, net: (sum += v) }));
  return {
    incoming,
    outgoing,
    net: incoming - outgoing,
    groups,
    spend,
    used,
    target,
    count: rows.length,
    trend,
  };
}
export function moneyLabel(
  n: number | null | undefined,
  currency = 'CAD',
  decimals = 0,
) {
  return n == null
    ? '—'
    : n.toLocaleString('en-CA', {
        style: 'currency',
        currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
}
export function displayMonth(m: string) {
  return new Date(m.slice(0, 7) + '-01T12:00Z').toLocaleDateString('en-CA', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
