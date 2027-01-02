import { countOnly } from './chatgpt-counts.ts';
import { shiftDate } from '../utils.ts';
import {
  DEFAULT_SLEEP_MINUTES,
  INSIGHTS_AI_SOURCES,
  INSIGHTS_CATEGORIES,
  INSIGHTS_DAY_SOURCES,
  INSIGHTS_TIME_ZONE,
  MAX_ESTIMATED_MANUAL_MINUTES,
  aiToolKey,
  sourceLabel,
  type InsightsCategory,
  type InsightsDaySource,
} from './constants.ts';
import { effectiveCategory } from './category.ts';
import type {
  AiToolBreakdown,
  DailyKpis,
  DayMetrics,
  InsightsActivity,
  InsightsDayStatus,
  InsightsTaskEstimate,
  PeriodMetrics,
  TimeOfDay,
  WeekMetrics,
} from './types.ts';

type Slot = {
  category: InsightsCategory;
  domain: 'work' | 'personal';
  kind: 'human' | 'ai_assisted';
  source: string;
  priority: number;
};

function emptyCategoryMap(): Record<InsightsCategory, number> {
  return Object.fromEntries(INSIGHTS_CATEGORIES.map((key) => [key, 0])) as Record<InsightsCategory, number>;
}

function halifaxParts(iso: string): { date: string; minute: number } | null {
  const instant = new Date(iso);
  if (!Number.isFinite(instant.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: INSIGHTS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  let hour = Number(pick('hour'));
  const minute = Number(pick('minute'));
  if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour === 24) hour = 0;
  return { date: `${year}-${month}-${day}`, minute: hour * 60 + minute };
}

export function timeOfDayForMinute(minute: number): TimeOfDay {
  if (minute >= 5 * 60 && minute < 12 * 60) return 'morning';
  if (minute >= 12 * 60 && minute < 17 * 60) return 'afternoon';
  return 'evening';
}

function clampEstimate(minutes: number): number {
  return Math.max(0, Math.min(MAX_ESTIMATED_MANUAL_MINUTES, minutes));
}

export function estimateMinutes(
  activity: Pick<InsightsActivity, 'estimated_manual_minutes' | 'task_type'>,
  estimates: Record<string, number>,
): number {
  if (typeof activity.estimated_manual_minutes === 'number') {
    return clampEstimate(activity.estimated_manual_minutes);
  }
  if (activity.task_type && estimates[activity.task_type] != null) {
    return clampEstimate(estimates[activity.task_type]);
  }
  return clampEstimate(estimates.other ?? 0);
}

/** True when the row has a stored by-hand estimate or a matching task-type default. */
export function hasManualEstimate(
  activity: Pick<InsightsActivity, 'estimated_manual_minutes' | 'task_type'>,
  estimates: Record<string, number>,
): boolean {
  if (typeof activity.estimated_manual_minutes === 'number') return true;
  return Boolean(activity.task_type && estimates[activity.task_type] != null);
}

export function byHandMinutes(
  activity: Pick<InsightsActivity, 'estimated_manual_minutes' | 'task_type'>,
  estimates: Record<string, number>,
): number | null {
  if (!hasManualEstimate(activity, estimates)) return null;
  if (typeof activity.estimated_manual_minutes === 'number') {
    return clampEstimate(activity.estimated_manual_minutes);
  }
  return clampEstimate(estimates[activity.task_type as string]);
}

/**
 * Minutes saved by one activity.
 * saved = by-hand estimate − prompting minutes, floored at 0.
 * Only completed AI-assisted work outside leisure, with an estimate, saves time.
 * The generic "other" fallback is not treated as an estimate.
 */
export function savedMinutes(
  activity: Pick<InsightsActivity, 'kind' | 'completed' | 'category' | 'suggested_category' | 'mike_minutes' | 'estimated_manual_minutes' | 'task_type'>,
  estimates: Record<string, number>,
): number {
  if (!activity.completed || activity.kind !== 'ai_assisted') return 0;
  if (effectiveCategory(activity) === 'leisure_curiosity') return 0;
  const byHand = byHandMinutes(activity, estimates);
  if (byHand == null) return 0;
  return Math.max(0, byHand - activity.mike_minutes);
}

export function activitySavingsLine(
  activity: Pick<InsightsActivity, 'kind' | 'completed' | 'category' | 'suggested_category' | 'mike_minutes' | 'estimated_manual_minutes' | 'task_type'>,
  estimates: Record<string, number>,
): string | null {
  if (activity.kind !== 'ai_assisted') return null;
  const prompting = Math.max(0, activity.mike_minutes);
  const byHand = byHandMinutes(activity, estimates);
  const leisure = effectiveCategory(activity) === 'leisure_curiosity';
  if (!activity.completed) {
    if (byHand != null && !leisure) {
      return `${byHand} min by hand · ${prompting} min prompting · saved when finished`;
    }
    return `${prompting} min prompting`;
  }
  if (leisure || byHand == null) return null;
  const saved = savedMinutes(activity, estimates);
  return `${byHand} min by hand · ${prompting} min prompting · ${saved} min saved`;
}

function emptyToolBreakdown(): AiToolBreakdown {
  return { tasks: 0, promptingMinutes: 0, estimatedWorkMinutes: 0, timeSavedMinutes: 0 };
}

function addToolStats(
  metrics: PeriodMetrics,
  activity: InsightsActivity,
  estimates: Record<string, number>,
) {
  if (activity.kind !== 'ai_assisted' && activity.kind !== 'automated') return;
  if (!(INSIGHTS_AI_SOURCES as readonly string[]).includes(activity.source)) return;
  const key = aiToolKey(activity);
  const row = metrics.aiToolBreakdown[key] ?? emptyToolBreakdown();
  row.tasks += 1;
  row.promptingMinutes += activity.mike_minutes;
  if (activity.completed) {
    row.estimatedWorkMinutes += estimateMinutes(activity, estimates);
  }
  row.timeSavedMinutes += savedMinutes(activity, estimates);
  metrics.aiToolBreakdown[key] = row;
}

/**
 * Task counts cover every AI task. Involvement, manual equivalent and saved
 * cover the same set, completed AI-assisted work outside leisure, so they compare.
 */
export function dailyKpis(date: string, activities: InsightsActivity[], estimates: Record<string, number>): DailyKpis {
  const all = activities.filter((row) => !row.removed_at && row.activity_date === date && row.kind !== 'human');
  const rows = all.filter(row => !countOnly(row));
  const prompted = rows.filter((row) => row.kind === 'ai_assisted');
  const hasOpenAI = prompted.some(row => row.source === 'openai' && row.prompt_count != null);
  const counted = all.filter(row => row.kind === 'ai_assisted' && row.prompt_count != null && !(hasOpenAI && countOnly(row)));
  const measured = prompted.filter((row) => row.completed && effectiveCategory(row) !== 'leisure_curiosity');
  const sum = (list: InsightsActivity[], pick: (row: InsightsActivity) => number) => list.reduce((total, row) => total + pick(row), 0);
  const involvementMinutes = sum(measured, (row) => row.mike_minutes);
  const manualMinutes = sum(measured, (row) => estimateMinutes(row, estimates));
  return {
    prompts: counted.length ? sum(counted, (row) => row.prompt_count ?? 0) : null,
    tasksWithPrompts: counted.filter(row => !countOnly(row)).length,
    promptedTasks: prompted.length,
    tasks: rows.length,
    completed: rows.filter((row) => row.completed).length,
    automated: rows.length - prompted.length,
    involvementMinutes,
    manualMinutes,
    savedMinutes: sum(measured, (row) => savedMinutes(row, estimates)),
    multiplier: involvementMinutes > 0 ? manualMinutes / involvementMinutes : null,
  };
}

/** Average of the 7 days ending on `date`. Days with nothing recorded are left out. */
export function averageKpis(date: string, activities: InsightsActivity[], estimates: Record<string, number>): { days: number; kpis: DailyKpis } {
  const recorded = new Set(activities.filter((row) => !row.removed_at).map((row) => row.activity_date));
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(date, -index))
    .filter((day) => recorded.has(day))
    .map((day) => dailyKpis(day, activities, estimates));
  const mean = (list: DailyKpis[], pick: (row: DailyKpis) => number) => (list.length ? list.reduce((total, row) => total + pick(row), 0) / list.length : 0);
  const withPrompts = days.filter((day) => day.prompts != null);
  const involvementMinutes = mean(days, (day) => day.involvementMinutes);
  const manualMinutes = mean(days, (day) => day.manualMinutes);
  return {
    days: days.length,
    kpis: {
      prompts: withPrompts.length ? mean(withPrompts, (day) => day.prompts ?? 0) : null,
      tasksWithPrompts: mean(days, (day) => day.tasksWithPrompts),
      promptedTasks: mean(days, (day) => day.promptedTasks),
      tasks: mean(days, (day) => day.tasks),
      completed: mean(days, (day) => day.completed),
      automated: mean(days, (day) => day.automated),
      involvementMinutes,
      manualMinutes,
      savedMinutes: mean(days, (day) => day.savedMinutes),
      multiplier: involvementMinutes > 0 ? manualMinutes / involvementMinutes : null,
    },
  };
}

