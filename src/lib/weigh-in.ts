import { z } from 'zod';
import { kgToLbs } from './challenge-plan.ts';
import { shiftDate, toNumber } from './utils.ts';

/**
 * Weigh-in parsing for the coach. The bot message is free text. A regex pulls
 * weight, body fat, visceral fat, and scale out of the phrasings people
 * actually send, and the check-in tool uses the same fields so the model can
 * record a phrasing the regex missed.
 *
 * OpenAI strict mode (AI Gateway) requires every tool property to be listed in
 * `required` and to allow null. Do not mark these fields optional.
 *
 * Saved rows only include fields the person stated. An upsert of body fat
 * alone leaves weight_lbs untouched, and a weight alone leaves body_fat_pct.
 */

const NUM = String.raw`(\d{1,2}(?:\.\d+)?)(?!\d)`;
const PCT = String.raw`\s*(?:%|percent\b)?`;

const VISCERAL_PATTERNS = [
  new RegExp(String.raw`\bvisceral[\s-]*fat(?:\s*(?:%|percentage\b|percent\b|pct\b))?(?:\s+(?:is|was|of|at))?\s*[:=]?\s*${NUM}${PCT}`, 'i'),
  new RegExp(String.raw`\b${NUM}\s*(?:%|percent\b)\s*visceral[\s-]*fat\b`, 'i'),
  new RegExp(String.raw`\bvf(?:\s*(?:%|percentage\b|percent\b|pct\b))?(?:\s+(?:is|was|of|at))?\s*[:=]?\s*${NUM}${PCT}`, 'i'),
  new RegExp(String.raw`\b${NUM}\s*(?:%|percent\b)\s*vf\b`, 'i'),
];

const BODY_FAT_PATTERNS = [
  new RegExp(String.raw`\bbody[\s-]*fat(?:\s*(?:%|percentage\b|percent\b|pct\b))?(?:\s+(?:is|was|of|at))?\s*[:=]?\s*${NUM}${PCT}`, 'i'),
  new RegExp(String.raw`\b${NUM}\s*(?:%|percent\b)\s*body[\s-]*fat\b`, 'i'),
  new RegExp(String.raw`\bbf(?:\s*(?:%|percentage\b|percent\b|pct\b))?(?:\s+(?:is|was|of|at))?\s*[:=]?\s*${NUM}${PCT}`, 'i'),
  new RegExp(String.raw`\b${NUM}\s*(?:%|percent\b)\s*bf\b`, 'i'),
];

const WEIGHT_VERB = /\b(?:weighed|weigh[\s-]?in|weight)\b(?:\s+(?:is|was|of|at))?\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)(?!\d)\s*(kilograms?|kilos?|pounds?|lbs|lb|kg)?\b/gi;
const WEIGHT_BARE = /\b(\d{2,3}(?:\.\d+)?)(?!\d)\s*(kilograms?|kilos?|pounds?|lbs|lb|kg)\b/gi;
const SCALE_RE = /\b(?:on\s+(?:the\s+|my\s+)?)?([A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2})\s+scale\b/gi;
const SCALE_STOP = /^(?:body|fat|body fat|visceral|visceral fat|a|the|my|this|that|percent|percentage)$/i;

export const COACH_DAILY_COLUMNS = 'calories_consumed, protein_g, carbs_g, fat_g, fiber_g, weight_lbs, body_fat_pct, visceral_fat_pct, scale, steps, sleep_hours, energy';
export const COACH_WEIGH_IN_COLUMNS = 'date, weight_lbs, body_fat_pct, visceral_fat_pct, scale';
/** Days with only body fat must still show up. Weight is not required. */
export const COACH_WEIGH_IN_FILTER = 'weight_lbs.not.is.null,body_fat_pct.not.is.null,visceral_fat_pct.not.is.null';

export const GET_STATUS_DESCRIPTION = "Read the person's day: planned workouts, sessions logged, food totals vs targets, latest weigh-ins, saved meal names. Call this before answering questions about progress, plans, weight, or body fat. today and recent_weigh_ins include weight_lbs, body_fat_pct, visceral_fat_pct, and scale. When asked about body fat, answer with body_fat_pct. If body_fat_pct is null, say body fat is not recorded for that day.";

