import { z } from 'zod';
import { shiftDate, toNumber } from './utils.ts';

/**
 * Sleep parsing for the coach. A message is free text. The regex covers the
 * phrasings people actually send, and log_sleep uses the same fields so the
 * model can record a phrasing the regex missed.
 *
 * OpenAI strict mode (AI Gateway) requires every tool property to be listed in
 * `required` and to allow null. Do not mark these fields optional.
 *
 * The saved row is only user_id, date, and sleep_hours. An upsert leaves
 * weight, steps, and the other daily columns untouched.
 *
 * No date means today in America/Halifax. "last night" is also today: sleep
 * is stored on the morning you woke up. "yesterday" and a real YYYY-MM-DD
 * on or before today are honored.
 */

const NUM = String.raw`(\d{1,2}(?:\.\d+)?)`;
const SLEEP_VERB = String.raw`\b(?:slept|sleep(?:ing)?|asleep)\b`;
const DURATION_LEAD = String.raw`(?:\s+(?:for|about|around|roughly|of|was|is))?\s*[:=]?\s*`;
const HOUR_UNIT = String.raw`(?:hours?|hrs?|h)`;
const MINUTE_UNIT = String.raw`(?:minutes?|mins?|m)`;

const SPELLED_DURATION = new RegExp(
  SLEEP_VERB + DURATION_LEAD + NUM + String.raw`\s*${HOUR_UNIT}\b(?:\s*(?:,|and)?\s*${NUM}\s*${MINUTE_UNIT}\b)?`,
  'i',
);
const COMPACT_DURATION = new RegExp(
  SLEEP_VERB + DURATION_LEAD + NUM + String.raw`\s*h(?:\s*${NUM}\s*m)?\b`,
  'i',
);
const MINUTES_ONLY = new RegExp(
  SLEEP_VERB + DURATION_LEAD + NUM + String.raw`\s*${MINUTE_UNIT}\b`,
  'i',
);

const BED_LABEL = /\b(?:went\s+to\s+bed|in\s+bed|to\s+bed|bedtime|bed)\b(?:\s+(?:at|was|is|around|about))?/gi;
const UP_LABEL = /\b(?:woke\s+up|woken\s+up|wake\s+up|got\s+up|woke|out\s+of\s+bed|up)\b(?:\s+(?:at|was|is|around|about))?/gi;
const AWAKE_DURATION = new RegExp(
  String.raw`\b(?:lay\s+awake|laid\s+awake|was\s+awake|awake)\s+(?:for\s+)?(\d{1,3}(?:\.\d+)?)\s*(${HOUR_UNIT}|${MINUTE_UNIT})\b`,
  'i',
);
const AMBIGUOUS_DAY = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|last\s+week|last\s+month|\d+\s+days?\s+ago)\b/i;

export const LOG_SLEEP_DESCRIPTION = 'Record hours asleep. Use the asleep time, already minus any awake minutes, rounded to 0.1. "slept 9h 55m", "sleep 9.9 h", "slept 9 hours 55 minutes", and "sleep: 7.5 hours" are hours. "bed 8:30 PM, up 6:40 AM, awake 15 min" is the time in bed minus awake minutes. date is YYYY-MM-DD in Halifax; null means today. "last night" is also today, the wake-up date. Both fields are required; use null for hours only when they did not state a duration. This writes sleep_hours and no other column.';

export const SLEEP_COACH_RULES = 'When they report sleep, record sleep_hours with log_sleep unless this message already saved it. Phrasings include "slept 9h 55m", "sleep 9.9 h", "slept 9 hours 55 minutes", "sleep: 7.5 hours", and "bed 8:30 PM, up 6:40 AM, awake 15 min" (time in bed minus awake minutes). Round to 0.1 hours. No date means today in Halifax. "last night" is also today, the wake-up date. "yesterday" and YYYY-MM-DD are real dates. Confirm the hours and the date. Do not change weight or any other daily field. When they ask how they slept, answer from get_status today.sleep_hours. If sleep_hours is null, say sleep is not recorded for that day.';

