'use client';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Play,
  Pause,
  AudioLines,
  ChevronRight,
  Check,
  RefreshCw,
} from 'lucide-react';
import { neural } from '@/lib/pearson-brain';
import { createClient } from '@/lib/supabase-browser';
import type { readPortfolio } from '@/lib/pearson-data';
import type { snapshot } from '@/lib/command-data';
import {
  cashFlow,
  displayMonth,
  moneyLabel as money,
} from '@/lib/pearson-metrics';
import { shift } from '@/lib/command';
export type Data = Awaited<ReturnType<typeof snapshot>> & {
  extra: Awaited<ReturnType<typeof readPortfolio>>;
  voice: 'ready' | 'missing' | 'unknown';
};
export const menus: Record<string, string[]> = {
  Overview: ['Today', 'Briefing', 'Decisions', 'Connections', 'Approvals'],
  Brain: [
    'Neural map',
    'Knowledge',
    'Action items',
    'Calendar',
    'Sources',
    'Obsidian',
  ],
  Finance: [
    'Cash flow',
    'Budget',
    'Reimbursements',
    'Accounts',
    'Net worth',
    'Forecast',
    'Groceries',
  ],
  Fitness: [
    'Vitals',
    'Body',
    'Training',
    'Nutrition',
    'Drinks',
    'Recovery',
    'Progress',
  ],
  Insights: ['Work hours', 'Prompts', 'Bot savings', 'AI return'],
  Tasks: ['Priorities', 'Open', 'Done', 'Archived', 'Approvals'],
};
export const labelOf = (s: string) =>
  ['Cash flow', 'Vitals', 'Work hours', 'Priorities', 'Neural map'].includes(s)
    ? 'Overview'
    : s;
export const recordPath = (area: string, tab: string) =>
  area === 'Finance' && ['Budget', 'Reimbursements'].includes(tab)
    ? '/finance/' + tab.toLowerCase()
    : '/' +
      (area === 'Overview' ? 'dashboard' : area.toLowerCase()) +
      '?records=1';
export const extraTabs = Object.values(menus)
  .flat()
  .filter(
    (x) =>
      ![
        'Decisions',
        'Approvals',
        'Connections',
        'Training',
        'Forecast',
        'Groceries',
        'AI return',
        'Briefing',
      ].includes(x),
  );