export const CHECK_IN_DESCRIPTION = 'Record a weigh-in. Set weight (pounds or kilograms), body_fat_pct for "body fat 19.5%", "19.5% body fat", "BF 19.5%", or "bf 19.5", visceral_fat_pct for "visceral fat 8%" or "VF 8", scale, and/or energy (1 drained – 5 great). Every field is required; use null for anything the person did not say. Null does not erase a stored weight, body fat, or visceral fat.';

export const WEIGH_IN_COACH_RULES = 'When they report a weigh-in, record weight, body fat, and visceral fat with check_in. Body fat phrasings include "body fat 19.5%", "19.5% body fat", "BF 19.5%", and "bf 19.5". Visceral fat phrasings include "visceral fat 8%" and "VF 8". Use null for any field they did not say. Null must not erase an existing weight or body fat. Confirm every number you saved, including body fat %. When they ask about body fat or a weigh-in, answer from get_status and include body_fat_pct (and visceral_fat_pct when it is present). If body_fat_pct is null, say body fat is not recorded.';

export const checkInSchema = z.object({
  weight: z.number().positive().nullable().describe('Weight number they said. Null if they did not say a weight.'),
  unit: z.enum(['lb', 'kg']).nullable().describe('lb or kg. Null if they did not say a unit; treat the number as pounds.'),
  body_fat_pct: z.number().nullable().describe('Body fat percentage. 19.5 for "body fat 19.5%", "19.5% body fat", "BF 19.5%", or "bf 19.5". Null if they did not say it.'),
  visceral_fat_pct: z.number().nullable().describe('Visceral fat percentage. 8 for "visceral fat 8%" or "VF 8". Null if they did not say it.'),
  scale: z.string().nullable().describe('Scale name, such as Sydney. Null if they did not name one.'),
  energy: z.number().int().min(1).max(5).nullable().describe('Energy from 1 (drained) to 5 (great). Null if they did not say it.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().describe('YYYY-MM-DD in Halifax time; null for today'),
});

export type WeighInPatch = {
  weight_lbs?: number;
  body_fat_pct?: number;
  visceral_fat_pct?: number;
  scale?: string;
  energy?: number;
};

export type ParsedWeighIn = {
  weight: number | null;
  unit: 'lb' | 'kg' | null;
  body_fat_pct: number | null;
  visceral_fat_pct: number | null;
  scale: string | null;
};

export type WeighInReading = {
  date: string;
  weight_lbs: number | null;
  body_fat_pct: number | null;
  visceral_fat_pct: number | null;
  scale: string | null;
};

export type WeighInPlan = {
  patch: WeighInPatch;
  date: string;
  /** True when this message is a log with an unambiguous day, so it can be saved before the model replies. */
  saveNow: boolean;
  askedBodyFat: boolean;
  askedVisceralFat: boolean;
};

type PctHit = { value: number; start: number; end: number };

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function unitOf(raw: string | undefined): 'lb' | 'kg' | null {
  if (!raw) return null;
  return /^k/i.test(raw) ? 'kg' : 'lb';
}

function labelIsGoal(text: string, index: number): boolean {
  return /\b(?:goal|target|aim|aiming)\s+$/i.test(text.slice(Math.max(0, index - 16), index));
}

function goalishBefore(text: string, index: number): boolean {
  return /\b(?:want|goal|target|aim|aiming|hoping|hope)\b/i.test(text.slice(Math.max(0, index - 48), index));
}

function findPct(text: string, patterns: RegExp[]): PctHit | null {
  for (const pattern of patterns) {
    const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      if (labelIsGoal(text, match.index)) continue;
      const value = Number(match[1]);
      if (!Number.isFinite(value)) continue;
      return { value, start: match.index, end: match.index + match[0].length };
    }
  }
  return null;
}

function maskSpan(text: string, hit: PctHit | null): string {
  if (!hit) return text;
  return `${text.slice(0, hit.start)}${' '.repeat(hit.end - hit.start)}${text.slice(hit.end)}`;
}

