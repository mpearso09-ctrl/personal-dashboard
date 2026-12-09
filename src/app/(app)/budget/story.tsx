'use client';

import { useId } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { groupColor } from '@/lib/budget';
import { ALLOWANCE_NOTE, SHORT_SAVINGS_NOTE, type BudgetStory } from '@/lib/budget-story';
import type { ReimbursementDraft, ReimbursementEntity } from '@/lib/reimbursements';
import { cn, formatCurrencyDecimal } from '@/lib/utils';
import { ReimbursementForm } from './reimbursement-form';

export type ReimbursementEditing = {
  defaultDate: string;
  defaultEntity: ReimbursementEntity;
  busy: boolean;
  error: string | null;
  onSave: (draft: ReimbursementDraft, id: string | null) => Promise<string | null>;
  onArchive: (id: string) => Promise<string | null>;
};

const tooltipStyle = {
  contentStyle: { backgroundColor: '#18181b', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' },
  labelStyle: { color: '#e4e4e7' },
};

const DEBT_COLORS = ['#f87171', '#fb923c', '#fbbf24', '#a78bfa', '#60a5fa', '#2dd4bf', '#f472b6', '#818cf8'];

function moneyTip(value: unknown, name: unknown): [string, string] {
  const amount = Array.isArray(value) ? Number(value[0]) : Number(value ?? 0);
  return [formatCurrencyDecimal(Number.isFinite(amount) ? amount : 0), String(name ?? '')];
}

function compactMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}$${Math.round(abs / 1000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

function calendarLabel(ymd: string, withMonth = true): string {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Intl.DateTimeFormat('en-CA', {
    month: withMonth ? 'short' : undefined,
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, (month || 1) - 1, day || 1)));
}

function monthLabel(ym: string): string {
  const [year, month] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat('en-CA', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, (month || 1) - 1, 1)),
  );
}