const dateLabel = (day: string) =>
  new Date(day + 'T12:00Z').toLocaleDateString('en-CA', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
const nice = (n: number | null | undefined, u = '') =>
  n == null
    ? '—'
    : Number(n).toLocaleString('en-CA', { maximumFractionDigits: 1 }) + u;
const panelLink = (a: string, k: string) =>
  '/' +
  (a === 'Overview' ? 'dashboard' : a.toLowerCase()) +
  '?panel=' +
  encodeURIComponent(k);
export function BrainOrb({ source = 0 }: { source?: number }) {
  const el = useRef<HTMLCanvasElement>(null),
    angle = useRef(0.4),
    [pause, set] = useState(false);
  useEffect(() => {
    if (el.current)
      return neural(
        el.current,
        !pause && !matchMedia('(prefers-reduced-motion: reduce)').matches,
        source,
        angle,
      );
  }, [pause, source]);
  return (
    <div className="orb8">
      <canvas ref={el} aria-label="Drag to rotate the neural map" />
      <button
        aria-label={pause ? 'Rotate' : 'Pause rotation'}
        onClick={() => set(!pause)}
      >
        {pause ? <Play size={15} /> : <Pause size={15} />}
      </button>
    </div>
  );
}
function Spark({
  values,
  color = '#49ddff',
}: {
  values: number[];
  color?: string;
}) {
  const nums = values.filter(Number.isFinite);
  if (nums.length < 2)
    return <small>{nums.length ? 'One reading' : 'No series'}</small>;
  const lo = Math.min(...nums),
    delta = Math.max(...nums) - lo;
  const d = nums
    .map(
      (x, i) =>
        (i ? 'L' : 'M') +
        (i * 240) / (nums.length - 1) +
        ' ' +
        (delta ? 55 - (49 * (x - lo)) / delta : 31),
    )
    .join(' ');
  return (
    <svg
      className="spark8"
      viewBox="0 0 240 64"
      preserveAspectRatio="none"
      aria-label={'Range ' + nice(lo) + ' to ' + nice(lo + delta)}
    >
      <path d={d + ' L240 64 H0Z'} fill={color} opacity=".09" />
      <path
        d={d}
        stroke={color}
        fill="none"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function Card({
  title,
  children,
  cls = '',
}: {
  title: string;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <article className={'card8 ' + cls}>
      <h3>{title}</h3>
      {children}
    </article>
  );
}
function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="row8">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
function Meter({ ratio }: { ratio: number }) {
  return (
    <div className="meter8">
      <i
        style={{
          width: Math.max(0, Math.min(100, 100 * ratio)) + '%',
          background: ratio > 1 ? '#ffad62' : undefined,
        }}
      />
    </div>
  );
}
function Metric({
  label,
  v,
  foot,
  url,
  values,
  tint,
}: {
  label: string;
  v: string;
  foot: string;
  url: string;
  values?: number[];
  tint?: string;
}) {
  return (
    <Link className="tile8" href={url}>
      <h3>
        {label}
        <ArrowUpRight size={16} />
      </h3>
      <strong>{v}</strong>
      <small>{foot}</small>
      {values && <Spark values={values} color={tint} />}
    </Link>
  );
}
function Dial({
  n,
  total,
  label,
  unit = '',
}: {
  n: number | null;
  total?: number | null;
  label: string;
  unit?: string;
}) {
  const p = total && n != null ? Math.min(1, n / total) : 0;
  return (
    <div className="dial8">
      <svg viewBox="0 0 140 140">
        <circle cx="70" cy="70" r="63" stroke="#357092" strokeDasharray="1 4" />
        <circle cx="70" cy="70" r="55" stroke="#123349" />
        <circle
          cx="70"
          cy="70"
          r="55"
          pathLength="100"
          strokeDasharray={p * 100 + ' 100'}
          stroke="#56eaff"
          strokeLinecap="round"
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div>
        <b>{nice(n, unit)}</b>
        <small>{label}</small>
      </div>
    </div>
  );
}
function Flow({
  groups,
  income,
  out,
  unit,
}: {
  groups: ReturnType<typeof cashFlow>['groups'];
  income: number;
  out: number;
  unit: string;
}) {
  const [pick, set] = useState('');
  const flows = groups.filter((x) => x.amount !== null && x.amount !== 0);
  function side(sign: number) {
    const rows = flows.filter((x) => sign * Number(x.amount) > 0);
    const sum = rows.reduce((a, b) => a + Math.abs(Number(b.amount)), 0);
    const data = rows
      .slice(0, 5)
      .map((x) => ({
        name: x.name,
        amount: Math.abs(Number(x.amount)),
        id: x.id,
      }));
    if (rows.length > 5)
      data.push({
        name: 'Other',
        amount: rows
          .slice(5)
          .reduce((s, x) => s + Math.abs(Number(x.amount)), 0),
        id: 'other' + sign,
      });
    let y = 100;
    return data.map((x, i) => {
      const right = sign > 0,
        a = right ? 366 : 158,
        b = right ? 518 : 308,
        thick = (x.amount / (sum || 1)) * 122,
        yy = y + thick / 2,
        other = 164 + (i - (data.length - 1) / 2) * 53;
      y += thick;
      const path =
        'M' +
        a +
        ' ' +
        (right ? yy : other) +
        ' C' +
        (a + 74) +
        ' ' +
        (right ? yy : other) +
        ' ' +
        (b - 74) +
        ' ' +
        (right ? other : yy) +
        ' ' +
        b +
        ' ' +
        (right ? other : yy);
      const color = (
        right
          ? ['#4bd6ff', '#ae9aff', '#508bff', '#ffaf77', '#73efc5', '#7994be']
          : ['#56ecc0', '#56dfff', '#82e5ed', '#68c1d8', '#4bbfa6', '#50add5']
      )[i];
      return (
        <g
          key={x.id}
          role="button"
          tabIndex={0}
          aria-label={x.name + ' ' + money(x.amount, unit)}
          style={{ cursor: 'pointer' }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              set(pick === x.id ? '' : x.id);
            }
          }}
          onClick={() => set(pick === x.id ? '' : x.id)}
          opacity={pick && pick !== x.id ? 0.22 : 1}
        >
          <title>
            {x.name + ' · ' + money(x.amount, unit, 2)}
          </title>
          <path
            d={path}
            stroke={color}
            strokeWidth={Math.max(3, Math.min(33, thick))}
            strokeOpacity=".34"
            fill="none"
          />
          <path
            className="stream8"
            d={path}
            stroke={color}
            strokeWidth="2"
            strokeDasharray="4 12"
            fill="none"
          />
          <text
            x={right ? 532 : 146}
            y={other - 2}
            textAnchor={right ? 'start' : 'end'}
            fill="#cee8f8"
            fontSize="13"
          >
            {x.name.length > 18 ? x.name.slice(0, 17) + '…' : x.name}
          </text>
          <text
            x={right ? 532 : 146}
            y={other + 15}
            textAnchor={right ? 'start' : 'end'}
            fill={color}
            fontSize="14"
          >
            {money(x.amount, unit)}
          </text>
        </g>
      );
    });
  }
  return (
    <>
      <div className="river8">
        <svg
          viewBox="0 0 685 328"
          aria-label="Net amounts by transaction category"
        >
          <rect
            x="308"
            y="95"
            width="58"
            height="133"
            rx="9"
            fill="#0e344b"
            stroke="#3accf8"
          />
          {side(-1)}
          {side(1)}
          <text
            x="337"
            y="166"
            fontSize="13"
            textAnchor="middle"
            fill="#83eeff"
          >
            {unit}
          </text>
        </svg>
      </div>
      <small>
        Choose a stream to isolate it. Refunds offset category spending.
        Transfers excluded.
      </small>
      <Row label="Total credits" value={money(income, unit, 2)} />
      <Row label="Total debits" value={money(out, unit, 2)} />
    </>
  );
}
export function usePanels(d: Data) {
  const e = d.extra;
  const [month, when] = useState(d.today.slice(0, 7)),
    [entity, scope] = useState('personal'),
    [unit, currency] = useState('CAD'),
    [checks, review] = useState(e.checks);
  const flow = cashFlow(e.postings, e.labels, e.plans, month, entity, unit);
  const pending = e.claims.filter((x) => !x.paid);
  const recent = e.history[0];
  const issues = [...d.errors, ...e.errors];
  const bottom = d.netHistory[0];
  const context = displayMonth(month) + ' · ' + entity + ' · ' + unit;
  const prompt = d.hasPrompts ? nice(d.totals.prompts) : 'Unknown';
  const notes: Record<string, string> = {
    Today:
      'Good ' +
      (Number(
        new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          hourCycle: 'h23',
          timeZone: 'America/Halifax',
        }),
      ) < 12
        ? 'morning'
        : 'day') +
      ', Mike. ' +
      (d.headline?.headline || 'Here is your daily review.'),
    'Cash flow': issues.includes('transactions')
      ? 'Transaction data unavailable.'
      : context +
        '. ' +
        (flow.count
          ? money(flow.incoming, unit, 2) +
            ' in. ' +
            money(flow.outgoing, unit, 2) +
            ' out. Net flow ' +
            money(flow.net, unit, 2) +
            '.'
          : 'No transactions recorded.'),
    Budget:
      context +
      '. ' +
      (flow.target
        ? 'Tracked spending is ' +
          money(flow.used, unit) +
          ' against a plan of ' +
          money(flow.target, unit) +
          '.'
        : 'No monthly target recorded.'),
    Reimbursements:
      pending.length +
      ' claims outstanding, totalling ' +
      money(pending.reduce((s, x) => s + Number(x.amount), 0)) +
      '.',
    Accounts:
      checks.length + ' of ' + e.accounts.length + ' accounts reviewed today.',
    'Net worth': d.net
      ? 'Last complete month, ' +
        displayMonth(d.net.month) +
        '. ' +
        money(d.net.value) +
        '.'
      : bottom
        ? bottom.count +
          ' of ' +
          d.assetCount +
          ' items reported for ' +
          displayMonth(bottom.month) +
          '. Net worth is incomplete.'
        : 'No complete net worth record.',
    Vitals: recent
      ? 'Latest entry, ' +
        dateLabel(recent.date) +
        '. Steps, ' +
        (recent.steps ?? 'unknown') +
        '. Resting heart rate, ' +
        (recent.resting_heart_rate ?? 'unknown') +
        '.'
      : 'No recent daily metrics.',
    Body:
      'Latest logged weight, ' +
      (e.history.find((x) => x.weight_lbs != null)?.weight_lbs ??
        'unavailable') +
      '.',
    Nutrition: recent
      ? 'On ' +
        dateLabel(recent.date) +
        ', calories, ' +
        (recent.calories_consumed ?? 'unknown') +
        '. Protein in grams, ' +
        (recent.protein_g ?? 'unknown') +
        '.'
      : 'Nutrition unavailable.',
    Drinks: 'Recorded wine, beer and spirits over the last 30 days.',
    Recovery:
      'Most recent recorded sleep in hours, ' +
      (e.history.find((x) => x.sleep_hours != null)?.sleep_hours ??
        'unavailable') +
      '.',
    Progress: 'Last thirty days, ' + e.history.length + ' daily records.',
    'Neural map': d.headline?.headline || 'No briefing recorded.',
    Knowledge: d.brain.length + ' active items.',
    'Action items':
      d.brain.filter((x) => x.due_by).length + ' open items with dates.',
    Calendar: e.calendar.length + ' recent calendar entries.',
    Sources: 'Source evidence from the latest reports.',
    Obsidian: 'Obsidian entries are shown when tagged in Brain.',
    'Work hours':
      'In the last thirty days, ' +
      nice(d.hours.ai / 60) +
      ' hours of AI-assisted work and ' +
      nice(d.hours.human / 60) +
      ' hours of human-only work.',
    Prompts: prompt + ' recorded prompts in the last 30 days.',
    'Bot savings':
      nice(d.botMinutes != null ? d.botMinutes / 60 : null) +
      ' estimated hours saved by bots.',
    Priorities:
      d.tasks.length +
      ' open tasks. ' +
      (d.tasks.length ? 'First up, ' + d.tasks[0].title : ''),
    Open: d.tasks.length + ' tasks open.',
    Done: 'Recently completed tasks.',
    Archived: 'Recently archived tasks.',
  };
  for (const [name, keys] of Object.entries({
    accounts: ['Accounts'],
    checks: ['Accounts'],
    claims: ['Reimbursements'],
    transactions: ['Cash flow', 'Budget'],
    labels: ['Cash flow', 'Budget'],
    plans: ['Budget'],
    activity: ['Work hours', 'Prompts'],
    tasks: ['Priorities', 'Open'],
    history: ['Nutrition', 'Drinks', 'Recovery', 'Vitals', 'Progress', 'Body'],
    assets: ['Net worth'],
    values: ['Net worth'],
    bots: ['Bot savings'],
  }))
    if (issues.includes(name))
      for (const k of keys)
        notes[k] = 'Data incomplete. Refresh before using this view.';
  return {
    notes,
    month,
    when,
    entity,
    scope,
    unit,
    currency,
    checks,
    review,
    flow,
    pending,
    recent,
    issues,
    context,
  };
}
export function Panels({
  d,
  tab,
  controls: c,
  go,
  play,
  body,
  refresh,
}: {
  d: Data;
  tab: string;
  controls: ReturnType<typeof usePanels>;
  go: (s: string) => void;
  play: () => void;
  body: ReactNode;
  refresh: () => void;
}) {
  const e = d.extra,
    {
      flow,
      month,
      when,
      entity,
      scope,
      unit,
      currency,
      checks,
      review,
      recent,
      issues,
    } = c;
  const [working, wait] = useState(false),
    [error, warn] = useState(''),
    [filter, search] = useState(''),
    [source, choose] = useState(0);
  async function toggle(id: string) {
    if (
      new Date().toLocaleDateString('en-CA', {
        timeZone: 'America/Halifax',
      }) !== d.today
    ) {
      refresh();
      return;
    }
    if (working) return;
    wait(true);
    warn('');
    try {
      const table = createClient().from('account_review_days'),
        done = checks.includes(id);
      const r = done
        ? await table
            .delete()
            .eq('user_id', e.uid)
            .eq('account_id', id)
            .eq('reviewed_on', d.today)
            .select('account_id')
        : await table.insert({ account_id: id }).select('account_id');
      if (r.error || !r.data?.length)
        warn('Review could not be saved. Refresh to check today’s status.');
      else review(done ? checks.filter((x) => x !== id) : [...checks, id]);
    } catch {
      warn('Connection interrupted. Refresh before retrying.');
    } finally {
      wait(false);
    }
  }
  async function task(id: string, done: boolean) {
    wait(true);
    warn('');
    try {
      const r = await createClient()
        .from('tasks')
        .update({ status: done ? 'done' : 'open' })
        .eq('id', id)
        .eq('user_id', e.uid)
        .eq('status', done ? 'open' : 'done')
        .select('id');
      if (r.error || !r.data?.length)
        warn('Task changed elsewhere. Refresh to check.');
      else refresh();
    } catch {
      warn('Unable to save task.');
    } finally {
      wait(false);
    }
  }
  const feedback = error ? <p role="alert">{error}</p> : null;
  const taskList = (
    items: { id: string; title: string; due_date: string | null }[],
    done = false,
    arch = false,
  ) => (
    <>
      {feedback}
      {items.length ? (
        items.map((x) => (
          <div className="task8" key={x.id}>
            {!arch && (
              <button
                disabled={working}
                aria-label={(done ? 'Reopen ' : 'Complete ') + x.title}
                onClick={() => task(x.id, !done)}
              >
                {done && <Check size={14} />}
              </button>
            )}
            <span>{x.title}</span>
            <small
              style={{
                color:
                  !done && !arch && x.due_date && x.due_date < d.today
                    ? '#ff9982'
                    : undefined,
              }}
            >
              {x.due_date ? dateLabel(x.due_date) : '—'}
            </small>
          </div>
        ))
      ) : (
        <p>No matching tasks.</p>
      )}
    </>
  );
  const reviews = (full: boolean) => (
    <Card title="Daily account review">
      {feedback}
      <Row label={d.today} value={checks.length + ' / ' + e.accounts.length} />
      <Meter ratio={checks.length / (e.accounts.length || 1)} />
      <div className={full ? 'accounts8' : 'scroll8'}>
        {e.accounts.map((a) => {
          const last = a.account_balances?.[0],
            done = checks.includes(a.id);
          return (
            <button
              className="acct8"
              aria-pressed={done}
              disabled={working || issues.includes('checks')}
              key={a.id}
              onClick={() => toggle(a.id)}
            >
              <span className="check8">
                {done ? <Check size={15} /> : null}
              </span>
              <span>
                {a.name}
                <small>
                  {a.entity} · {last?.date ?? 'No balance'}
                </small>
              </span>
              <b>
                {money(last?.balance, a.currency, 2)}
                <small>{a.currency}</small>
              </b>
            </button>
          );
        })}
      </div>
      {!full && <button onClick={() => go('Accounts')}>All accounts →</button>}
    </Card>
  );
  const dates = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(+d.today.slice(0, 4), +d.today.slice(5, 7) - 1 - i, 1))
      .toISOString()
      .slice(0, 7),
  );
  const filters = (
    <div className="filters8">
      <select
        aria-label="Month"
        value={month}
        onChange={(ev) => when(ev.target.value)}
      >
        {dates.map((m) => (
          <option key={m} value={m}>
            {displayMonth(m)}
          </option>
        ))}
      </select>
      {['personal', 'frameworks', 'mmp', 'all'].map((x) => (
        <button key={x} aria-pressed={entity === x} onClick={() => scope(x)}>
          {x === 'mmp' ? 'MMP' : x}
        </button>
      ))}
      <select
        aria-label="Currency"
        value={unit}
        onChange={(ev) => currency(ev.target.value)}
      >
        <option>CAD</option>
        <option>USD</option>
      </select>
    </div>
  );
  const pulse = (
    <svg className="ecg8" viewBox="0 0 320 64" preserveAspectRatio="none">
      <path d="M0 35H38L47 29L52 35H70L78 47L86 4L96 59L101 35H123Q141 12 157 35H196L205 30L214 35H234L242 46L251 4L260 57L269 35H289Q304 17 320 35" />
    </svg>
  );
  const h = e.history,
    t = d.totals,
    latest = h.find((x) => x.weight_lbs != null);
  const samples = (k: keyof NonNullable<typeof recent>) =>
    h
      .slice()
      .reverse()
      .map((x) => x[k])
      .filter((x) => x != null)
      .map(Number);
  const brain = (
    <Card title="Brain · Activity map" cls="core8">
      <BrainOrb source={source} />
      {tab === 'Today' ? (
        <Link href="/brain">Explore Brain →</Link>
      ) : (
        <div className="filters8">
          {['Grok', 'Claude', 'ChatGPT'].map((x, i) => (
            <button
              key={x}
              aria-pressed={source === i}
              onClick={() => choose(i)}
            >
              {x}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
  const work = (
    <Metric
      label="AI-assisted work"
      v={nice(d.hours.ai / 60, ' h')}
      foot={(d.hasPrompts ? nice(t.prompts) : 'Unknown') + ' prompts · 30 days'}
      url="/insights"
      values={d.days.map((x) => x.involvementMinutes)}
      tint="#b796ff"
    />
  );
  const stat = (
    <Metric
      label="Open tasks"
      v={nice(d.tasks.length)}
      foot={
        d.tasks.filter((x) => x.due_date && x.due_date < d.today).length +
        ' overdue'
      }
      url="/tasks"
    />
  );
  const health = (
    <Metric
      label="Steps"
      v={nice(recent?.steps)}
      foot={
        recent
          ? dateLabel(recent.date) +
            ' · ' +
            nice(recent.sleep_hours, ' h sleep')
          : 'No recent entry'
      }
      url="/fitness"
      values={samples('steps')}
      tint="#50edc6"
    />
  );
  const net = (
    <Metric
      label="Net worth"
      v={d.net ? money(d.net.value) : 'Incomplete'}
      foot={
        d.net
          ? displayMonth(d.net.month) + ' · CAD'
          : (d.netHistory[0]?.count || 0) + ' / ' + d.assetCount + ' balances'
      }
      url={panelLink('Finance', 'Net worth')}
    />
  );
  const priorities = (
    <Card title="Priorities">
      <h2>Next up</h2>
      {taskList(d.tasks.slice(0, 4))}
      <Link href="/tasks">All tasks →</Link>
    </Card>
  );
  const briefing = (
    <Card title="Daily briefing">
      <h2>
        {c.notes.Today.split(', Mike')[0]}, <em>Mike.</em>
      </h2>
      <p>{d.headline?.headline || 'Your daily overview is ready.'}</p>
      <small>{d.headline?.briefing_date || d.today}</small>
      <div className="wave8">
        {Array.from({ length: 54 }, (_, i) => (
          <i
            key={i}
            style={{
              height:
                10 +
                Math.abs(Math.sin(i * 0.54) * Math.cos(i * 0.19)) * 85 +
                '%',
              animationDelay: -i * 0.12 + 's',
            }}
          />
        ))}
      </div>
      <button className="launch8" onClick={play}>
        <Play size={15} /> Play full briefing
      </button>
      <button onClick={() => go('Briefing')}>Read briefing →</button>
    </Card>
  );
  const feeds = (
    <Card title="Source activity">
      {d.feeds.map((x) => (
        <Row
          key={x.name}
          label={x.name}
          value={
            <span
              style={{ color: x.status === 'Recent' ? '#68efcc' : '#ffbd77' }}
            >
              {x.date || x.status}
            </span>
          }
        />
      ))}
    </Card>
  );
  const messages = d.brain.filter(
    (x) =>
      [x.title, x.project, x.source, x.kind]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase()) &&
      (tab !== 'Obsidian' || /obsidian/i.test(x.source)) &&
      (tab !== 'Action items' || x.due_by),
  );
  const knowledge = (
    <Card title="Open knowledge">
      <input
        placeholder="Search project, title or source"
        aria-label="Search knowledge"
        value={filter}
        onChange={(ev) => search(ev.target.value)}
      />
      <div className="scroll8">
        {messages.map((x, i) => (
          <Row
            key={i}
            label={x.title}
            value={x.due_by || x.project || x.source}
          />
        ))}
      </div>
      {!messages.length && (
        <p>
          {tab === 'Obsidian'
            ? 'No tagged notes received. Vault sync is pending.'
            : 'No matching items.'}
        </p>
      )}
    </Card>
  );
  const history = (
    name: string,
    k: keyof NonNullable<typeof recent>,
    suffix: string,
    target?: number,
  ) => {
    const points = samples(k);
    return (
      <Card key={name} title={name}>
        <Dial
          label={target ? 'Target ' + target + suffix : 'Last recorded'}
          n={points.at(-1) ?? null}
          total={target}
          unit={suffix}
        />
        <Spark values={points} />
        <small>
          {h.find((x) => x[k] != null)?.date || 'No reading'} · {points.length}{' '}
          entries
        </small>
      </Card>
    );
  };
  const goals = e.goals;
  switch (tab) {
    case 'Today':
      return (
        <>
          <div className="tiles8">
            {health}
            {net}
            {work}
            {stat}
          </div>
          <div className="tri8">
            {briefing}
            {brain}
            {priorities}
          </div>
          <div className="quick8">
            {[
              ['Decisions', 'Review priorities'],
              [
                'Connections',
                d.feeds.filter((x) => x.status !== 'Recent').length +
                  ' sources to check',
              ],
              [
                'Approvals',
                d.reviews.filter((x) => x.state === 'pending').length +
                  ' pending approvals',
              ],
            ].map(([k, v]) => (
              <button key={k} onClick={() => go(k)}>
                <span>
                  {k}
                  <small>{v}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        </>
      );
    case 'Cash flow':
      return (
        <>
          {filters}
          <div className="tiles8">
            {['Credits', 'Debits', 'Net flow'].map((n, i) => (
              <Metric
                key={n}
                label={n}
                url={panelLink('Finance', 'Budget')}
                v={
                  flow.count
                    ? money([flow.incoming, flow.outgoing, flow.net][i], unit)
                    : '—'
                }
                foot={flow.count + ' postings · ' + unit}
                values={i === 2 ? flow.trend.map((x) => x.net) : undefined}
              />
            ))}
            {net}
          </div>
          <div className="wide8">
            <Card title="Cash flow · category totals">
              {flow.count ? (
                <Flow
                  key={c.context}
                  groups={flow.groups}
                  income={flow.incoming}
                  out={flow.outgoing}
                  unit={unit}
                />
              ) : (
                <p>No posted transactions for this selection.</p>
              )}
            </Card>
            {reviews(false)}
          </div>
        </>
      );
    case 'Accounts':
      return reviews(true);
    case 'Budget':
      return (
        <>
          {filters}
          <div className="wide8">
            <Card title="Monthly budget">
              {flow.spend.map((x) => (
                <div key={x.id}>
                  <Row
                    label={x.name}
                    value={
                      money(x.actual, unit, 2) +
                      ' / ' +
                      money(x.budget, unit, 2)
                    }
                  />
                  {Number(x.budget) > 0 && (
                    <Meter ratio={Number(x.actual) / Number(x.budget)} />
                  )}
                </div>
              ))}
              {!flow.spend.length && <p>No budget entries.</p>}
            </Card>
            <Card title="Recorded vs planned">
              <Dial
                label={flow.target ? 'Used' : 'No target'}
                n={
                  flow.target
                    ? Math.round((flow.used / flow.target) * 100)
                    : null
                }
                total={100}
                unit="%"
              />
              <Row label="Tracked spending" value={money(flow.used, unit)} />
              <Row label="Plan" value={money(flow.target || null, unit)} />
              <small>
                Spending, bills, subscriptions and debt. CAD plan actuals fill
                gaps where a category has no postings.
              </small>
            </Card>
          </div>
        </>
      );
    case 'Reimbursements':
      return (
        <div className="wide8">
          {[false, true].map((paid) => (
            <Card key={String(paid)} title={paid ? 'Paid' : 'Outstanding'}>
              <div className="scroll8">
                {e.claims
                  .filter((x) => x.paid === paid)
                  .map((x) => (
                    <Row
                      key={x.id}
                      label={
                        <>
                          {x.reason}
                          <small>
                            {x.date} · {x.reimbursed_by || x.entity}
                          </small>
                        </>
                      }
                      value={money(x.amount, 'CAD', 2)}
                    />
                  ))}
              </div>
            </Card>
          ))}
        </div>
      );
    case 'Net worth':
      return (
        <div className="wide8">
          <Card title="Reported months · CAD">
            {d.netHistory.map((x) => (
              <Row
                key={x.month}
                label={displayMonth(x.month) + (x.estimated ? ' · est.' : '')}
                value={
                  x.count === d.assetCount
                    ? money(x.value)
                    : x.count + ' / ' + d.assetCount + ' items'
                }
              />
            ))}
          </Card>
          <Card title="Balance coverage">
            <Dial
              label="Latest month"
              n={d.netHistory[0]?.count ?? null}
              total={d.assetCount}
            />
            <p>
              Only fully reported months get a total. Enter a verified starting
              amount for a projection.
            </p>
            <button onClick={() => go('Forecast')}>Forecast →</button>
          </Card>
        </div>
      );
    case 'Neural map':
      return (
        <div className="tri8">
          {knowledge}
          {brain}
          <Card
            title={['Grok', 'Claude', 'ChatGPT'][source] + ' · Latest activity'}
          >
            <h2>{d.feeds[source]?.date || 'No report'}</h2>
            <p>{d.headline?.headline}</p>
            <small>
              The rotating map illustrates the selected source. It does not
              infer relationships between notes.
            </small>
            <button onClick={() => go('Sources')}>Check sources →</button>
          </Card>
        </div>
      );
    case 'Knowledge':
    case 'Action items':
    case 'Obsidian':
      return knowledge;
    case 'Sources':
      return feeds;
    case 'Calendar':
      return (
        <Card title="Calendar activity · recent reports">
          {e.calendar.length ? (
            e.calendar.map((x, i) => (
              <Row key={i} label={x.summary} value={x.activity_date} />
            ))
          ) : (
            <p>No reported calendar activity.</p>
          )}
        </Card>
      );
    case 'Vitals':
    case 'Body':
      return (
        <>
          <div className="tiles8">
            {health}
            <Metric
              label="Weight"
              v={nice(latest?.weight_lbs, ' lb')}
              foot={latest?.date || 'No entry'}
              values={samples('weight_lbs')}
              url={panelLink('Fitness', 'Progress')}
            />
            <Metric
              label="Body fat"
              v={nice(samples('body_fat_pct').at(-1), '%')}
              foot="Latest reading"
              url={panelLink('Fitness', 'Progress')}
            />
            <Metric
              label="Protein"
              v={nice(recent?.protein_g, ' g')}
              foot={recent?.date || '—'}
              url={panelLink('Fitness', 'Nutrition')}
              values={samples('protein_g')}
            />
          </div>
          <div className="tri8">
            <Card title="Resting heart rate">
              <Dial
                n={samples('resting_heart_rate').at(-1) ?? null}
                label="BPM"
              />
              {pulse}
              <small>Illustration · latest resting measurement</small>
            </Card>
            <Card title="Muscle coverage · select a region">
              {body}
              <button onClick={() => go('Training')}>Workout history →</button>
            </Card>
            {history('Daily steps', 'steps', '', goals?.steps_min)}
          </div>
        </>
      );
    case 'Nutrition':
      return (
        <div className="tri8">
          {history('Energy', 'calories_consumed', ' kcal', goals?.calories_max)}
          {history('Protein', 'protein_g', ' g', goals?.protein_min)}
          {history('Fibre', 'fiber_g', ' g', goals?.fiber_min)}
          {history('Carbohydrates', 'carbs_g', ' g')}
          {history('Fat', 'fat_g', ' g')}
        </div>
      );
    case 'Drinks':
      return (
        <div className="tri8">
          {(['drinks_wine', 'drinks_beer', 'drinks_spirits'] as const).map(
            (k) => (
              <Card key={k} title={k.slice(7)}>
                <Dial
                  n={
                    samples(k).length
                      ? samples(k).reduce((a, b) => a + b, 0)
                      : null
                  }
                  label="Recorded · 30 days"
                />
                <Spark values={samples(k)} />
              </Card>
            ),
          )}
        </div>
      );
    case 'Recovery':
      return (
        <div className="tri8">
          {history('Sleep', 'sleep_hours', ' h', goals?.sleep_min)}
          {history('Resting heart rate', 'resting_heart_rate', ' bpm')}
          <Card title="Training history">
            <h2>
              {d.work.filter((x) => x.date >= shift(d.today, -6)).length}{' '}
              sessions
            </h2>
            <p>
              Last 7 days. No recovery score inferred from workout frequency.
            </p>
            <button onClick={() => go('Training')}>Check coverage →</button>
          </Card>
        </div>
      );
    case 'Progress':
      return (
        <div className="tri8">
          {history('Weight', 'weight_lbs', ' lb', goals?.goal_weight)}
          {history('Body fat', 'body_fat_pct', '%', goals?.goal_body_fat)}
          {history('Steps', 'steps', '', goals?.steps_min)}
        </div>
      );
    case 'Work hours':
      return (
        <div className="tri8">
          <Card title="Work split · 30 days">
            <Dial
              n={
                d.hours.human + d.hours.ai
                  ? Math.round(
                      (d.hours.ai * 100) / (d.hours.human + d.hours.ai),
                    )
                  : null
              }
              label="AI-assisted"
              total={100}
              unit="%"
            />
            <Row label="AI-assisted" value={nice(d.hours.ai / 60, ' h')} />
            <Row label="Human only" value={nice(d.hours.human / 60, ' h')} />
          </Card>
          <Card title="Recorded prompts">
            <h2>{d.hasPrompts ? nice(t.prompts) : 'Unknown'}</h2>
            <Spark
              values={d.days
                .filter((x) => x.prompts !== null)
                .map((x) => Number(x.prompts))}
            />
            <button onClick={() => go('Prompts')}>Daily counts →</button>
          </Card>
          <Card title="Estimated savings">
            <h2>{nice(t.saved / 60, ' h')}</h2>
            <Spark values={d.days.map((x) => x.savedMinutes)} />
            <button onClick={() => go('AI return')}>Model ROI →</button>
          </Card>
        </div>
      );
    case 'Prompts':
      return (
        <Card title="Daily counts · missing reports shown as dashes">
          {d.days
            .map((x, i) => (
              <div key={i}>
                <Row label={shift(d.today, i - 29)} value={nice(x.prompts)} />
                <Meter
                  ratio={
                    (x.prompts || 0) /
                    Math.max(1, ...d.days.map((y) => y.prompts || 0))
                  }
                />
              </div>
            ))
            .reverse()}
        </Card>
      );
    case 'Bot savings':
      return (
        <Card title="Automated minutes · estimates">
          {d.botStats.map((x) => (
            <Row key={x.name} label={x.name} value={nice(x.minutes, ' min')} />
          ))}
          {!d.botStats.length && <p>No reports.</p>}
        </Card>
      );
    case 'Priorities':
      return (
        <div className="tri8">
          {priorities}
          <Card title="Outstanding">
            <Dial label="Open tasks" n={d.tasks.length} />
            <button onClick={() => go('Open')}>View all →</button>
          </Card>
          <Card title="Assistant requests">
            <h2>
              {d.reviews.filter((x) => x.state === 'pending').length} pending
            </h2>
            <button onClick={() => go('Approvals')}>Review proposals →</button>
          </Card>
        </div>
      );
    case 'Open':
    case 'Done':
    case 'Archived':
      return (
        <Card title={tab}>
          {taskList(
            tab === 'Open'
              ? d.tasks
              : e.closed.filter((x) => x.status === tab.toLowerCase()),
            tab === 'Done',
            tab === 'Archived',
          )}
        </Card>
      );
    default:
      return null;
  }
}