function findWeight(text: string): { weight: number; unit: 'lb' | 'kg' | null } | null {
  const verb = new RegExp(WEIGHT_VERB.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = verb.exec(text)) !== null) {
    if (labelIsGoal(text, match.index)) continue;
    const weight = Number(match[1]);
    if (!Number.isFinite(weight)) continue;
    return { weight, unit: unitOf(match[2]) };
  }
  const bare = new RegExp(WEIGHT_BARE.source, 'gi');
  while ((match = bare.exec(text)) !== null) {
    if (goalishBefore(text, match.index)) continue;
    const weight = Number(match[1]);
    if (!Number.isFinite(weight)) continue;
    return { weight, unit: unitOf(match[2]) };
  }
  return null;
}

function cleanScale(name: string): string | null {
  const cleaned = name.replace(/^(?:the|my)\s+/i, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || SCALE_STOP.test(cleaned)) return null;
  return cleaned.slice(0, 80);
}

function findScale(text: string): string | null {
  const re = new RegExp(SCALE_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const name = cleanScale(match[1] ?? '');
    if (name) return name;
  }
  return null;
}

function normalizeScale(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  if (/\bscale\b/i.test(trimmed)) return findScale(trimmed) ?? undefined;
  return cleanScale(trimmed) ?? undefined;
}

function pctInRange(value: number | null | undefined): number | undefined {
  if (value == null || !Number.isFinite(value)) return undefined;
  const rounded = round1(value);
  if (rounded < 0.5 || rounded > 75) return undefined;
  return rounded;
}

export function parseWeighIn(message: string): ParsedWeighIn {
  const text = message.trim();
  const visceral = findPct(text, VISCERAL_PATTERNS);
  const afterVisceral = maskSpan(text, visceral);
  const bodyFat = findPct(afterVisceral, BODY_FAT_PATTERNS);
  const afterFat = maskSpan(afterVisceral, bodyFat);
  const weight = findWeight(afterFat);
  return {
    weight: weight?.weight ?? null,
    unit: weight?.unit ?? null,
    body_fat_pct: bodyFat?.value ?? null,
    visceral_fat_pct: visceral?.value ?? null,
    scale: findScale(text),
  };
}

export function buildWeighInPatch(input: {
  weight?: number | null;
  unit?: 'lb' | 'kg' | null;
  body_fat_pct?: number | null;
  visceral_fat_pct?: number | null;
  scale?: string | null;
  energy?: number | null;
}): WeighInPatch {
  const patch: WeighInPatch = {};
  if (input.weight != null && Number.isFinite(input.weight) && input.weight > 0) {
    const lbs = input.unit === 'kg' ? kgToLbs(input.weight) : input.weight;
    const rounded = round1(lbs);
    if (rounded >= 50 && rounded <= 700) patch.weight_lbs = rounded;
  }
  const bodyFat = pctInRange(input.body_fat_pct);
  if (bodyFat != null) patch.body_fat_pct = bodyFat;
  const visceral = pctInRange(input.visceral_fat_pct);
  if (visceral != null) patch.visceral_fat_pct = visceral;
  const scale = normalizeScale(input.scale);
  if (scale) patch.scale = scale;
  if (input.energy != null && Number.isFinite(input.energy)) {
    const energy = Math.round(input.energy);
    if (energy >= 1 && energy <= 5) patch.energy = energy;
  }
  return patch;
}

export function checkInRow(userId: string, date: string, patch: WeighInPatch): { user_id: string; date: string } & WeighInPatch {
  return { user_id: userId, date, ...patch };
}

export function hasBodyMetric(patch: WeighInPatch): boolean {
  return patch.weight_lbs != null || patch.body_fat_pct != null || patch.visceral_fat_pct != null;
}

export function hasCheckInFields(patch: WeighInPatch): boolean {
  return hasBodyMetric(patch) || !!patch.scale || patch.energy != null;
}