export function estimatesMap(rows: InsightsTaskEstimate[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const row of rows) {
    if (row.removed_at) continue;
    map[row.task_type] = row.manual_minutes;
  }
  return map;
}

function occupyRange(
  activity: InsightsActivity,
  date: string,
): { start: number; length: number } | null {
  if (!activity.started_at) return null;
  const start = halifaxParts(activity.started_at);
  if (!start) return null;
  let duration = activity.mike_minutes;
  if (activity.ended_at) {
    const end = halifaxParts(activity.ended_at);
    if (end) {
      const startMs = new Date(activity.started_at).getTime();
      const endMs = new Date(activity.ended_at).getTime();
      const clock = Math.max(0, Math.round((endMs - startMs) / 60000));
      duration = activity.mike_minutes > 0 ? Math.min(activity.mike_minutes, clock || activity.mike_minutes) : clock;
    }
  }
  if (duration <= 0) return null;

  let startMinute = start.minute;
  if (start.date < date) startMinute = 0;
  if (start.date > date) return null;
  const length = Math.min(duration, 1440 - startMinute);
  if (length <= 0) return null;
  return { start: startMinute, length };
}

function addUntimed(
  metrics: PeriodMetrics,
  activity: InsightsActivity,
  minutes: number,
) {
  if (minutes <= 0) return;
  metrics.recordedMinutes += minutes;
  metrics.byCategory[effectiveCategory(activity)] += minutes;
  metrics.byDomain[activity.domain] += minutes;
  metrics.byTimeOfDay.afternoon += minutes;
  if (activity.kind === 'ai_assisted') {
    metrics.aiMinutes += minutes;
    const tool = aiToolKey(activity);
    metrics.aiByTool[tool] = (metrics.aiByTool[tool] ?? 0) + minutes;
  }
}

