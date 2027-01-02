'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';
import { isInsightsOwner } from '@/lib/insights/access';
import { createClient } from '@/lib/supabase-browser';
import { snapshot } from '@/lib/command-data';
import { renderBody } from '@/lib/command-body';
import {
  classify,
  coverage,
  exercises,
  periods,
  projection,
  shift,
} from '@/lib/command';
import './command.css';
import {
  Panels,
  menus,
  extraTabs,
  usePanels,
  labelOf,
  recordPath,
  type Data,
} from './panels';
import { readPortfolio } from '@/lib/pearson-data';
import {
  AudioLines,
  Mic,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
const testLine =
  'Good morning, Mike. Your first task is to review last month’s forecast. Shall we start with the figures?';
const choices = {
  fable: 'Fable',
  onyx: 'Onyx',
  ash: 'Ash',
  cedar: 'Cedar',
} as const;
type VoiceName = keyof typeof choices;
function preferredVoice(): VoiceName {
  try {
    const name = localStorage.getItem('pearson-uk-voice');
    if (name && Object.hasOwn(choices, name)) return name as VoiceName;
  } catch {}
  return 'fable';
}
const cash = (n: number) =>
  n.toLocaleString('en-CA', { currency: 'CAD', style: 'currency' });
const scopes: Record<string, string[]> = {
  Overview: [
    'Today',
    'Vitals',
    'Training',
    'Nutrition',
    'Cash flow',
    'Accounts',
    'Work hours',
    'Priorities',
    'Connections',
    'Approvals',
  ],
  Fitness: ['Vitals', 'Training', 'Nutrition', 'Recovery'],
  Finance: ['Cash flow', 'Budget', 'Reimbursements', 'Accounts', 'Net worth'],
  Brain: ['Neural map', 'Knowledge', 'Action items'],
  Insights: ['Work hours', 'Prompts', 'AI return', 'Connections'],
  Tasks: ['Priorities', 'Approvals'],
};
function Chart({ numbers, labels }: { numbers: number[]; labels: string[] }) {
  const max = Math.max(1, ...numbers.map(Math.abs));
  return (
    <div className="spark">
      {numbers.map((n, i) => (
        <div key={i} title={labels[i] + ' · ' + n.toLocaleString()}>
          <span
            style={{
              height: Math.max(2, (95 * Math.abs(n)) / max) + '%',
              background: n < 0 ? '#ff627c' : undefined,
            }}
          />
          <small>{numbers.length < 9 ? labels[i] : ''}</small>
        </div>
      ))}
    </div>
  );
}
function Anatomy({
  colors,
  tap,
}: {
  colors: string;
  tap: (i: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    angle = useRef(0.3);
  const [play, set] = useState(true);
  useEffect(() => {
    if (ref.current)
      return renderBody(
        ref.current,
        colors.split('|'),
        tap,
        play && !matchMedia('(prefers-reduced-motion: reduce)').matches,
        angle,
      );
  }, [colors, tap, play]);
  return (
    <div>
      <canvas
        aria-label="Drag anatomy to rotate, or select a muscle below"
        ref={ref}
      />
      <button onClick={() => set(!play)}>{play ? 'Pause' : 'Rotate'}</button>
    </div>
  );
}
export function Workspace({
  uid,
  scope,
  initial,
}: {
  uid: string;
  scope: string;
  initial: string;
}) {
  const [data, set] = useState<Data>(),
    [version, reload] = useState(0),
    [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    fail('');
    const voice = fetch('/api/command?voice=1', { cache: 'no-store' })
      .then(async (r) =>
        r.ok
          ? (await r.json()).configured
            ? ('ready' as const)
            : ('missing' as const)
          : ('unknown' as const),
      )
      .catch(() => 'unknown' as const);
    Promise.all([
      snapshot(uid),
      voice,
      readPortfolio(
        uid,
        new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Halifax' }),
      ),
    ])
      .then(([d, status, extra]) => {
        if (active) set({ ...d, voice: status, extra });
      })
      .catch(() => {
        if (active) fail('Could not load the dashboard.');
      });
    return () => {
      active = false;
    };
  }, [uid, version]);
  return (
    <div className="pearson">
      {error ? (
        <div role="alert">
          {error}
          <button onClick={() => reload((n) => n + 1)}>Retry</button>
        </div>
      ) : !data ? (
        'Reading your dashboard…'
      ) : (
        <Console
          scope={scope}
          initial={initial}
          key={scope + version}
          d={data}
          refresh={() => {
            set(undefined);
            reload((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
function Console({
  d,
  refresh,
  scope,
  initial,
}: {
  d: Data;
  refresh: () => void;
  scope: string;
  initial: string;
}) {
  const [base, baseline] = useState(d.net ? String(d.net.value) : '');
  const controls = usePanels(d);
  const [options, settings] = useState(initial === 'Voice'),
    [asking, showAsk] = useState(false);
  const tabs = menus[scope];
  const [tab, view] = useState(tabs.includes(initial) ? initial : tabs[0]),
    [period, range] = useState(0),
    [pick, select] = useState(-1),
    [deposit, save] = useState(500),
    [rate, grow] = useState(0),
    [cost, fee] = useState(0),
    [value, worth] = useState(0);
  const [question, ask] = useState(''),
    [reply, answer] = useState(''),
    [cloud, enable] = useState(() => {
      try {
        return (
          d.voice === 'ready' &&
          localStorage.getItem('pearson-device-only') !== 'yes'
        );
      } catch {
        return d.voice === 'ready';
      }
    }),
    [speaking, mark] = useState(''),
    [caption, setCaption] = useState(''),
    [busy, lock] = useState(false),
    [voice, choose] = useState<VoiceName>(preferredVoice),
    [speed, pace] = useState(() => {
      try {
        const n = Number(localStorage.getItem('pearson-uk-speed'));
        if (n >= 0.8 && n <= 1.25) return n;
      } catch {}
      return 0.95;
    });
  type Recognition = {
    lang: string;
    start: () => void;
    abort: () => void;
    onresult: (e: { results: { transcript: string }[][] }) => void;
    onerror: () => void;
    onend: () => void;
  };
  const previousQuestion = useRef('');
  const mic = useRef<Recognition | null>(null);
  const [listening, listen] = useState(false);
  const active = useRef(0),
    audio = useRef<HTMLAudioElement | null>(null),
    prior = useRef('');
  function stop() {
    listen(false);
    active.current++;
    mic.current?.abort();
    mic.current = null;
    if (audio.current) {
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
      audio.current = null;
    }
    window.speechSynthesis?.cancel();
    mark('');
  }
  useEffect(
    () => () => {
      active.current++;
      mic.current?.abort();
      mic.current = null;
      window.speechSynthesis?.cancel();
      if (audio.current) {
        audio.current.pause();
        URL.revokeObjectURL(audio.current.src);
      }
    },
    [],
  );
  const map = coverage(d.work, d.today, period),
    late = d.tasks.filter((x) => x.due_date && x.due_date < d.today),
    missing = d.feeds.filter((x) => x.status !== 'Recent');
  const recent = coverage(d.work, d.today, 2);
  const before = coverage(d.work, shift(d.today, -7), 2);
  const minutes = (m: typeof map) =>
    m.sessions.reduce((sum, x) => sum + (x.duration_min || 0), 0);
  const trend =
    recent.sessions.length &&
    before.sessions.length &&
    [...recent.sessions, ...before.sessions].every(
      (x) => x.duration_min != null,
    )
      ? minutes(recent) - minutes(before)
      : null;
  const g = d.groceries,
    spent = g.reduce((s, x) => s + (x.sum || 0), 0),
    forecast = projection(Number(base) || 0, deposit, rate);
  const t = d.totals,
    benefit = (t.saved / 60) * value;
  const queue = d.reviews.filter((x) => x.state === 'pending'),
    yesterday = d.fitness.find((x) => x.date === shift(d.today, -1));
  const least = [...map.groups]
    .sort((a, b) => a.score - b.score)
    .filter((x) => x.score < map.goal)
    .slice(0, 2);
  const training =
    map.sessions.length === 0
      ? 'No workouts logged for this period.'
      : map.missing
        ? map.missing +
          ' sessions have incomplete muscle detail. Review these before changing your plan.'
        : least.length
          ? 'Lower coverage in ' +
            least.map((x) => x.name).join(' and ') +
            '. Options include ' +
            least.map((x) => exercises[x.i]).join(' and ') +
            '.'
          : 'All regions reached the display target.';
  const notes: Record<string, string> = {
    ...controls.notes,
    Decisions:
      d.tasks.length +
      ' open tasks, ' +
      late.length +
      ' overdue. ' +
      missing.length +
      ' sources need a freshness check.',
    Training:
      periods[period] +
      ', ' +
      map.sessions.length +
      ' workouts, ' +
      minutes(map) +
      ' logged minutes. ' +
      training +
      (yesterday
        ? ' Yesterday’s steps, ' +
          (yesterday.steps ?? 'unknown') +
          '. Protein in grams, ' +
          (yesterday.protein_g ?? 'unknown') +
          '.'
        : ''),
    Groceries:
      g
        .map((x) => x.d + ' ' + (x.sum === null ? 'no records' : cash(x.sum)))
        .join(', ') +
      '. ' +
      (g.every((x) => x.sum !== null)
        ? 'Three completed months, ' + cash(spent) + '.'
        : 'Incomplete history.'),
    Forecast:
      base !== ''
        ? 'Starting from ' +
          cash(+base) +
          ', the five-year scenario reaches ' +
          cash(forecast[60]) +
          ' with ' +
          cash(deposit) +
          ' monthly and ' +
          rate +
          ' percent annual growth.'
        : 'No complete net worth month. Check asset coverage.',
    'AI return':
      'Last 30 days, ' +
      (d.hasPrompts
        ? t.prompts + ' recorded prompts'
        : 'prompt count unavailable') +
      ', ' +
      (t.saved / 60).toFixed(1) +
      ' estimated hours saved. Bot time is separate.',
    Brain: d.headline
      ? d.headline.briefing_date + ' · ' + d.headline.headline
      : 'No recent Brain briefing.',
    Connections: missing.length
      ? 'Check ' +
        missing.map((x) => x.name).join(', ') +
        '. Older activity does not prove an outage.'
      : 'Recent activity from each tracked source.',
    Approvals: queue.length + ' proposals awaiting your decision.',
  };
  const issues: Record<string, string[]> = {
    Decisions: ['tasks'],
    Training: ['work', 'fitness'],
    Groceries: ['groceries', 'category'],
    Forecast: ['assets', 'values'],
    'AI return': ['activity', 'estimate', 'bots'],
    Brain: ['brain', 'briefs'],
    Approvals: ['reviews'],
  };
  for (const key of Object.keys(notes))
    if (issues[key]?.some((k) => d.errors.includes(k)))
      notes[key] = 'Incomplete data. Refresh before relying on this section.';
  useEffect(() => {
    view(menus[scope].includes(initial) ? initial : menus[scope][0]);
    settings(initial === 'Voice');
  }, [initial, scope]);
  function go(k: string) {
    if (!tabs.includes(k)) {
      const area = Object.keys(menus).find((n) => menus[n].includes(k));
      if (area) {
        stop();
        location.assign(
          '/' +
            (area === 'Overview' ? 'dashboard' : area.toLowerCase()) +
            '?panel=' +
            encodeURIComponent(k),
        );
        return;
      }
    }
    stop();
    view(k);
    if (tabs.includes(k)) {
      const dest = new URL(window.location.href);
      if (k === tabs[0]) dest.searchParams.delete('panel');
      else dest.searchParams.set('panel', k);
      if (dest.href !== location.href) window.history.pushState(null, '', dest);
    }
    answer('');
  }
  async function speak(
    keys: string[],
    custom?: string,
    selectedVoice: VoiceName = voice,
  ) {
    stop();
    const id = active.current;
    for (const key of keys) {
      if (id !== active.current) return;
      view(key);
      mark(key);
      const text = custom || notes[key];
      setCaption(text);
      try {
        if (cloud) {
          const res = await fetch('/api/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'voice',
              text,
              speed,
              voice: selectedVoice,
            }),
          });
          if (!res.ok) {
            const failure = await res.json().catch(() => null);
            if (id === active.current) {
              mark('');
              answer(
                failure?.error ||
                  'Voice request failed. Refresh and check your sign-in.',
              );
            }
            return;
          }
          const blob = await res.blob();
          if (id !== active.current) return;
          const a = new Audio(URL.createObjectURL(blob));
          audio.current = a;
          await new Promise<void>((done, bad) => {
            a.onended = () => done();
            a.onerror = bad;
            a.play().catch(bad);
          });
          URL.revokeObjectURL(a.src);
        } else {
          await new Promise<void>((done, bad) => {
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'en-GB';
            const english = window.speechSynthesis
              .getVoices()
              .filter((v) => /^en[-_]gb/i.test(v.lang));
            const uk =
              english.find((v) => /Daniel|Ryan|George|Oliver/i.test(v.name)) ||
              english[0];
            if (uk) u.voice = uk;
            u.rate = speed;
            u.onend = () => done();
            u.onerror = bad;
            window.speechSynthesis.speak(u);
          });
        }
      } catch {
        if (id === active.current) {
          mark('');
          answer(
            cloud
              ? 'Could not play audio. Allow sound in this browser, then press Test voice.'
              : 'Device speech unavailable. Select any chapter to read it.',
          );
        }
        return;
      }
    }
    if (id === active.current) {
      mark('');
      if (custom === testLine)
        answer(
          cloud
            ? choices[selectedVoice] +
                ' sample complete. Select Overview for the full briefing.'
            : 'Device voice check complete.',
        );
    }
  }
  function dictate() {
    stop();
    const w = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Input = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Input) {
      answer(
        'Dictation is unavailable in this browser. Type your question instead.',
      );
      return;
    }
    const input = new Input();
    const id = active.current;
    mic.current = input;
    input.lang = 'en-CA';
    input.onend = () => {
      if (active.current === id) {
        listen(false);
        mic.current = null;
      }
    };
    input.onerror = () => {
      if (active.current === id) {
        listen(false);
        answer(
          'Could not hear you. Check microphone permissions or type your question.',
        );
      }
    };
    input.onresult = (e) => {
      if (active.current !== id) return;
      mic.current = null;
      const q = e.results[0][0].transcript.slice(0, 500);
      ask(q);
      void respond(q, true);
    };
    try {
      listen(true);
      input.start();
    } catch {
      listen(false);
      answer('Microphone unavailable.');
    }
  }
  async function respond(q: string, spoken = false) {
    stop();
    const k =
      (/net worth/i.test(q) && !/forecast|project/i.test(q)
        ? 'Net worth'
        : /budget/i.test(q)
          ? 'Budget'
          : /reimburse/i.test(q)
            ? 'Reimbursements'
            : /cash flow|inflow|outflow/i.test(q)
              ? 'Cash flow'
              : /account/i.test(q)
                ? 'Accounts'
                : /nutrition|protein|calories/i.test(q)
                  ? 'Nutrition'
                  : /sleep|recovery/i.test(q)
                    ? 'Recovery'
                    : /obsidian/i.test(q)
                      ? 'Obsidian'
                      : classify(q)) ||
      (/^(and|what about|how about|why|compare)/i.test(q) ? prior.current : '');
    if (k === 'Training') {
      const which = periods.findIndex((p) =>
        q.toLowerCase().includes(p.toLowerCase()),
      );
      if (which !== -1 && which !== period) {
        range(which);
        select(-1);
        view(k);
        prior.current = k;
        const a = coverage(d.work, d.today, which);
        const result =
          periods[which] +
          ', ' +
          a.sessions.length +
          ' workouts, ' +
          minutes(a) +
          ' minutes. ' +
          a.missing +
          ' incomplete sessions.';
        answer(result);
        if (spoken) void speak([k], result);
        return;
      }
    }
    if (k) {
      view(k);
      prior.current = k;
    }
    if (!cloud) {
      if (spoken && k) void speak([k]);
      answer(
        k
          ? notes[k]
          : 'Try groceries, workouts, tasks, connections or AI hours. Enable OpenAI for follow-ups.',
      );
      return;
    }
    lock(true);
    const id = active.current;
    try {
      const r = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ask',
          question: q,
          facts: JSON.stringify({
            date: d.today,
            section: k || tab,
            notes: k ? { [k]: notes[k] } : { [tab]: notes[tab] },
            workHours: k === 'AI return' ? d.hours : undefined,
            feeds: k === 'Connections' ? d.feeds : undefined,
            previousQuestion: previousQuestion.current.slice(0, 250),
            coverage:
              k === 'Training'
                ? map.groups.map((x) => [x.name, x.score])
                : undefined,
            prior: reply.slice(0, 400),
          }),
        }),
      });
      const x = await r.json();
      if (id === active.current) previousQuestion.current = q;
      if (id === active.current) {
        answer(x.answer || x.error || 'No response');
        if (spoken && x.answer) void speak([k || tab], x.answer);
      }
    } catch {
      if (id === active.current) answer('Assistant unavailable.');
    } finally {
      lock(false);
    }
  }
  async function action(
    title: string,
    reason: string,
    id?: string,
    accept = false,
  ) {
    if (busy) return;
    lock(true);
    stop();
    try {
      const db = createClient();
      const r = id
        ? await db.rpc('decide_command_review', { proposal: id, accept })
        : await db.from('command_reviews').insert({ title, reason });
      if (r.error) {
        answer(
          r.error.code === '23505'
            ? 'Already pending.'
            : 'Could not save. Check your approvals before retrying.',
        );
        return;
      }
      refresh();
    } finally {
      lock(false);
    }
  }
  const proposals = [
    ...(missing.length
      ? [['Check missing dashboard feeds', notes.Connections]]
      : []),
    ...(map.missing ? [['Review workout muscle tags', training]] : []),
    ...(late.length
      ? [['Review overdue tasks', late.length + ' past due']]
      : []),
  ];
  function playBrief() {
    answer('');
    settings(false);
    showAsk(false);
    void speak(scopes[scope]);
  }
  const anatomy = (
    <Anatomy
      colors={map.groups
        .map((x) =>
          x.color
            .slice(1)
            .match(/../g)!
            .map((c) => parseInt(c, 16))
            .join(','),
        )
        .join('|')}
      tap={(i) => {
        stop();
        select(i);
        view('Training');
      }}
    />
  );
  return (
    <>
      <div className="tabs8">
        {tabs.map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => go(k)}>
            {labelOf(k)}
          </button>
        ))}
        <Link href={recordPath(scope, tab)}>
          Manage {scope === 'Overview' ? 'dashboard' : scope.toLowerCase()} ↗
        </Link>
      </div>
      <div className="title8">
        <h1>{scope}</h1>
        <div className="controls8">
          <small>{d.today}</small>
          <button
            title="Refresh dashboard"
            aria-label="Refresh dashboard"
            onClick={refresh}
          >
            <RefreshCw size={16} />
          </button>
          <button
            title="Voice settings"
            aria-label="Voice settings"
            aria-pressed={options}
            onClick={() => settings(!options)}
          >
            <SlidersHorizontal size={17} />
          </button>
          <button aria-pressed={asking} onClick={() => showAsk(!asking)}>
            <AudioLines size={17} /> Ask
          </button>
          {speaking ? (
            <button onClick={stop}>
              <Square size={15} /> Stop
            </button>
          ) : (
            <button className="launch8" onClick={playBrief}>
              <Play size={14} /> {scope === 'Overview' ? 'Morning' : scope}{' '}
              briefing
            </button>
          )}
        </div>
      </div>
      {controls.issues.length > 0 && (
        <p role="alert">
          Incomplete data · {[...new Set(controls.issues)].join(', ')}
        </p>
      )}
      {options && (
        <section className="opts8">
          {' '}
          <div className="line">
            <b>Morning briefing</b>
            <button
              aria-pressed={cloud}
              onClick={() => {
                answer('');
                void speak([tab], testLine);
              }}
            >
              ▶ Test voice
            </button>
            <button onClick={stop}>Stop</button>
          </div>
          <div className="line">
            {cloud && (
              <div style={{ width: '100%' }}>
                <small>
                  BRITISH ENGLISH · Choose a voice to hear the same sample and
                  save your choice on this browser.
                </small>
                <div className="line">
                  {(Object.keys(choices) as VoiceName[]).map((name) => (
                    <button
                      key={name}
                      aria-pressed={voice === name}
                      onClick={() => {
                        choose(name);
                        try {
                          localStorage.setItem('pearson-uk-voice', name);
                        } catch {}
                        answer('');
                        void speak([tab], testLine, name);
                      }}
                    >
                      ▶ {choices[name]}
                      {name === voice ? ' ✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <label>
            <input
              type="checkbox"
              checked={cloud}
              disabled={d.voice !== 'ready'}
              onChange={(e) => {
                stop();
                enable(e.target.checked);
                try {
                  localStorage.setItem(
                    'pearson-device-only',
                    e.target.checked ? 'no' : 'yes',
                  );
                } catch {
                  /* Session only */
                }
              }}
            />{' '}
            {cloud
              ? 'OpenAI enabled · ' + choices[voice]
              : d.voice === 'ready'
                ? 'Use OpenAI'
                : d.voice === 'missing'
                  ? 'OpenAI key missing from this deployment'
                  : 'OpenAI status unavailable · refresh to retry'}{' '}
            · When enabled, sends briefing text or questions and dashboard
            summaries for AI-generated speech and answers
          </label>
          <div className="line">
            <small>
              {speaking
                ? 'Reading ' + speaking
                : cloud
                  ? choices[voice] + ' · British English · AI voice'
                  : 'Device voice'}{' '}
              · {speed}×
            </small>
            <input
              aria-label="Reading speed"
              type="range"
              min=".8"
              max="1.25"
              step=".05"
              value={speed}
              onChange={(e) => {
                pace(+e.target.value);
                try {
                  localStorage.setItem('pearson-uk-speed', e.target.value);
                } catch {}
              }}
            />
          </div>
        </section>
      )}
      {(asking || reply || listening) && (
        <section className="ask8">
          {' '}
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              respond(question);
            }}
          >
            <input
              required
              maxLength={500}
              aria-label="Ask your dashboard"
              placeholder="What did I spend on groceries over the last three months?"
              value={question}
              onChange={(e) => ask(e.target.value)}
            />
            <button disabled={busy}>Ask</button>
            <button
              type="button"
              disabled={busy}
              onClick={listening ? stop : dictate}
            >
              {listening ? 'Cancel mic' : 'Speak'}
            </button>
            <small>
              Speak uses browser dictation, which may send audio to your browser
              provider. Dictated questions submit automatically.
            </small>
          </form>
          {reply && (
            <p role="status">
              {reply}{' '}
              <button onClick={() => speak([tab], reply)}>Listen</button>
            </p>
          )}
          <button
            onClick={() => {
              stop();
              showAsk(false);
              answer('');
            }}
          >
            Close
          </button>
        </section>
      )}
      {speaking && (
        <div className="speaking8">
          <AudioLines size={22} />
          <div>
            <small>
              {cloud ? choices[voice] + ' · AI voice' : 'Device voice'} /{' '}
              {speaking}
            </small>
            <p>{caption}</p>
          </div>
        </div>
      )}
      {!tabs.includes(tab) && (
        <button onClick={() => go(tabs[0])}>← Return to {scope}</button>
      )}
      {tab === 'Briefing' ? (
        <div className="wide8">
          <div>
            {scopes.Overview.map((k) => (
              <button key={k} className="chapter8" onClick={() => speak([k])}>
                <b>▶ {k}</b>
                <span>{notes[k]}</span>
              </button>
            ))}
          </div>
          <aside>
            <h2>Morning briefing</h2>
            <p>
              Read any chapter or follow the full briefing across your
              dashboard.
            </p>
            <button className="launch8" onClick={playBrief}>
              Play full briefing
            </button>
          </aside>
        </div>
      ) : extraTabs.includes(tab) ? (
        <Panels
          key={tab}
          d={d}
          controls={controls}
          tab={tab}
          go={go}
          play={playBrief}
          body={anatomy}
          refresh={refresh}
        />
      ) : (
        <section>
          <div className="line">
            <h2>{tab}</h2>
            <button onClick={() => speak([tab])}>▶ Read this</button>
          </div>
          <p aria-live="polite">{notes[tab]}</p>
          {tab === 'Decisions' && (
            <>
              <div className="metrics">
                {[
                  ['Approvals', queue.length],
                  ['Connections', missing.length],
                  ['Training', map.sessions.length],
                ].map(([k, n]) => (
                  <button key={k} onClick={() => go(String(k))}>
                    {k}
                    <strong>{n}</strong>
                  </button>
                ))}
              </div>
              {proposals.map(([title, reason]) => (
                <div className="line" key={title}>
                  <span>{title}</span>
                  <button disabled={busy} onClick={() => action(title, reason)}>
                    Propose task
                  </button>
                </div>
              ))}
              {d.tasks.slice(0, 4).map((x) => (
                <div key={x.id} className="line">
                  {x.title}
                  <small>{x.due_date || 'Undated'}</small>
                </div>
              ))}
              <a href="/tasks">Open Tasks →</a>
            </>
          )}
          {tab === 'Training' && (
            <>
              <div className="line">
                {periods.map((x, i) => (
                  <button
                    key={x}
                    aria-pressed={period === i}
                    onClick={() => {
                      stop();
                      range(i);
                      select(-1);
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <div className="metrics">
                <div>
                  Sessions<strong>{map.sessions.length}</strong>
                </div>
                <div>
                  Logged minutes<strong>{minutes(map)}</strong>
                </div>
                <div>
                  Fully tagged
                  <strong>
                    {map.sessions.length - map.missing} / {map.sessions.length}
                  </strong>
                </div>
              </div>
              <div className="bodygrid">
                <Anatomy
                  colors={map.groups
                    .map((x) =>
                      x.color
                        .slice(1)
                        .match(/../g)!
                        .map((c) => parseInt(c, 16))
                        .join(','),
                    )
                    .join('|')}
                  tap={(i) => select(pick === i ? -1 : i)}
                />
                <div>
                  <small>REGION / PRIMARY · TOTAL / WEIGHTED SETS</small>
                  {map.groups.map((x) => (
                    <button
                      key={x.i}
                      className="region"
                      aria-pressed={x.i === pick}
                      onClick={() => select(pick === x.i ? -1 : x.i)}
                    >
                      <span style={{ color: x.color }}>● {x.name}</span>
                      <span>
                        {x.primary} · {x.total} / {x.volume}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <small>
                Red · zero / Yellow · below {map.goal} / Cyan · reached / Green
                · ≥150% / Grey · unknown. Display target scales at two sessions
                per week, rounded up. Supporting work counts half. This shows
                logged exposure only.{' '}
                {trend !== null
                  ? 'Last 7 days compared with the previous 7 · ' +
                    (trend > 0 ? '+' : '') +
                    trend +
                    ' minutes.'
                  : 'Weekly time comparison needs two weeks of duration logs.'}
              </small>
              {map.sessions
                .filter((s) => pick < 0 || s.hits[pick])
                .map((s) => (
                  <details key={s.id}>
                    <summary>
                      {s.date} · {s.type} · {s.duration_min ?? '—'} min{' '}
                      {s.unknown ? '· incomplete' : ''}
                    </summary>
                    {s.exercises?.map((m, i) => (
                      <p key={i}>
                        {m.name} · {Array.isArray(m.sets) ? m.sets.length : '—'}{' '}
                        sets
                      </p>
                    ))}
                    <small>
                      {map.groups
                        .filter((x) => s.hits[x.i])
                        .map(
                          (x) => x.name + (s.hits[x.i] < 1 ? ' (support)' : ''),
                        )
                        .join(', ') || 'No mapped exercises'}
                    </small>
                  </details>
                ))}
              <a href="/fitness?records=1">Open Fitness →</a>
            </>
          )}
          {tab === 'Groceries' && (
            <>
              <Chart
                numbers={g.map((x) => x.sum || 0)}
                labels={g.map((x) => x.d)}
              />
              {g.map((x) => (
                <div className="line" key={x.d}>
                  {x.d} · {x.count} records
                  <b>{x.sum === null ? 'Unknown' : cash(x.sum)}</b>
                </div>
              ))}
              <small>
                Personal CAD · active non-transfer transactions · last three
                full calendar months
              </small>
            </>
          )}
          {tab === 'Forecast' && (
            <label>
              Starting net worth CAD{' '}
              <input
                type="number"
                placeholder="Enter verified amount"
                value={base}
                onChange={(e) => baseline(e.target.value)}
              />
            </label>
          )}
          {tab === 'Forecast' && base !== '' && (
            <>
              <Chart
                numbers={forecast.filter((_, i) => i % 12 === 0)}
                labels={['Base', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5']}
              />
              <p>
                Monthly savings {cash(deposit)}{' '}
                <input
                  aria-label="Monthly savings"
                  type="range"
                  min="-5000"
                  max="15000"
                  step="100"
                  value={deposit}
                  onChange={(e) => save(+e.target.value)}
                />
              </p>
              <p>
                Annual rate {rate}%{' '}
                <input
                  aria-label="Annual rate"
                  type="range"
                  min="-10"
                  max="12"
                  step=".5"
                  value={rate}
                  onChange={(e) => grow(+e.target.value)}
                />
              </p>
              <small>
                {d.net && +base === d.net.value
                  ? 'Complete snapshot ' +
                    d.net.month +
                    (d.net.estimated ? ' includes estimates' : '')
                  : 'Manual starting value'}
                . Illustrative monthly compounding on total net worth, excluding
                taxes and inflation.
              </small>
            </>
          )}
          {tab === 'AI return' && (
            <>
              <p>
                {(d.hours.ai / 60).toFixed(1)} h AI-assisted work ·{' '}
                {(d.hours.human / 60).toFixed(1)} h human-only work
              </p>
              <Chart
                numbers={d.days.map((x) => x.savedMinutes)}
                labels={d.days.map((_, i) => shift(d.today, i - 29))}
              />
              <p>
                Daily estimated minutes saved · {t.tasks} completed ·{' '}
                {(t.minutes / 60).toFixed(1)} hours involved ·{' '}
                {d.botMinutes ?? '—'} separate bot minutes
              </p>
              <label>
                Hourly value CAD{' '}
                <input
                  type="number"
                  min="0"
                  value={value}
                  onChange={(e) => worth(Math.max(0, +e.target.value))}
                />
              </label>{' '}
              <label>
                30-day tool cost CAD{' '}
                <input
                  type="number"
                  min="0"
                  value={cost}
                  onChange={(e) => fee(Math.max(0, +e.target.value))}
                />
              </label>
              <p>
                {cost && value
                  ? 'Estimated net value ' +
                    cash(benefit - cost) +
                    ' · ROI ' +
                    Math.round(((benefit - cost) * 100) / cost) +
                    '%'
                  : 'Enter both assumptions for estimated ROI.'}
              </p>
              <a href="/insights?records=1">Open Insights →</a>
            </>
          )}
          {tab === 'Brain' && (
            <>
              {d.brain.map((x, i) => (
                <div key={i} className="line">
                  {x.title}
                  <small>
                    {x.project} · {x.source}
                  </small>
                </div>
              ))}
              <a href="/brain">Open Brain →</a>
            </>
          )}
          {tab === 'Connections' && (
            <>
              <small>
                Latest activity day · recent means today or yesterday. No
                evidence can mean inactivity. BTWB needs an explicit source tag.
              </small>
              {d.feeds.map((x) => (
                <div className="line" key={x.name}>
                  {x.name}
                  <span>
                    {x.date || '—'} ·{' '}
                    <b
                      style={{
                        color: x.status === 'Recent' ? '#5cede0' : '#ffc965',
                      }}
                    >
                      {x.status}
                    </b>
                  </span>
                </div>
              ))}
            </>
          )}
          {tab === 'Approvals' && (
            <>
              <p>
                Approval adds one task to the shared household task list. No
                external actions.
              </p>
              <form
                className="line"
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = String(
                    new FormData(e.currentTarget).get('title'),
                  ).trim();
                  if (title) action(title, 'Personal request');
                }}
              >
                <input
                  name="title"
                  required
                  maxLength={180}
                  placeholder="Propose a task"
                />
                <button disabled={busy}>Queue</button>
              </form>
              {d.reviews.map((x) => (
                <div key={x.id}>
                  <h3>{x.title}</h3>
                  <small>
                    {x.reason} · {x.state}
                  </small>
                  {x.state === 'pending' && (
                    <div className="line">
                      <button
                        disabled={busy}
                        onClick={() => action('', '', x.id, true)}
                      >
                        Approve & create task
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => action('', '', x.id, false)}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </section>
      )}
    </>
  );
}
