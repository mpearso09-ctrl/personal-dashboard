'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ChevronLeft, ChevronRight, Copy, KeyRound, Loader2, Printer, Share2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { useAuth } from '@/components/auth-provider';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { cn, getToday, getWeekStart, shiftDate } from '@/lib/utils';
import { isInsightsOwner } from '@/lib/insights/access';
import {
  aggregateDay,
  aggregateWeek,
  compareWeeks,
  estimatesMap,
  activitySavingsLine,
  formatMinutes,
  formatShare,
  missingSourceLabels,
} from '@/lib/insights/aggregate';
import {
  ASSUMPTIONS,
  CATEGORY_LABELS,
  INSIGHTS_CATEGORIES,
  KIND_LABELS,
  MAX_ESTIMATED_MANUAL_MINUTES,
  MAX_MIKE_MINUTES,
  activitySourceLabel,
  sourceLabel,
  type InsightsCategory,
  type InsightsKind,
} from '@/lib/insights/constants';
import { shareNarrative, usableStoredNarrative } from '@/lib/insights/narrative';
import type { BotTimeSavedRow } from '@/lib/insights/bot-time-saved';
import type {
  InsightsActivity,
  InsightsDayStatus,
  InsightsIntakeKey,
  InsightsNarrative,
  InsightsQuestion,
  InsightsRule,
  InsightsTaskEstimate,
} from '@/lib/insights/types';
import { BotTimeSavedPanel } from './bot-time-saved-panel';
import { countRow, exportedCounts } from '@/lib/insights/chatgpt-counts';
import { DailyKpiCard } from './daily-kpis';
import { latestProcessedDay, loadBotTimeSaved, loadInsightsRange } from './load';

function deltaLabel(value: number, suffix = ''): string {
  const rounded = Math.round(value);
  if (rounded === 0) return `0${suffix}`;
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
}