export function isWeighInQuestion(message: string): boolean {
  const text = message.trim();
  if (text.includes('?')) return true;
  return /^(?:what|whats|what's|when|where|why|how|did|do|does|is|was|were|show|tell|any|have|can|could)\b/i.test(text);
}

/** A weekday or relative day the regex does not convert. Leave that date to the model. */
export function hasUnparsedWeighInDate(message: string): boolean {
  return /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|last\s+week|last\s+month|last\s+night|\d+\s+days?\s+ago)\b/i.test(message);
}

export function weighInDate(message: string, today: string): string {
  if (/\byesterday\b/i.test(message)) return shiftDate(today, -1);
  const iso = message.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso && iso[1] <= today && shiftDate(iso[1], 0) === iso[1]) return iso[1];
  return today;
}

export function planWeighIn(message: string, today: string): WeighInPlan {
  const patch = buildWeighInPatch(parseWeighIn(message));
  const question = isWeighInQuestion(message);
  const saveNow = !question && !hasUnparsedWeighInDate(message) && hasBodyMetric(patch);
  const asks = !saveNow && question;
  return {
    patch,
    date: weighInDate(message, today),
    saveNow,
    askedBodyFat: asks && /\bbody[\s-]*fat\b|\bbodyfat\b|\bbf\b|\bweigh[\s-]?ins?\b/i.test(message),
    askedVisceralFat: asks && /\bvisceral(?:[\s-]*fat)?\b|\bvf\b/i.test(message),
  };
}

export function weighInSystemHint(message: string, plan: WeighInPlan): string {
  if (isWeighInQuestion(message) || !hasCheckInFields(plan.patch)) return '';
  if (plan.saveNow) {
    return `\n- This message's weigh-in is already saved for ${plan.date}: ${JSON.stringify(plan.patch)}. Confirm those numbers, including body fat % when body_fat_pct is present. Do not record the weigh-in again. Fields that are absent were not said and were not erased.`;
  }
  return `\n- Call check_in with these parsed numbers, using null for anything absent so existing weight and body fat stay: ${JSON.stringify(plan.patch)}. If they named a day, use that date; otherwise null for today. Confirm body fat % when body_fat_pct is present.`;
}

export function missingWeighInFields(want: WeighInPatch, have: WeighInPatch): WeighInPatch {
  const missing: WeighInPatch = {};
  if (want.weight_lbs != null && have.weight_lbs == null) missing.weight_lbs = want.weight_lbs;
  if (want.body_fat_pct != null && have.body_fat_pct == null) missing.body_fat_pct = want.body_fat_pct;
  if (want.visceral_fat_pct != null && have.visceral_fat_pct == null) missing.visceral_fat_pct = want.visceral_fat_pct;
  if (want.scale && !have.scale) missing.scale = want.scale;
  if (want.energy != null && have.energy == null) missing.energy = want.energy;
  return missing;
}

export function isYmd(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && shiftDate(value, 0) === value;
}

export function checkInFromOutput(output: unknown): { date: string; patch: WeighInPatch } | null {
  if (!output || typeof output !== 'object') return null;
  const row = output as { ok?: unknown; saved?: unknown };
  if (row.ok !== true || !row.saved || typeof row.saved !== 'object') return null;
  const saved = row.saved as Record<string, unknown>;
  const date = typeof saved.date === 'string' ? saved.date : '';
  if (!isYmd(date)) return null;
  return { date, patch: buildWeighInPatch({
    weight: toNumber(saved.weight_lbs),
    unit: 'lb',
    body_fat_pct: toNumber(saved.body_fat_pct),
    visceral_fat_pct: toNumber(saved.visceral_fat_pct),
    scale: typeof saved.scale === 'string' ? saved.scale : null,
    energy: toNumber(saved.energy),
  }) };
}

export function lastCheckIn(toolResults: readonly { toolName?: string; output?: unknown }[]): { date: string; patch: WeighInPatch } | null {
  let found: { date: string; patch: WeighInPatch } | null = null;
  for (const result of toolResults) {
    if (result.toolName !== 'check_in') continue;
    const parsed = checkInFromOutput(result.output);
    if (parsed) found = parsed;
  }
  return found;
}