export const logSleepSchema = z.object({
  hours: z.number().nullable().describe('Hours asleep, rounded to 0.1. 9.9 for "slept 9h 55m" or "sleep 9.9 h". Null if they did not state a duration.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().describe('YYYY-MM-DD in Halifax time. Null for today. "last night" is today, the wake-up date.'),
});

export type SleepSave = {
  date: string;
  hours: number;
};

export type SleepPlan = {
  hours: number | null;
  date: string;
  /** True when this message states a duration and an unambiguous day, so it can be saved before the model replies. */
  saveNow: boolean;
};

type ClockHit = { minutes: number };

export function roundSleepHours(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value * 10) / 10;
  if (rounded < 0.1 || rounded > 24) return null;
  return rounded;
}

export function isSleepQuestion(message: string): boolean {
  const text = message.trim();
  if (text.includes('?')) return true;
  return /^(?:what|whats|what's|when|where|why|how|did|do|does|is|was|were|show|tell|any|have|can|could)\b/i.test(text);
}

function isYmd(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && shiftDate(value, 0) === value;
}

function explicitDate(message: string, today: string): string | null {
  const iso = message.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (!iso || !isYmd(iso[1]) || iso[1] > today) return null;
  return iso[1];
}

export function hasAmbiguousSleepDate(message: string, today: string): boolean {
  if (AMBIGUOUS_DAY.test(message)) return true;
  const iso = message.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return !!iso && explicitDate(message, today) == null;
}

/** Wake-up date. "last night" is today. "yesterday" is the previous Halifax day. */
export function sleepDate(message: string, today: string): string {
  if (/\byesterday\b/i.test(message)) return shiftDate(today, -1);
  return explicitDate(message, today) ?? today;
}

function isGoalSleep(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 40), index);
  if (/\b(?:but|however|actually|though)\b/i.test(before)) return false;
  return /\b(?:want(?:ed)?|goal|target|aim(?:ing)?|hoping|hope|should|need(?:\s+to)?|try(?:ing)?\s+to|plan(?:ning)?\s+to)\b/i.test(before);
}

function hoursFromParts(hours: number, minutes: number): number | null {
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 24 || minutes < 0 || minutes >= 60) return null;
  return hours + minutes / 60;
}

function firstDuration(text: string, pattern: RegExp, read: (match: RegExpExecArray) => number | null): number | null {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (isGoalSleep(text, match.index)) continue;
    const hours = read(match);
    if (hours == null) continue;
    const rounded = roundSleepHours(hours);
    if (rounded != null) return rounded;
  }
  return null;
}

function statedHours(text: string): number | null {
  const spelled = firstDuration(text, SPELLED_DURATION, (match) => hoursFromParts(Number(match[1]), match[2] == null ? 0 : Number(match[2])));
  if (spelled != null) return spelled;
  const compact = firstDuration(text, COMPACT_DURATION, (match) => hoursFromParts(Number(match[1]), match[2] == null ? 0 : Number(match[2])));
  if (compact != null) return compact;
  return firstDuration(text, MINUTES_ONLY, (match) => {
    const minutes = Number(match[1]);
    if (!Number.isFinite(minutes) || minutes <= 0) return null;
    return minutes / 60;
  });
}

function clockMinutes(hour: number, minute: number, ampm: string | null): number | null {
  if (minute < 0 || minute > 59) return null;
  if (ampm) {
    if (hour < 1 || hour > 12) return null;
    const base = hour % 12;
    const normalized = /^p/i.test(ampm) ? base + 12 : base;
    return normalized * 60 + minute;
  }
  if (hour < 0 || hour > 23) return null;
  return hour * 60 + minute;
}

function readClock(text: string, from: number): ClockHit | null {
  const slice = text.slice(from);
  const twelve = /^\s*[:=]?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(slice);
  if (twelve) {
    const minutes = clockMinutes(Number(twelve[1]), twelve[2] ? Number(twelve[2]) : 0, twelve[3].replace(/\./g, ''));
    return minutes == null ? null : { minutes };
  }
  const twentyFour = /^\s*[:=]?\s*([01]?\d|2[0-3]):([0-5]\d)\b/.exec(slice);
  if (twentyFour) {
    const minutes = clockMinutes(Number(twentyFour[1]), Number(twentyFour[2]), null);
    return minutes == null ? null : { minutes };
  }
  return null;
}