function Chapter({
  eyebrow,
  title,
  headline,
  children,
}: {
  eyebrow: string;
  title: string;
  headline: string;
  children?: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{eyebrow}</p>
        <h2 id={titleId} className="mt-1 text-lg font-semibold text-white">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-300">{headline}</p>
      </div>
      {children}
    </section>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-relaxed text-zinc-500">{children}</p>;
}

function Hero({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl bg-zinc-800/80 px-4 py-3 min-w-0">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className={cn('text-2xl font-semibold tracking-tight text-white mt-1', tone === 'good' && 'text-emerald-400', tone === 'bad' && 'text-red-400')}>
        {value}
      </div>
      <div className="text-xs text-zinc-500 mt-1">{hint}</div>
    </div>
  );
}

function PaceGauge({ spent, pace, budget }: { spent: number; pace: number; budget: number }) {
  const cap = Math.max(budget, spent, pace, 1);
  const spentPct = Math.min(Math.max(spent, 0) / cap, 1);
  const pacePct = Math.min(Math.max(pace, 0) / cap, 1);
  const radius = 52;
  const length = Math.PI * radius;
  const angle = Math.PI * (1 - pacePct);
  const round = (value: number) => value.toFixed(2);
  const x1 = round(70 + Math.cos(angle) * (radius - 14));
  const y1 = round(68 - Math.sin(angle) * (radius - 14));
  const x2 = round(70 + Math.cos(angle) * (radius + 8));
  const y2 = round(68 - Math.sin(angle) * (radius + 8));
  return (
    <svg viewBox="0 0 140 86" className="w-full max-w-[220px]" role="img" aria-label={`Spent ${formatCurrencyDecimal(spent)}. Today's pace is ${formatCurrencyDecimal(pace)}. Budget is ${formatCurrencyDecimal(budget)}. The mark is today's pace.`}>
      <path d="M 18 68 A 52 52 0 0 1 122 68" fill="none" stroke="#3f3f46" strokeWidth="10" strokeLinecap="round" />
      <path
        d="M 18 68 A 52 52 0 0 1 122 68"
        fill="none"
        stroke={spent > pace ? '#fbbf24' : '#34d399'}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${round(length * spentPct)} ${round(length)}`}
      />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fafafa" strokeWidth="2" />
      <text x="70" y="64" textAnchor="middle" fill="#fafafa" fontSize="13" fontWeight="600">{compactMoney(spent)}</text>
      <text x="70" y="80" textAnchor="middle" fill="#a1a1aa" fontSize="9">spent · mark is pace</text>
    </svg>
  );
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 96;
  const height = 28;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 2) - 1;
      return `${x},${y}`;
    })
    .join(' ');
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={label} className="shrink-0"><polyline fill="none" stroke="#60a5fa" strokeWidth="2" points={points} /></svg>;
}

function MonthChapter({ story }: { story: BudgetStory }) {
  const month = story.month;
  if (month.empty) return <Chapter eyebrow="1 · This month" title="This month so far" headline={month.headline} />;
  const data = month.series.map((point) => ({
    day: String(point.day),
    Ideal: point.ideal,
    Spent: point.actual,
    Projection: point.projected,
  }));
  return (
    <Chapter eyebrow="1 · This month" title="This month so far" headline={month.headline}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Hero label="Money in" value={formatCurrencyDecimal(month.moneyIn)} hint="Received so far" />
        <Hero label="Budgeted out" value={formatCurrencyDecimal(month.budgetedOut)} hint="Plan for the month" />
        <Hero
          label="Left"
          value={formatCurrencyDecimal(month.left)}
          hint={month.left >= 0 ? 'Still in the budget' : 'Over the budget'}
          tone={month.left >= 0 ? 'good' : 'bad'}
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4 items-center">
        <PaceGauge spent={month.spent} pace={month.pace} budget={month.budgetedOut} />
        <div className="h-56 w-full min-w-0" aria-label="Cumulative spending against the straight-line plan, with a dotted projection to month end">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="day" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} />
              <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={48} />
              <Tooltip {...tooltipStyle} formatter={moneyTip} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
              <Line type="linear" dataKey="Ideal" stroke="#71717a" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="Spent" stroke="#34d399" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
              <Line type="linear" dataKey="Projection" stroke="#fbbf24" strokeDasharray="4 4" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      {month.paceNote ? <Note>{month.paceNote}</Note> : null}
    </Chapter>
  );
}

function UpcomingChapter({ story }: { story: BudgetStory }) {
  const upcoming = story.upcoming;
  if (upcoming.empty) return <Chapter eyebrow="2 · Next 14 days" title="What's coming up" headline={upcoming.headline} />;
  const data = upcoming.days.map((day) => ({
    label: calendarLabel(day.date, false),
    Income: day.income,
    Bills: -day.bills,
    Balance: day.balance,
  }));
  return (
    <Chapter eyebrow="2 · Next 14 days" title="What's coming up" headline={upcoming.headline}>
      <div className="h-64 w-full min-w-0" aria-label="Income up, bills down, and a running balance from personal chequing">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#27272a" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} />
            <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={48} />
            <Tooltip {...tooltipStyle} formatter={moneyTip} />
            <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
            <Bar dataKey="Income" fill="#34d399" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="Bills" fill="#f87171" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Line type="monotone" dataKey="Balance" stroke="#60a5fa" strokeWidth={2} dot={false} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Note>{upcoming.note} Starting balance {formatCurrencyDecimal(upcoming.opening)}.</Note>
      <ul className="space-y-2">
        {upcoming.list.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-zinc-800 px-3 py-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{item.name}</div>
              <div className="text-xs text-zinc-500">
                {calendarLabel(item.date)} · {item.cadence}
                {item.autopay ? ' · Autopay' : ''}
              </div>
            </div>
            <span className={cn('text-sm font-semibold shrink-0', item.direction === 'in' ? 'text-emerald-400' : 'text-zinc-100')}>
              {item.direction === 'in' ? '+' : '−'}
              {formatCurrencyDecimal(item.amount)}
            </span>
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

function GroupsChapter({ story }: { story: BudgetStory }) {
  const groups = story.groups;
  if (groups.empty) return <Chapter eyebrow="3 · Where it's going" title="Where it's going" headline={groups.headline} />;
  const donut = groups.rows.filter((row) => row.spent > 0).map((row) => ({ name: row.group, value: row.spent, fill: groupColor(row.group) }));
  const stacked = groups.stacked.map((row) => ({
    label: row.label,
    ...Object.fromEntries(groups.stackKeys.map((key) => [key, row.values[key] ?? 0])),
  }));
  return (
    <Chapter eyebrow="3 · Where it's going" title="Where it's going" headline={groups.headline}>
      {groups.rows.length === 0 ? (
        <Note>No group totals for this month.</Note>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="w-full min-w-0" style={{ height: Math.max(220, groups.rows.length * 36) }} aria-label="Spending by group against budget">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={groups.rows} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                <XAxis type="number" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} />
                <YAxis type="category" dataKey="group" width={118} tick={{ fill: '#e4e4e7', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} formatter={moneyTip} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
                <Bar dataKey="spent" name="Spent" fill="#fb923c" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                <Bar dataKey="budget" name="Budget" fill="#3f3f46" radius={[0, 3, 3, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {groups.donutEmpty ? (
            <p className="text-sm text-zinc-400 self-center">{groups.donutEmpty}</p>
          ) : (
            <div className="h-64 w-full min-w-0" aria-label="Share of spending by group">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie data={donut} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} isAnimationActive={false}>
                    {donut.map((slice) => <Cell key={slice.name} fill={slice.fill} />)}
                  </Pie>
                  <Tooltip {...tooltipStyle} formatter={moneyTip} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
      {groups.historyEmpty ? (
        <p className="text-sm text-zinc-400">{groups.historyEmpty}</p>
      ) : (
        <div className="h-64 w-full min-w-0" aria-label="Twelve month spending stacked by group">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={stacked} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} interval={0} angle={-40} height={48} textAnchor="end" />
              <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={48} />
              <Tooltip {...tooltipStyle} formatter={moneyTip} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#a1a1aa' }} />
              {groups.stackKeys.map((key) => (
                <Bar key={key} dataKey={key} stackId="spend" fill={groupColor(key)} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Chapter>
  );
}

function MoneyInChapter({ story, editing }: { story: BudgetStory; editing: ReimbursementEditing | null }) {
  const money = story.moneyIn;
  const editorRows = money.reimbursements.flatMap((bucket) => bucket.items);
  return (
    <Chapter eyebrow="4 · Money in" title="Money in" headline={money.headline}>
      {money.rows.length > 0 ? <ul className="space-y-3">
        {money.rows.map((row) => {
          const width = row.expected > 0 ? Math.min((row.received / row.expected) * 100, 100) : row.received > 0 ? 100 : 0;
          return (
            <li key={row.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium text-white truncate">{row.name}</span>
                <span className="text-sm text-zinc-200 shrink-0">{formatCurrencyDecimal(row.received)} / {formatCurrencyDecimal(row.expected)}</span>
              </div>
              {row.note ? <p className="text-xs text-amber-300/90 mt-0.5">{row.note}</p> : null}
              <div className="mt-1 h-2 rounded-full bg-zinc-700">
                <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${width}%` }} />
              </div>
            </li>
          );
        })}
      </ul> : null}
      {money.reimbursements.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Reimbursements</h3>
          {money.reimbursements.map((bucket) => (
            <div key={bucket.key} className="rounded-lg bg-zinc-800 px-3 py-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium text-white">{bucket.label}</span>
                <span className="text-xs text-zinc-400">{formatCurrencyDecimal(bucket.received)} paid of {formatCurrencyDecimal(bucket.expected)}</span>
              </div>
              <ul className="mt-2 space-y-1">
                {bucket.items.map((item) => (
                  <li key={item.id} className="text-xs text-zinc-300">
                    <span className="text-zinc-100">{item.reason}</span>
                    {' · '}
                    {formatCurrencyDecimal(item.amount)}
                    {item.paid ? ' · paid' : ' · outstanding'}
                    {item.charge ? ` · original charge ${item.charge}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {editing ? (
        <ReimbursementForm
          key={`${editing.defaultDate}-${editing.defaultEntity}`}
          rows={editorRows}
          defaultDate={editing.defaultDate}
          defaultEntity={editing.defaultEntity}
          busy={editing.busy}
          error={editing.error}
          onSave={editing.onSave}
          onArchive={editing.onArchive}
        />
      ) : null}
      <Link href="/finances?tab=Income" className="inline-flex items-center text-sm text-blue-400 underline min-h-[44px]">Open the Income tab</Link>
    </Chapter>
  );
}

function meterWidth(spent: number, budget: number): number {
  if (budget > 0) return Math.min(Math.max(spent, 0) / budget, 1) * 100;
  return spent > 0 ? 100 : 0;
}

function PlanMeter({ label, spent, budget, hint }: { label: string; spent: number; budget: number; hint: string }) {
  const width = meterWidth(spent, budget);
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-white truncate">{label}</span>
        <span className="text-sm text-zinc-200 shrink-0">{formatCurrencyDecimal(spent)} / {formatCurrencyDecimal(budget)}</span>
      </div>
      <div
        className="mt-1 h-2 rounded-full bg-zinc-700"
        role="progressbar"
        aria-valuenow={Math.max(spent, 0)}
        aria-valuemin={0}
        aria-valuemax={Math.max(budget, 0)}
        aria-label={`${label}: ${hint}`}
      >
        <div className={cn('h-2 rounded-full', spent > budget ? 'bg-red-500' : 'bg-emerald-500')} style={{ width: `${width}%` }} />
      </div>
      <p className="mt-1 text-xs text-zinc-500">{hint}</p>
    </li>
  );
}

function SavingsChapter({ story }: { story: BudgetStory }) {
  const savings = story.savings;
  if (!savings) return null;
  if (savings.empty) return <Chapter eyebrow="5 · Savings & allowances" title="Savings & allowances" headline={savings.headline} />;
  return (
    <Chapter eyebrow="5 · Savings & allowances" title="Savings & allowances" headline={savings.headline}>
      <div>
        <h3 className="text-sm font-semibold text-white">Swept to 0870</h3>
        {savings.sweeps.length > 0 ? (
          <ul className="mt-2 space-y-3">
            {savings.sweeps.map((line) => (
              <PlanMeter
                key={line.id}
                label={line.name}
                spent={line.spent}
                budget={line.budget}
                hint={`${formatCurrencyDecimal(line.left)} left of the plan`}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-zinc-400">No Short Savings line this month.</p>
        )}
        <div className="mt-2"><Note>{SHORT_SAVINGS_NOTE}</Note></div>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white">Spending from Short Savings</h3>
        {savings.decisions.length > 0 ? (
          <ul className="mt-2 space-y-3" aria-label="Spending from Short Savings against budget">
            {savings.decisions.map((line) => (
              <PlanMeter
                key={line.id}
                label={line.name}
                spent={line.spent}
                budget={line.budget}
                hint={`${formatCurrencyDecimal(line.left)} left`}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-zinc-400">No spending from Short Savings this month.</p>
        )}
      </div>
      {savings.trend.length > 1 ? (
        <div>
          <h3 className="text-sm font-semibold text-white mb-2">Short Savings 0870{savings.shortBalance != null ? ` · ${formatCurrencyDecimal(savings.shortBalance)}` : ''}</h3>
          <div className="h-48 w-full min-w-0" aria-label="Short Savings 0870 balance trend">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={savings.trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} tickFormatter={(value) => calendarLabel(String(value))} minTickGap={24} />
                <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={48} />
                <Tooltip {...tooltipStyle} formatter={moneyTip} labelFormatter={(label) => calendarLabel(String(label))} />
                <Line type="monotone" dataKey="balance" name="0870" stroke="#4ade80" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <p className="text-sm text-zinc-400">No 0870 balance history yet.</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-zinc-800 px-3 py-2">
          <div>
            <div className="text-sm text-white">Mike · 6050</div>
            <div className="text-xs text-zinc-500">{savings.mikeBalance == null ? 'No balance yet' : formatCurrencyDecimal(savings.mikeBalance)}</div>
          </div>
          <Sparkline values={savings.mike} label="Mike 6050 balance trend" />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-zinc-800 px-3 py-2">
          <div>
            <div className="text-sm text-white">Melissa · 5879</div>
            <div className="text-xs text-zinc-500">{savings.melissaBalance == null ? 'No balance yet' : formatCurrencyDecimal(savings.melissaBalance)}</div>
          </div>
          <Sparkline values={savings.melissa} label="Melissa 5879 balance trend" />
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white">Allowances</h3>
        {savings.allowances.length > 0 ? (
          <ul className="mt-2 space-y-3" aria-label="Allowance spending against budget">
            {savings.allowances.map((line) => (
              <PlanMeter
                key={line.id}
                label={line.name}
                spent={line.spent}
                budget={line.budget}
                hint={`${formatCurrencyDecimal(line.left)} left`}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-zinc-400">No allowance lines this month.</p>
        )}
        <div className="mt-2"><Note>{ALLOWANCE_NOTE}</Note></div>
      </div>
    </Chapter>
  );
}

function DebtChapter({ story }: { story: BudgetStory }) {
  const debt = story.debt;
  if (debt.empty) return <Chapter eyebrow="6 · Debt" title="Debt going down" headline={debt.headline} />;
  const chartDebts = debt.debts.filter((item) => debt.series.some((point) => point.values[item.id] != null));
  const data = debt.series.map((point) => ({
    label: monthLabel(point.month),
    ...Object.fromEntries(chartDebts.map((item) => [item.id, point.values[item.id] ?? undefined])),
  }));
  return (
    <Chapter eyebrow="6 · Debt" title="Debt going down" headline={debt.headline}>
      {debt.historyEmpty ? (
        <p className="text-sm text-zinc-400">{debt.historyEmpty}</p>
      ) : (
        <div className="h-56 w-full min-w-0" aria-label="Debt balances over time. Missing months are gaps.">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} minTickGap={12} />
              <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={48} />
              <Tooltip {...tooltipStyle} formatter={moneyTip} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
              {chartDebts.map((item, index) => (
                <Line key={item.id} type="monotone" dataKey={item.id} name={item.name} stroke={DEBT_COLORS[index % DEBT_COLORS.length]} strokeWidth={2} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <ul className="space-y-2">
        {debt.debts.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-3 rounded-lg bg-zinc-800 px-3 py-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{item.name}</div>
              <div className="text-xs text-zinc-500">
                {item.lender ? `${item.lender} · ` : ''}
                {item.apr.toFixed(2)}% · {item.paymentLabel}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-semibold text-white">{formatCurrencyDecimal(item.balance)}</div>
              <div className="text-xs text-zinc-400">{item.payoffText}</div>
            </div>
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

function NetWorthChapter({ story }: { story: BudgetStory }) {
  const net = story.netWorth;
  if (!net) return null;
  if (net.empty) return <Chapter eyebrow="7 · Net worth" title="Net worth" headline={net.headline} />;
  const data = net.series.map((point) => ({
    label: monthLabel(point.month),
    Recorded: point.recorded ?? undefined,
    Estimate: point.estimate ?? undefined,
  }));
  return (
    <Chapter eyebrow="7 · Net worth" title="Net worth" headline={net.headline}>
      <div className="h-64 w-full min-w-0" aria-label="Monthly net worth. Estimates are a separate dashed line. Missing months are gaps.">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#27272a" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#a1a1aa', fontSize: 10 }} axisLine={{ stroke: '#3f3f46' }} tickLine={false} minTickGap={12} />
            <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(value) => compactMoney(Number(value))} width={52} />
            <Tooltip {...tooltipStyle} formatter={moneyTip} />
            <Legend wrapperStyle={{ fontSize: 12, color: '#a1a1aa' }} />
            <Line type="monotone" dataKey="Recorded" stroke="#3b82f6" strokeWidth={2} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="Estimate" stroke="#a1a1aa" strokeDasharray="5 5" strokeWidth={2} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {net.items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Latest month net worth items for {net.latestMonth}</caption>
            <thead>
              <tr className="text-left text-xs text-zinc-500">
                <th scope="col" className="font-medium py-1 pr-3">Name</th>
                <th scope="col" className="font-medium py-1 text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {net.items.map((item) => (
                <tr key={item.id} className="border-t border-zinc-800">
                  <th scope="row" className="py-2 pr-3 text-left font-normal text-white">
                    {item.name}
                    {item.isEstimate ? <span className="ml-2 text-xs font-medium text-amber-300">Estimate</span> : null}
                  </th>
                  <td className="py-2 text-right text-zinc-200 whitespace-nowrap">{formatCurrencyDecimal(item.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <Note>To change a value, tell the Accountant.</Note>
      <Note>Taken from the curated net worth entries. Account balances are not added on top, and business accounts stay out of the personal total.</Note>
    </Chapter>
  );
}

function GoalsChapter({ story }: { story: BudgetStory }) {
  const goals = story.goals;
  if (!goals) return null;
  if (goals.empty) return <Chapter eyebrow="8 · Goals" title="Goals" headline={goals.headline} />;
  return (
    <Chapter eyebrow="8 · Goals" title="Goals" headline={goals.headline}>
      <ul className="space-y-3">
        {goals.rows.map((goal) => (
          <li key={goal.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-white truncate">
                {goal.title}
                {goal.isPrivate ? <span className="ml-2 text-xs font-normal text-zinc-500">Private</span> : null}
              </span>
              <span className="text-sm text-zinc-300 shrink-0">{formatCurrencyDecimal(goal.current)} / {formatCurrencyDecimal(goal.target)}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-zinc-700">
              <div className="h-2 rounded-full bg-blue-500" style={{ width: `${Math.min(goal.pct, 100)}%` }} />
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              {goal.targetDate ? `Target ${calendarLabel(goal.targetDate)}` : 'No target date'}
              {goal.monthly > 0 ? ` · ${formatCurrencyDecimal(goal.monthly)}/mo` : ''}
            </div>
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

function DetailsChapter({ story }: { story: BudgetStory }) {
  const details = story.details;
  return (
    <details className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 sm:p-5">
      <summary className="cursor-pointer text-lg font-semibold text-white min-h-[44px] flex items-center">
        9 · Details
      </summary>
      {details.empty ? (
        <p className="mt-3 text-sm text-zinc-400">No budget lines in this view.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {details.groups.map((group) => (
            <div key={group.group}>
              <div className="flex items-baseline justify-between gap-3 border-b border-zinc-800 pb-1">
                <h3 className="text-sm font-semibold text-white">{group.group}</h3>
                <span className="text-xs text-zinc-400">
                  {formatCurrencyDecimal(group.actual)} of {formatCurrencyDecimal(group.budget)} · left {formatCurrencyDecimal(group.remaining)}
                </span>
              </div>
              <ul className="divide-y divide-zinc-800">
                {group.lines.map((line) => (
                  <li key={line.id} className="py-2 sm:grid sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] sm:gap-3 sm:items-baseline">
                    <div className="text-sm text-white truncate">{line.name}</div>
                    <div className="mt-1 sm:mt-0 grid grid-cols-3 gap-2 sm:contents text-xs sm:text-sm">
                      <span className="text-zinc-300"><span className="sm:hidden text-zinc-500">Budget </span>{formatCurrencyDecimal(line.budget)}</span>
                      <span className="text-zinc-300"><span className="sm:hidden text-zinc-500">Actual </span>{formatCurrencyDecimal(line.actual)}</span>
                      <span className={line.remaining < 0 ? 'text-red-400' : 'text-emerald-400'}>
                        <span className="sm:hidden text-zinc-500">Left </span>{formatCurrencyDecimal(line.remaining)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <Note>{SHORT_SAVINGS_NOTE} {ALLOWANCE_NOTE}</Note>
        </div>
      )}
    </details>
  );
}

export function BudgetStoryView({ story, reimbursementEditing = null }: { story: BudgetStory; reimbursementEditing?: ReimbursementEditing | null }) {
  return (
    <div className="space-y-4">
      <MonthChapter story={story} />
      <UpcomingChapter story={story} />
      <GroupsChapter story={story} />
      <MoneyInChapter story={story} editing={reimbursementEditing} />
      {story.showPersonalChapters ? <SavingsChapter story={story} /> : null}
      <DebtChapter story={story} />
      {story.showPersonalChapters ? <NetWorthChapter story={story} /> : null}
      {story.showPersonalChapters ? <GoalsChapter story={story} /> : null}
      <DetailsChapter story={story} />
    </div>
  );
}