export function InsightsScreen() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get('view') === 'week' ? 'week' : 'day';
  const requestedDate = params.get('date');
  const requestedWeek = params.get('week');

  const [ready, setReady] = useState(false);
  const [setup, setSetup] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importPreview, setImportPreview] = useState<{day:string; count:number} | null>(null);
  const [importNote, setImportNote] = useState('');
  const [error, setError] = useState('');
  const [date, setDate] = useState(requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : '');
  const [weekStart, setWeekStart] = useState(
    requestedWeek && /^\d{4}-\d{2}-\d{2}$/.test(requestedWeek) ? getWeekStart(requestedWeek) : '',
  );
  const [activities, setActivities] = useState<InsightsActivity[]>([]);
  const [statuses, setStatuses] = useState<InsightsDayStatus[]>([]);
  const [narratives, setNarratives] = useState<InsightsNarrative[]>([]);
  const [questions, setQuestions] = useState<InsightsQuestion[]>([]);
  const [rules, setRules] = useState<InsightsRule[]>([]);
  const [estimates, setEstimates] = useState<InsightsTaskEstimate[]>([]);
  const [botRows, setBotRows] = useState<BotTimeSavedRow[]>([]);
  const [botError, setBotError] = useState('');
  const [keys, setKeys] = useState<InsightsIntakeKey[]>([]);
  const [freshKey, setFreshKey] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [manual, setManual] = useState({ summary: '', minutes: '30', category: 'uncategorized' as InsightsCategory, domain: 'work' as 'work' | 'personal' });
  const [extraToolName, setExtraToolName] = useState('');

  async function load(day: string, week: string) {
    const start = shiftDate(week, -7);
    const end = shiftDate(week, 6);
    try {
      const data = await loadInsightsRange(supabase, start, end);
      setActivities(data.activities);
      setStatuses(data.statuses);
      setNarratives(data.narratives);
      setQuestions(data.questions);
      setRules(data.rules);
      setEstimates(data.estimates);
      setSetup('');
      setError('');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (/insights_|schema cache|does not exist/i.test(message)) {
        setSetup('Weekly insights tables are not ready yet. Run supabase/migrations/20261229_weekly_insights.sql, supabase/migrations/20261229_insights_prompt_count.sql, and supabase/migrations/20261229_weekly_insights_improvements.sql in the Supabase SQL editor.');
      } else {
        setError('Could not load weekly insights.');
      }
    }
    try {
      setBotRows(await loadBotTimeSaved(supabase));
      setBotError('');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setBotRows([]);
      setBotError(/bot_time_saved|schema cache|does not exist/i.test(message)
        ? 'Bot time saved is not available yet.'
        : 'Could not load bot time saved.');
    }
    const keyRes = await fetch('/api/insights/keys');
    if (keyRes.ok) {
      const body = await keyRes.json() as { keys: InsightsIntakeKey[] };
      setKeys(body.keys ?? []);
    }
    setDate(day);
    setWeekStart(week);
    setReady(true);
  }

  useEffect(() => {
    if (authLoading) return;
    if (!user || !isInsightsOwner(user.id)) {
      router.replace('/dashboard');
      return;
    }
    let cancelled = false;
    (async () => {
      const latest = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
        ? requestedDate
        : (await latestProcessedDay(supabase)) ?? shiftDate(getToday(), -1);
      const week = requestedWeek && /^\d{4}-\d{2}-\d{2}$/.test(requestedWeek)
        ? getWeekStart(requestedWeek)
        : getWeekStart(latest);
      if (!cancelled) await load(latest, week);
    })();
    return () => { cancelled = true; };
    // Reload when the signed-in user or the requested day/week changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user, requestedDate, requestedWeek]);

  const estimateLookup = estimatesMap(estimates);
  const dayStatus = statuses.find((row) => row.status_date === date) ?? null;
  const dayMetrics = date ? aggregateDay(date, activities, dayStatus, estimateLookup) : null;
  const weekMetrics = weekStart ? aggregateWeek(weekStart, activities, statuses, estimateLookup, getToday()) : null;
  const prevWeek = weekStart ? aggregateWeek(shiftDate(weekStart, -7), activities, statuses, estimateLookup) : null;
  const weekDelta = weekMetrics && prevWeek ? compareWeeks(weekMetrics, prevWeek) : null;
  const weekNarrative = narratives.find((row) => row.period_kind === 'week' && row.period_start === weekStart);
  const dayNarrative = narratives.find((row) => row.period_kind === 'day' && row.period_start === date);
  const weekEnd = weekStart ? shiftDate(weekStart, 6) : '';
  const usableWeekNarrative = weekStart
    ? usableStoredNarrative(weekNarrative, activities, weekStart, weekEnd)
    : null;
  const usableDayNarrative = date
    ? usableStoredNarrative(dayNarrative, activities, date, date)
    : null;
  const dayActivities = activities.filter((row) => row.activity_date === date);
  const openQuestions = questions.filter((row) => !row.answered_at);

  function go(next: { view?: 'day' | 'week'; date?: string; week?: string }) {
    const search = new URLSearchParams();
    search.set('view', next.view ?? view);
    if ((next.view ?? view) === 'week') search.set('week', next.week ?? weekStart);
    else search.set('date', next.date ?? date);
    router.replace(`/insights?${search.toString()}`);
  }

  async function patchActivity(id: string, patch: Partial<InsightsActivity>) {
    await supabase.from('insights_activities').update(patch).eq('id', id);
    await load(date, weekStart);
  }

  async function addManual() {
    if (!user || !manual.summary.trim()) return;
    await supabase.from('insights_activities').insert({
      user_id: user.id,
      source: 'manual',
      external_id: `manual-${crypto.randomUUID()}`,
      activity_date: date,
      summary: manual.summary.trim().slice(0, 280),
      domain: manual.domain,
      category: manual.category,
      kind: 'human',
      completed: true,
      mike_minutes: Math.max(0, Math.min(MAX_MIKE_MINUTES, Number(manual.minutes) || 0)),
      review_status: 'reviewed',
    });
    setManual({ ...manual, summary: '' });
    await load(date, weekStart);
  }

  async function answerQuestion(question: InsightsQuestion) {
    const answer = (answerDrafts[question.id] ?? '').trim();
    if (!answer) return;
    await supabase.from('insights_questions').update({
      answer,
      answered_at: new Date().toISOString(),
      answered_by: 'mike',
    }).eq('id', question.id);
    const activity = activities.find((row) => row.id === question.activity_id);
    if (activity) {
      await supabase.from('insights_rules').insert({
        user_id: user?.id,
        match_text: activity.summary.slice(0, 200),
        source: activity.source,
        category: activity.category,
        domain: activity.domain,
        kind: activity.kind,
        task_type: activity.task_type,
        created_from_question_id: question.id,
      });
    }
    await load(date, weekStart);
  }

  async function saveEstimate(row: InsightsTaskEstimate, minutes: number) {
    await supabase.from('insights_task_estimates').update({ manual_minutes: minutes }).eq('id', row.id);
    await load(date, weekStart);
  }

  async function createKey(source: 'claude' | 'openai' | 'other_ai') {
    const res = await fetch('/api/insights/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(source === 'other_ai' ? { source, tool_name: extraToolName } : { source }),
    });
    const body = await res.json() as { key?: string };
    if (body.key) setFreshKey(body.key);
    await load(date, weekStart);
  }

  async function revokeKey(id: string) {
    await fetch(`/api/insights/keys?id=${id}`, { method: 'DELETE' });
    await load(date, weekStart);
  }

  if (authLoading || !ready) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  const metrics = view === 'week' ? weekMetrics : dayMetrics;
  const categoryChart = metrics
    ? INSIGHTS_CATEGORIES.map((category) => ({
      name: CATEGORY_LABELS[category].replace(' & ', ' / '),
      minutes: metrics.byCategory[category],
    })).filter((row) => row.minutes > 0)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Weekly insights</h1>
          <p className="text-sm text-zinc-400 mt-1">Where time went, how much involved AI, and estimated hours saved. All figures are estimates.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => go({ view: 'day' })}
            className={cn('px-3 py-2 rounded-lg text-sm', view === 'day' ? 'bg-blue-600/20 text-blue-400' : 'bg-zinc-800 text-zinc-300')}
          >
            Day
          </button>
          <button
            onClick={() => go({ view: 'week' })}
            className={cn('px-3 py-2 rounded-lg text-sm', view === 'week' ? 'bg-blue-600/20 text-blue-400' : 'bg-zinc-800 text-zinc-300')}
          >
            Week
          </button>
          <Link
            href={`/insights/share?week=${weekStart}`}
            className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-zinc-300 inline-flex items-center gap-2"
          >
            <Share2 size={16} /> Share week
          </Link>
        </div>
      </div>

      {setup && <Card><p className="text-amber-300 text-sm">{setup}</p></Card>}
      {error && <Card><p className="text-red-400 text-sm">{error}</p></Card>}

      <Card>
        <div className="flex items-center justify-between gap-3">
          <button
            className="p-2 text-zinc-400 hover:text-white"
            onClick={() => view === 'week' ? go({ view: 'week', week: shiftDate(weekStart, -7) }) : go({ view: 'day', date: shiftDate(date, -1) })}
          >
            <ChevronLeft />
          </button>
          <div className="text-center">
            <div className="text-white font-medium">
              {view === 'week'
                ? `${weekStart} to ${shiftDate(weekStart, 6)}`
                : date}
            </div>
            <div className="text-xs text-zinc-500">America/Halifax</div>
          </div>
          <button
            className="p-2 text-zinc-400 hover:text-white"
            onClick={() => view === 'week' ? go({ view: 'week', week: shiftDate(weekStart, 7) }) : go({ view: 'day', date: shiftDate(date, 1) })}
          >
            <ChevronRight />
          </button>
        </div>
      </Card>

      {view === 'day' && date && (
        <DailyKpiCard date={date} isToday={date === getToday()} activities={activities} estimates={estimateLookup} />
      )}

      {metrics && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card><div className="text-xs text-zinc-500">Recorded time</div><div className="text-xl text-white mt-1">{formatMinutes(metrics.recordedMinutes)}</div></Card>
            <Card><div className="text-xs text-zinc-500">Unrecorded waking time</div><div className="text-xl text-white mt-1">{formatMinutes(metrics.unrecordedMinutes)}</div></Card>
            <Card><div className="text-xs text-zinc-500">AI share of recorded time</div><div className="text-xl text-white mt-1">{formatShare(metrics.aiShare)}</div></Card>
            <Card><div className="text-xs text-zinc-500">Estimated time saved</div><div className="text-xl text-white mt-1">{formatMinutes(metrics.timeSavedMinutes)}</div></Card>
          </div>

          {view === 'week' && weekDelta && (
            <Card>
              <CardHeader><CardTitle>Week over week</CardTitle></CardHeader>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div><div className="text-zinc-500">Recorded</div><div className="text-white">{deltaLabel(weekDelta.recordedMinutes, ' min')}</div></div>
                <div><div className="text-zinc-500">AI share</div><div className="text-white">{deltaLabel(weekDelta.aiShare * 100, ' pts')}</div></div>
                <div><div className="text-zinc-500">AI work</div><div className="text-white">{deltaLabel(weekDelta.aiWorkMinutes, ' min')}</div></div>
                <div><div className="text-zinc-500">Time saved</div><div className="text-white">{deltaLabel(weekDelta.timeSavedMinutes, ' min')}</div></div>
              </div>
            </Card>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader><CardTitle>Time by category</CardTitle></CardHeader>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChart}>
                    <XAxis dataKey="name" tick={{ fill: '#a1a1aa', fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={70} />
                    <YAxis tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="minutes" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardHeader><CardTitle>Work, personal, and time of day</CardTitle></CardHeader>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-zinc-400">Work</span><span className="text-white">{formatMinutes(metrics.byDomain.work)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Personal</span><span className="text-white">{formatMinutes(metrics.byDomain.personal)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Morning</span><span className="text-white">{formatMinutes(metrics.byTimeOfDay.morning)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Afternoon</span><span className="text-white">{formatMinutes(metrics.byTimeOfDay.afternoon)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Evening</span><span className="text-white">{formatMinutes(metrics.byTimeOfDay.evening)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">AI work completed</span><span className="text-white">{formatMinutes(metrics.aiWorkMinutes)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Automated background</span><span className="text-white">{metrics.automatedCount} tasks, {formatMinutes(metrics.automatedEstimatedMinutes)}</span></div>
              </div>
              <div className="mt-4 text-sm text-zinc-400">
                AI by tool: {Object.entries(metrics.aiByTool).length
                  ? Object.entries(metrics.aiByTool).map(([tool, minutes]) => `${sourceLabel(tool)} ${formatMinutes(minutes)}`).join(' · ')
                  : 'none recorded'}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>AI tools this {view === 'week' ? 'week' : 'day'}</CardTitle></CardHeader>
            {Object.keys(metrics.aiToolBreakdown).length === 0 && (
              <p className="text-sm text-zinc-500">No AI tool tasks recorded for this {view === 'week' ? 'week' : 'day'}.</p>
            )}
            <div className="space-y-3">
              {Object.entries(metrics.aiToolBreakdown)
                .sort((a, b) => b[1].timeSavedMinutes - a[1].timeSavedMinutes || b[1].tasks - a[1].tasks)
                .map(([tool, row]) => (
                  <div key={tool} className="border border-zinc-800 rounded-lg p-3">
                    <div className="text-white text-sm mb-2">{sourceLabel(tool)}</div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
                      <div><div className="text-zinc-500">Tasks</div><div className="text-white">{row.tasks}</div></div>
                      <div><div className="text-zinc-500">Prompting time</div><div className="text-white">{formatMinutes(row.promptingMinutes)}</div></div>
                      <div><div className="text-zinc-500">Estimated work completed</div><div className="text-white">{formatMinutes(row.estimatedWorkMinutes)}</div></div>
                      <div><div className="text-zinc-500">Time saved</div><div className="text-white">{formatMinutes(row.timeSavedMinutes)}</div></div>
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </>
      )}

      {weekStart && (
        <BotTimeSavedPanel weekStart={weekStart} rows={botRows} error={botError} />
      )}

      {view === 'day' && dayMetrics && dayMetrics.missingSources.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Missing sources</CardTitle></CardHeader>
          <p className="text-sm text-amber-300">{missingSourceLabels(dayMetrics.missingSources).join(', ')} {dayStatus ? 'did not arrive for this day.' : 'have no run status for this day yet.'}</p>
          {dayStatus?.sleep_minutes != null && (
            <p className="text-sm text-zinc-400 mt-2">Sleep recorded: {formatMinutes(dayStatus.sleep_minutes)}.</p>
          )}
        </Card>
      )}

      {(view === 'day' ? usableDayNarrative : usableWeekNarrative) && (
        <Card>
          <CardHeader><CardTitle>Stored summary</CardTitle></CardHeader>
          <p className="text-sm text-zinc-300 whitespace-pre-wrap">{view === 'day' ? usableDayNarrative : usableWeekNarrative}</p>
        </Card>
      )}

      {view === 'week' && weekMetrics && weekNarrative && !usableWeekNarrative && (
        <Card>
          <p className="text-sm text-amber-300">The stored weekly summary is older than activities in this week, so the generated summary is shown instead.</p>
        </Card>
      )}

      {view === 'week' && weekMetrics && (
        <Card>
          <CardHeader><CardTitle>Shareable weekly summary</CardTitle></CardHeader>
          <p className="text-sm text-zinc-300 whitespace-pre-wrap">
            {shareNarrative(usableWeekNarrative, weekMetrics, `For the week of ${weekStart}`)}
          </p>
          <div className="flex gap-2 mt-4">
            <Link href={`/insights/share?week=${weekStart}`} className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-zinc-200 inline-flex items-center gap-2">
              <Printer size={16} /> Print / PDF
            </Link>
          </div>
        </Card>
      )}

      {view === 'day' && (
        <Card>
          <CardHeader><CardTitle>Activities</CardTitle></CardHeader>
          <div className="space-y-3">
            {dayActivities.length === 0 && <p className="text-sm text-zinc-500">No activities for this day yet.</p>}
            {dayActivities.map((row) => (
              <div key={row.id} className="border border-zinc-800 rounded-lg p-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div>
                    <div className="text-white text-sm">{row.summary}</div>
                    <div className="text-xs text-zinc-500 mt-1">
                      {KIND_LABELS[row.kind]} · {row.review_status === 'pending' ? 'awaiting review' : 'reviewed'}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2 text-xs">
                      <span className="rounded-full px-2.5 py-1 bg-blue-600/20 text-blue-300">{activitySourceLabel(row)}</span>
                      {row.kind === 'ai_assisted' && activitySavingsLine(row, estimateLookup) && (
                        <span className="rounded-full px-2.5 py-1 bg-emerald-600/20 text-emerald-300">
                          {activitySavingsLine(row, estimateLookup)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    className="text-xs text-zinc-500 hover:text-red-400"
                    onClick={() => patchActivity(row.id, { removed_at: new Date().toISOString(), removed_reason: 'removed on insights page' })}
                  >
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  <select
                    className="bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                    value={row.category}
                    onChange={(event) => patchActivity(row.id, { category: event.target.value as InsightsCategory, review_status: 'reviewed' })}
                  >
                    {INSIGHTS_CATEGORIES.map((category) => (
                      <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>
                    ))}
                  </select>
                  <select
                    className="bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                    value={row.domain}
                    onChange={(event) => patchActivity(row.id, { domain: event.target.value as 'work' | 'personal' })}
                  >
                    <option value="work">Work</option>
                    <option value="personal">Personal</option>
                  </select>
                  <select
                    className="bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                    value={row.kind}
                    onChange={(event) => patchActivity(row.id, { kind: event.target.value as InsightsKind })}
                  >
                    {Object.entries(KIND_LABELS).map(([kind, label]) => (
                      <option key={kind} value={kind}>{label}</option>
                    ))}
                  </select>
                  <label className="text-xs text-zinc-500">
                    Your minutes
                    <input
                      type="number"
                      min={0}
                      max={MAX_MIKE_MINUTES}
                      className="mt-1 w-full bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                      defaultValue={row.mike_minutes}
                      onBlur={(event) => patchActivity(row.id, { mike_minutes: Math.max(0, Math.min(MAX_MIKE_MINUTES, Number(event.target.value) || 0)) })}
                    />
                  </label>
                  <label className="text-xs text-zinc-500">
                    Minutes by hand
                    <input
                      type="number"
                      min={0}
                      max={MAX_ESTIMATED_MANUAL_MINUTES}
                      className="mt-1 w-full bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                      defaultValue={row.estimated_manual_minutes ?? ''}
                      onBlur={(event) => patchActivity(row.id, { estimated_manual_minutes: event.target.value === '' ? null : Math.max(0, Math.min(MAX_ESTIMATED_MANUAL_MINUTES, Number(event.target.value) || 0)) })}
                    />
                  </label>
                  {row.kind === 'ai_assisted' && (
                    <label className="text-xs text-zinc-500">
                      Prompts
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        className="mt-1 w-full bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
                        defaultValue={row.prompt_count ?? ''}
                        onBlur={(event) => patchActivity(row.id, { prompt_count: event.target.value === '' ? null : Math.min(5000, Math.max(0, Math.round(Number(event.target.value)) || 0)) })}
                      />
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <input
              className="lg:col-span-2 bg-zinc-800 text-sm text-white rounded-lg px-3 py-2"
              placeholder="Add manual time"
              value={manual.summary}
              onChange={(event) => setManual({ ...manual, summary: event.target.value })}
            />
            <select
              className="bg-zinc-800 text-sm text-white rounded-lg px-2 py-2"
              value={manual.category}
              onChange={(event) => setManual({ ...manual, category: event.target.value as InsightsCategory })}
            >
              {INSIGHTS_CATEGORIES.map((category) => (
                <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>
              ))}
            </select>
            <input
              type="number"
              className="bg-zinc-800 text-sm text-white rounded-lg px-3 py-2"
              value={manual.minutes}
              onChange={(event) => setManual({ ...manual, minutes: event.target.value })}
            />
            <button onClick={addManual} className="bg-blue-600 text-white rounded-lg text-sm px-3 py-2">Add</button>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Open questions</CardTitle></CardHeader>
        {openQuestions.length === 0 && <p className="text-sm text-zinc-500">No open questions.</p>}
        <div className="space-y-3">
          {openQuestions.map((question) => (
            <div key={question.id} className="border border-zinc-800 rounded-lg p-3">
              <p className="text-sm text-white">{question.question}</p>
              <div className="flex gap-2 mt-2">
                <input
                  className="flex-1 bg-zinc-800 text-sm text-white rounded-lg px-3 py-2"
                  value={answerDrafts[question.id] ?? ''}
                  onChange={(event) => setAnswerDrafts({ ...answerDrafts, [question.id]: event.target.value })}
                  placeholder="Answer"
                />
                <button onClick={() => answerQuestion(question)} className="bg-blue-600 text-white rounded-lg text-sm px-3 py-2">Save</button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Learned rules</CardTitle></CardHeader>
        {rules.length === 0 && <p className="text-sm text-zinc-500">No rules yet. Answering a question creates one.</p>}
        <ul className="space-y-2 text-sm text-zinc-300">
          {rules.map((rule) => (
            <li key={rule.id} className="flex justify-between gap-3">
              <span>{rule.match_text} → {rule.category ? CATEGORY_LABELS[rule.category] : 'unchanged'}</span>
              <button
                className="text-xs text-zinc-500 hover:text-red-400"
                onClick={async () => {
                  await supabase.from('insights_rules').update({ removed_at: new Date().toISOString() }).eq('id', rule.id);
                  await load(date, weekStart);
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader><CardTitle>Task estimates</CardTitle></CardHeader>
        <div className="grid sm:grid-cols-2 gap-2">
          {estimates.map((row) => (
            <label key={row.id} className="flex items-center justify-between gap-3 text-sm text-zinc-300">
              <span>{row.label}</span>
              <input
                type="number"
                className="w-20 bg-zinc-800 text-white rounded-lg px-2 py-1"
                defaultValue={row.manual_minutes}
                onBlur={(event) => saveEstimate(row, Math.max(0, Number(event.target.value) || 0))}
              />
            </label>
          ))}
        </div>
      </Card>

      {user && isInsightsOwner(user.id) && view === 'day' && date && (
        <Card>
          <CardHeader><CardTitle>ChatGPT prompt counts</CardTitle></CardHeader>
          <p className="text-sm text-zinc-400">Select all conversations JSON files from one export. Parsing stays in this browser. Only a total for the selected Halifax day is saved, with no chat text, titles or time estimates. Counts include visible user messages across work and personal chats, including distinct edits.</p>
          <input type="file" accept=".json" multiple disabled={importBusy}
            className="my-3 block max-w-full text-sm"
            onChange={async event => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              setImportPreview(null);
              setImportNote('');
              if (!files.length) return;
              setImportBusy(true);
              try {
                const result = exportedCounts(await Promise.all(files.map(async file => JSON.parse(await file.text()))));
                setImportPreview({ day: date, count: result.days.get(date) ?? 0 });
                if (result.skipped) setImportNote(result.skipped + ' undated messages excluded.');
              } catch { setImportNote('Unable to read the export. Select extracted conversations JSON files.'); }
              finally { setImportBusy(false); }
            }} />
          {importPreview?.day === date && (
            <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm disabled:opacity-50"
              disabled={importBusy || !importPreview.count || importPreview.count > 5000}
              onClick={async () => {
                setImportBusy(true);
                try {
                  const row = countRow(user.id, date, importPreview.count);
                  const existing = await supabase.from('insights_activities').select('id')
                    .eq('user_id', user.id).eq('source', 'openai').eq('activity_date', date)
                    .not('prompt_count','is',null).limit(1);
                  if (existing.error) throw existing.error;
                  if (existing.data?.length) {
                    setImportNote('An OpenAI count already exists for this day. No change made.');
                    return;
                  }
                  const result = await supabase.from('insights_activities').insert(row);
                  if (result.error) throw result.error;
                  setImportNote('Saved the daily count.');
                  setImportPreview(null);
                  await load(date, weekStart);
                } catch { setImportNote('Could not save. Check the selected day before retrying.'); }
                finally { setImportBusy(false); }
              }}>Save {importPreview.count} prompts for {date}</button>
          )}
          <p role="status" className="text-sm text-zinc-400">{importNote}</p>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Intake keys</CardTitle></CardHeader>
        <p className="text-sm text-zinc-400 mb-3">Create a write-only key for Claude, ChatGPT, or another AI tool. The key is shown once. Coach bot keys cannot submit here.</p>
        {freshKey && (
          <div className="mb-3 p-3 rounded-lg bg-zinc-800 text-sm text-white break-all">
            New key: {freshKey}
            <button className="ml-2 text-blue-400" onClick={() => navigator.clipboard.writeText(freshKey)}><Copy size={14} className="inline" /></button>
          </div>
        )}
        <div className="flex gap-2 mb-3">
          <button onClick={() => createKey('claude')} className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-white inline-flex items-center gap-2"><KeyRound size={16} /> Claude key</button>
          <button onClick={() => createKey('openai')} className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-white inline-flex items-center gap-2"><KeyRound size={16} /> ChatGPT key</button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 mb-3">
          <input
            className="flex-1 bg-zinc-800 text-sm text-white rounded-lg px-3 py-2"
            placeholder="Another AI tool name"
            value={extraToolName}
            onChange={(event) => setExtraToolName(event.target.value)}
          />
          <button
            onClick={() => createKey('other_ai')}
            className="px-3 py-2 rounded-lg text-sm bg-zinc-800 text-white inline-flex items-center gap-2"
          >
            <KeyRound size={16} /> Extra AI key
          </button>
        </div>
        <ul className="space-y-2 text-sm">
          {keys.map((key) => (
            <li key={key.id} className="flex justify-between gap-3 text-zinc-300">
              <span>{key.label} · {key.key_prefix}… {key.revoked_at ? '(revoked)' : ''}</span>
              {!key.revoked_at && (
                <button className="text-xs text-zinc-500 hover:text-red-400" onClick={() => revokeKey(key.id)}>Revoke</button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader><CardTitle>Assumptions</CardTitle></CardHeader>
        <ul className="list-disc pl-5 space-y-1 text-sm text-zinc-400">
          {ASSUMPTIONS.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Card>
    </div>
  );
}