function findLabeledClock(text: string, label: RegExp): number | null {
  const re = new RegExp(label.source, label.flags.includes('g') ? label.flags : `${label.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const clock = readClock(text, match.index + match[0].length);
    if (clock) return clock.minutes;
  }
  return null;
}

function awakeMinutes(text: string): number {
  const match = AWAKE_DURATION.exec(text);
  if (!match || isGoalSleep(text, match.index)) return 0;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0) return 0;
  return /^h/i.test(match[2]) ? value * 60 : value;
}

function bedWakeHours(text: string): number | null {
  const bed = findLabeledClock(text, BED_LABEL);
  const up = findLabeledClock(text, UP_LABEL);
  if (bed == null || up == null) return null;
  let span = up - bed;
  if (span <= 0) span += 24 * 60;
  const asleep = span - awakeMinutes(text);
  if (asleep <= 0) return null;
  return asleep / 60;
}

export function parseSleepHours(message: string): number | null {
  const text = message.trim();
  return statedHours(text) ?? roundSleepHours(bedWakeHours(text) ?? Number.NaN);
}

export function planSleep(message: string, today: string): SleepPlan {
  const hours = parseSleepHours(message);
  const saveNow = hours != null && !isSleepQuestion(message) && !hasAmbiguousSleepDate(message, today);
  return { hours, date: sleepDate(message, today), saveNow };
}

export function sleepRow(userId: string, date: string, hours: number): { user_id: string; date: string; sleep_hours: number } {
  return { user_id: userId, date, sleep_hours: hours };
}

export function sleepSystemHint(message: string, plan: SleepPlan): string {
  if (plan.hours == null || isSleepQuestion(message)) return '';
  const hours = plan.hours.toFixed(1);
  if (plan.saveNow) {
    return `\n- This message's sleep is already saved for ${plan.date}: ${hours} hours in sleep_hours only. Other daily fields were not changed. Confirm the hours and the date. Do not log the sleep again.`;
  }
  return `\n- Call log_sleep with hours ${hours}. The day was not unambiguous; pass YYYY-MM-DD, or null for today. "last night" is today. Confirm the hours and the date. Write sleep_hours only.`;
}

function format1(value: number): string {
  return roundSleepHours(value)?.toFixed(1) ?? value.toFixed(1);
}

export function sleepConfirmation(hours: number, date: string): string {
  return `Saved ${format1(hours)} hours of sleep for ${date}.`;
}

function mentionsSleepHours(text: string, hours: number): boolean {
  const shown = format1(hours);
  if (text.includes(shown)) return true;
  const [whole, frac] = shown.split('.');
  if (frac === '0') return new RegExp(`(?<![\\d.])${whole}\\s*(?:hours?|hrs?|h)\\b`, 'i').test(text);
  return false;
}

export function withSleepConfirmation(reply: string, saved: SleepSave | null | undefined): string {
  if (!saved) return reply.trim();
  const sentence = sleepConfirmation(saved.hours, saved.date);
  const base = reply.trim();
  if (!base || base === 'Done.') return sentence;
  if (mentionsSleepHours(base, saved.hours) && base.includes(saved.date)) return base;
  return `${base} ${sentence}`;
}

export function sleepFromOutput(output: unknown): SleepSave | null {
  if (!output || typeof output !== 'object') return null;
  const row = output as { ok?: unknown; saved?: unknown };
  if (row.ok !== true || !row.saved || typeof row.saved !== 'object') return null;
  const saved = row.saved as Record<string, unknown>;
  const date = typeof saved.date === 'string' ? saved.date : '';
  const hours = roundSleepHours(toNumber(saved.sleep_hours) ?? Number.NaN);
  if (!isYmd(date) || hours == null) return null;
  return { date, hours };
}

export function lastSleepLog(toolResults: readonly { toolName?: string; output?: unknown }[]): SleepSave | null {
  let found: SleepSave | null = null;
  for (const result of toolResults) {
    if (result.toolName !== 'log_sleep') continue;
    const parsed = sleepFromOutput(result.output);
    if (parsed) found = parsed;
  }
  return found;
}