function finalize(metrics: PeriodMetrics) {
  metrics.unrecordedMinutes = Math.max(0, metrics.wakingMinutes - metrics.recordedMinutes);
  metrics.aiShare = metrics.recordedMinutes > 0 ? metrics.aiMinutes / metrics.recordedMinutes : 0;
}

function emptyMetrics(sleepMinutes: number | null): PeriodMetrics {
  const assumed = sleepMinutes == null;
  const sleep = assumed ? DEFAULT_SLEEP_MINUTES : Math.max(0, Math.min(1440, sleepMinutes));
  return {
    recordedMinutes: 0,
    unrecordedMinutes: 0,
    wakingMinutes: Math.max(0, 1440 - sleep),
    sleepMinutes: sleep,
    sleepAssumed: assumed,
    byCategory: emptyCategoryMap(),
    byDomain: { work: 0, personal: 0 },
    byTimeOfDay: { morning: 0, afternoon: 0, evening: 0 },
    aiMinutes: 0,
    aiShare: 0,
    aiByTool: {},
    aiToolBreakdown: {},
    aiWorkMinutes: 0,
    mikeMinutesOnAi: 0,
    timeSavedMinutes: 0,
    automatedCount: 0,
    automatedEstimatedMinutes: 0,
    automatedMikeMinutes: 0,
  };
}

