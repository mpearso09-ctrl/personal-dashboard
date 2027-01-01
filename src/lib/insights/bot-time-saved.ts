import { shiftDate } from '../utils.ts';

export type BotTimeSavedMinutesSource = 'default' | 'mike';

export type BotTimeSavedRow = {
  id: string;
  user_id: string;
  activity_date: string;
  bot: string;
  task_type: string;
  count: number;
  minutes_each: number | string;
  minutes_source: BotTimeSavedMinutesSource | string;
  minutes_saved: number | string | null;
  updated_at: string;
  removed_at: string | null;
};

export type BotTimeSavedBreakdown = {
  name: string;
  hours: number;
};

export type BotTimeSavedSummary = {
  weekHours: number;
  totalHours: number;
  weekByBot: BotTimeSavedBreakdown[];
  totalByBot: BotTimeSavedBreakdown[];
  weekByTaskType: BotTimeSavedBreakdown[];
  totalByTaskType: BotTimeSavedBreakdown[];
  usesDefaultMinutes: boolean;
  empty: boolean;
};

function asNumber(value: number | string | null | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function minutesSaved(row: BotTimeSavedRow): number {
  if (row.minutes_saved != null && row.minutes_saved !== '') {
    return asNumber(row.minutes_saved);
  }
  return asNumber(row.count) * asNumber(row.minutes_each);
}

function hoursFromMinutes(minutes: number): number {
  return minutes / 60;
}

function addHours(map: Map<string, number>, name: string, hours: number) {
  map.set(name, (map.get(name) ?? 0) + hours);
}

function sortedBreakdown(map: Map<string, number>): BotTimeSavedBreakdown[] {
  return [...map.entries()]
    .map(([name, hours]) => ({ name, hours }))
    .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
}

function liveRows(rows: BotTimeSavedRow[]): BotTimeSavedRow[] {
  return rows.filter((row) => !row.removed_at);
}

/**
 * Roll up bot time-saved rows for the Monday-Sunday week starting on `weekStart`,
 * plus all-time totals. Soft-removed rows are ignored.
 */
export function aggregateBotTimeSaved(
  rows: BotTimeSavedRow[],
  weekStart: string,
): BotTimeSavedSummary {
  const live = liveRows(rows);
  const weekEnd = shiftDate(weekStart, 6);
  const weekByBot = new Map<string, number>();
  const totalByBot = new Map<string, number>();
  const weekByTaskType = new Map<string, number>();
  const totalByTaskType = new Map<string, number>();
  let weekMinutes = 0;
  let totalMinutes = 0;
  let usesDefaultMinutes = false;

  for (const row of live) {
    const hours = hoursFromMinutes(minutesSaved(row));
    const minutes = hours * 60;
    totalMinutes += minutes;
    addHours(totalByBot, row.bot, hours);
    addHours(totalByTaskType, row.task_type, hours);
    if (row.minutes_source === 'default') usesDefaultMinutes = true;
    if (row.activity_date >= weekStart && row.activity_date <= weekEnd) {
      weekMinutes += minutes;
      addHours(weekByBot, row.bot, hours);
      addHours(weekByTaskType, row.task_type, hours);
    }
  }

  return {
    weekHours: hoursFromMinutes(weekMinutes),
    totalHours: hoursFromMinutes(totalMinutes),
    weekByBot: sortedBreakdown(weekByBot),
    totalByBot: sortedBreakdown(totalByBot),
    weekByTaskType: sortedBreakdown(weekByTaskType),
    totalByTaskType: sortedBreakdown(totalByTaskType),
    usesDefaultMinutes,
    empty: live.length === 0,
  };
}

export function formatBotHours(hours: number): string {
  return `${hours.toFixed(1)} hrs`;
}