export function normalizeWeighInReading(row: unknown, date: string): WeighInReading {
  const record = row && typeof row === 'object' ? row as Record<string, unknown> : {};
  const rowDate = typeof record.date === 'string' && isYmd(record.date) ? record.date : date;
  const scale = typeof record.scale === 'string' && record.scale.trim() ? record.scale.trim() : null;
  return {
    date: rowDate,
    weight_lbs: toNumber(record.weight_lbs),
    body_fat_pct: toNumber(record.body_fat_pct),
    visceral_fat_pct: toNumber(record.visceral_fat_pct),
    scale,
  };
}

function format1(value: number): string {
  return round1(value).toFixed(1);
}

function mentionsNumber(text: string, value: number): boolean {
  const [whole, frac] = format1(value).split('.');
  const patterns = [`(?<![\\d.])${whole}\\.${frac}0*(?![\\d.])`];
  if (frac === '0') patterns.push(`(?<![\\d.])${whole}(?![\\d.])`);
  return patterns.some((source) => new RegExp(source).test(text));
}

export function weighInConfirmation(saved: WeighInPatch): string {
  const parts: string[] = [];
  if (saved.weight_lbs != null) parts.push(`${format1(saved.weight_lbs)} lb`);
  if (saved.body_fat_pct != null) parts.push(`body fat ${format1(saved.body_fat_pct)}%`);
  if (saved.visceral_fat_pct != null) parts.push(`visceral fat ${format1(saved.visceral_fat_pct)}%`);
  if (!parts.length && saved.scale) parts.push(saved.scale);
  let sentence = parts.length ? `Saved ${parts.join(', ')}` : 'Saved.';
  if (parts.length && saved.scale) sentence += ` on the ${saved.scale} scale`;
  if (!sentence.endsWith('.')) sentence += '.';
  return sentence;
}

export function withWeighInConfirmation(reply: string, saved: WeighInPatch | null | undefined): string {
  if (!saved || !hasCheckInFields(saved)) return reply.trim() || 'Done.';
  const base = reply.trim();
  if (!base || base === 'Done.') return weighInConfirmation(saved);
  const extras: string[] = [];
  if (saved.body_fat_pct != null && !mentionsNumber(base, saved.body_fat_pct)) extras.push(`body fat ${format1(saved.body_fat_pct)}%`);
  if (saved.visceral_fat_pct != null && !mentionsNumber(base, saved.visceral_fat_pct)) extras.push(`visceral fat ${format1(saved.visceral_fat_pct)}%`);
  if (!extras.length) return base;
  return `${base} Saved ${extras.join(' and ')}.`;
}

function ensurePct(reply: string, date: string, label: string, value: number | null): string {
  const missing = new RegExp(`no ${label}|${label}[^.]{0,48}not recorded|not recorded[^.]{0,48}${label}`, 'i');
  if (value == null) {
    if (missing.test(reply)) return reply;
    const sentence = `No ${label} is recorded for ${date}.`;
    return reply ? `${reply} ${sentence}` : sentence;
  }
  if (mentionsNumber(reply, value)) return reply;
  const sentence = `${label[0]?.toUpperCase() ?? ''}${label.slice(1)} on ${date} was ${format1(value)}%.`;
  if (missing.test(reply)) return sentence;
  return reply ? `${reply} ${sentence}` : sentence;
}

export function finishWeighInReply(input: {
  modelReply: string;
  recorded: WeighInPatch | null;
  reading: WeighInReading | null;
  askedBodyFat: boolean;
  askedVisceralFat: boolean;
}): string {
  if ((input.askedBodyFat || input.askedVisceralFat) && input.reading) {
    const base = input.modelReply.trim() === 'Done.' ? '' : input.modelReply.trim();
    let reply = base;
    if (input.askedBodyFat) reply = ensurePct(reply, input.reading.date, 'body fat', input.reading.body_fat_pct);
    if (input.askedVisceralFat) reply = ensurePct(reply, input.reading.date, 'visceral fat', input.reading.visceral_fat_pct);
    return reply || 'Done.';
  }
  return withWeighInConfirmation(input.modelReply, input.recorded);
}