export function aggregateDay(
  date: string,
  activities: InsightsActivity[],
  status: InsightsDayStatus | null,
  estimates: Record<string, number>,
): DayMetrics {
  const live = activities.filter((row) => !countOnly(row) && !row.removed_at && row.activity_date === date);
  const metrics = emptyMetrics(status?.sleep_minutes ?? null);
  const slots: Array<Slot | null> = Array.from({ length: 1440 }, () => null);

  for (const activity of live) {
    const category = effectiveCategory(activity);
    const estimate = estimateMinutes(activity, estimates);

    if (activity.kind === 'automated') {
      metrics.automatedCount += 1;
      metrics.automatedMikeMinutes += activity.mike_minutes;
      if (activity.completed) metrics.automatedEstimatedMinutes += estimate;
    }

    if (activity.completed && (activity.kind === 'ai_assisted' || activity.kind === 'automated')) {
      metrics.aiWorkMinutes += estimate;
    }

    // Time saved is for AI-assisted tasks Mike initiated. Automated background
    // work is reported separately. Leisure & curiosity saves nothing.
    if (activity.completed && activity.kind === 'ai_assisted') {
      metrics.mikeMinutesOnAi += activity.mike_minutes;
      metrics.timeSavedMinutes += savedMinutes(activity, estimates);
    }

    addToolStats(metrics, activity, estimates);

    if (activity.kind === 'automated') continue;

    const range = occupyRange(activity, date);
    if (!range) {
      addUntimed(metrics, activity, activity.mike_minutes);
      continue;
    }

    const priority = activity.kind === 'ai_assisted' ? 2 : 1;
    for (let i = 0; i < range.length; i += 1) {
      const minute = range.start + i;
      const current = slots[minute];
      if (!current || priority > current.priority) {
        slots[minute] = {
          category,
          domain: activity.domain,
          kind: activity.kind,
          source: aiToolKey(activity),
          priority,
        };
      }
    }
  }

  for (let minute = 0; minute < 1440; minute += 1) {
    const slot = slots[minute];
    if (!slot) continue;
    metrics.recordedMinutes += 1;
    metrics.byCategory[slot.category] += 1;
    metrics.byDomain[slot.domain] += 1;
    metrics.byTimeOfDay[timeOfDayForMinute(minute)] += 1;
    if (slot.kind === 'ai_assisted') {
      metrics.aiMinutes += 1;
      metrics.aiByTool[slot.source] = (metrics.aiByTool[slot.source] ?? 0) + 1;
    }
  }

  finalize(metrics);

  const sources = status?.sources ?? {};
  const arrivedSources = INSIGHTS_DAY_SOURCES.filter((source) => sources[source] === 'arrived');
  const missingSources = INSIGHTS_DAY_SOURCES.filter((source) => sources[source] !== 'arrived');

  return {
    ...metrics,
    date,
    arrivedSources,
    missingSources: status ? missingSources : [...INSIGHTS_DAY_SOURCES],
  };
}

function addPeriod(into: PeriodMetrics, day: PeriodMetrics) {
  into.recordedMinutes += day.recordedMinutes;
  into.unrecordedMinutes += day.unrecordedMinutes;
  into.wakingMinutes += day.wakingMinutes;
  into.sleepMinutes += day.sleepMinutes;
  into.sleepAssumed = into.sleepAssumed || day.sleepAssumed;
  for (const key of INSIGHTS_CATEGORIES) into.byCategory[key] += day.byCategory[key];
  into.byDomain.work += day.byDomain.work;
  into.byDomain.personal += day.byDomain.personal;
  into.byTimeOfDay.morning += day.byTimeOfDay.morning;
  into.byTimeOfDay.afternoon += day.byTimeOfDay.afternoon;
  into.byTimeOfDay.evening += day.byTimeOfDay.evening;
  into.aiMinutes += day.aiMinutes;
  for (const [tool, minutes] of Object.entries(day.aiByTool)) {
    into.aiByTool[tool] = (into.aiByTool[tool] ?? 0) + minutes;
  }
  for (const [tool, row] of Object.entries(day.aiToolBreakdown)) {
    const current = into.aiToolBreakdown[tool] ?? emptyToolBreakdown();
    current.tasks += row.tasks;
    current.promptingMinutes += row.promptingMinutes;
    current.estimatedWorkMinutes += row.estimatedWorkMinutes;
    current.timeSavedMinutes += row.timeSavedMinutes;
    into.aiToolBreakdown[tool] = current;
  }
  into.aiWorkMinutes += day.aiWorkMinutes;
  into.mikeMinutesOnAi += day.mikeMinutesOnAi;
  into.timeSavedMinutes += day.timeSavedMinutes;
  into.automatedCount += day.automatedCount;
  into.automatedEstimatedMinutes += day.automatedEstimatedMinutes;
  into.automatedMikeMinutes += day.automatedMikeMinutes;
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => shiftDate(weekStart, index));
}

export function aggregateWeek(
  weekStart: string,
  activities: InsightsActivity[],
  statuses: InsightsDayStatus[],
  estimates: Record<string, number>,
  throughDate?: string,
): WeekMetrics {
  const weekEnd = shiftDate(weekStart, 6);
  const last = throughDate && throughDate < weekEnd ? throughDate : weekEnd;
  const days: DayMetrics[] = [];
  const totals = emptyMetrics(0);
  totals.sleepAssumed = false;
  totals.wakingMinutes = 0;
  totals.sleepMinutes = 0;

  for (const date of weekDates(weekStart)) {
    if (date > last) break;
    const status = statuses.find((row) => row.status_date === date && !row.removed_at) ?? null;
    const day = aggregateDay(date, activities, status, estimates);
    days.push(day);
    addPeriod(totals, day);
  }

  finalize(totals);
  return { ...totals, weekStart, weekEnd, days };
}

export function compareWeeks(current: PeriodMetrics, previous: PeriodMetrics) {
  return {
    recordedMinutes: current.recordedMinutes - previous.recordedMinutes,
    aiShare: current.aiShare - previous.aiShare,
    aiWorkMinutes: current.aiWorkMinutes - previous.aiWorkMinutes,
    timeSavedMinutes: current.timeSavedMinutes - previous.timeSavedMinutes,
    unrecordedMinutes: current.unrecordedMinutes - previous.unrecordedMinutes,
  };
}

export function formatMinutes(total: number): string {
  const minutes = Math.max(0, Math.round(total));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} hr`;
  return `${hours} hr ${rest} min`;
}

export function formatShare(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export function missingSourceLabels(sources: InsightsDaySource[]): string[] {
  const labels: Record<InsightsDaySource, string> = {
    grok: 'Grok',
    claude: 'Claude',
    openai: 'ChatGPT',
    google_calendar: 'Google Calendar',
    nextcloud: 'Work calendar',
  };
  return sources.map((source) => labels[source] ?? sourceLabel(source));
}
