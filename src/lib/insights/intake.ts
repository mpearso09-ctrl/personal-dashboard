import {
  INTAKE_MAX_ACTIVITIES,
  INTAKE_MAX_BYTES,
  INSIGHTS_DOMAINS,
  INSIGHTS_KINDS,
  MAX_ESTIMATED_MANUAL_MINUTES,
  MAX_MIKE_MINUTES,
  normalizeToolName,
  type InsightsDomain,
  type InsightsIntakeSource,
  type InsightsKind,
} from './constants.ts';
import { normalizeCategory } from './category.ts';
import { looksLikeIntakeKey } from './keys.ts';

export type IntakeActivity = {
  external_id: string;
  date: string;
  started_at: string | null;
  ended_at: string | null;
  summary: string;
  domain: InsightsDomain;
  category: ReturnType<typeof normalizeCategory>;
  suggested_category: ReturnType<typeof normalizeCategory>;
  kind: InsightsKind;
  completed: boolean;
  mike_minutes: number;
  estimated_manual_minutes: number | null;
  task_type: string | null;
  prompt_count: number | null;
  tool_name: string | null;
};

export type IntakePayload = {
  report_date: string | null;
  tool_name: string | null;
  activities: IntakeActivity[];
};

export type IntakeValidation =
  | { ok: true; payload: IntakePayload }
  | { ok: false; error: string; status: number };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function asInt(value: unknown, fallback: number, max = MAX_MIKE_MINUTES): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(max, Math.round(value)));
  }
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Math.max(0, Math.min(max, Math.round(Number(value))));
  }
  return fallback;
}

function asIso(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function normalizeKind(value: unknown): InsightsKind {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'human' || raw === 'calendar' || raw === 'human_calendar') return 'human';
  if (raw === 'automated' || raw === 'background' || raw === 'automated_background') return 'automated';
  if ((INSIGHTS_KINDS as readonly string[]).includes(raw)) return raw as InsightsKind;
  return 'ai_assisted';
}

function normalizeDomain(value: unknown): InsightsDomain {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (INSIGHTS_DOMAINS as readonly string[]).includes(raw) ? (raw as InsightsDomain) : 'work';
}

export function validateIntakeAuth(key: string): { ok: true } | { ok: false; error: string; status: number } {
  if (!key) return { ok: false, error: 'Invalid or missing intake key.', status: 401 };
  if (key.startsWith('pdk_')) return { ok: false, error: 'Invalid or missing intake key.', status: 401 };
  if (!looksLikeIntakeKey(key)) return { ok: false, error: 'Invalid or missing intake key.', status: 401 };
  return { ok: true };
}

export function parseIntakeBody(raw: string): IntakeValidation {
  if (raw.length > INTAKE_MAX_BYTES) {
    return { ok: false, error: 'Payload is too large.', status: 413 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Send JSON.', status: 400 };
  }
  return validateIntakePayload(parsed);
}

export function validateIntakePayload(parsed: unknown): IntakeValidation {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Send a JSON object.', status: 400 };
  }
  const body = parsed as Record<string, unknown>;
  const reportDate = typeof body.report_date === 'string' && DATE_RE.test(body.report_date)
    ? body.report_date
    : null;
  if (body.report_date != null && reportDate == null) {
    return { ok: false, error: 'report_date must be YYYY-MM-DD.', status: 400 };
  }
  const payloadToolName = body.tool_name == null || body.tool_name === ''
    ? null
    : normalizeToolName(body.tool_name);
  if (body.tool_name != null && body.tool_name !== '' && payloadToolName == null) {
    return { ok: false, error: 'tool_name must be a short name.', status: 400 };
  }
  if (!Array.isArray(body.activities)) {
    return { ok: false, error: 'activities must be an array.', status: 400 };
  }
  if (body.activities.length > INTAKE_MAX_ACTIVITIES) {
    return { ok: false, error: 'At most 200 activities.', status: 400 };
  }

  const activities: IntakeActivity[] = [];
  for (const item of body.activities) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Each activity must be an object.', status: 400 };
    }
    const row = item as Record<string, unknown>;
    const externalId = typeof row.external_id === 'string' ? row.external_id.trim() : '';
    const summary = typeof row.summary === 'string' ? row.summary.trim() : '';
    const date = typeof row.date === 'string' && DATE_RE.test(row.date) ? row.date : reportDate;
    if (!externalId || externalId.length > 200) {
      return { ok: false, error: 'Each activity needs a stable external_id.', status: 400 };
    }
    if (!summary || summary.length > 280) {
      return { ok: false, error: 'Each activity needs a short summary.', status: 400 };
    }
    if (!date) {
      return { ok: false, error: 'Each activity needs a date, or send report_date.', status: 400 };
    }
    const suggested = normalizeCategory(row.suggested_category ?? row.category);
    const category = row.category == null || row.category === ''
      ? suggested
      : normalizeCategory(row.category);
    const activityToolName = row.tool_name == null || row.tool_name === ''
      ? payloadToolName
      : normalizeToolName(row.tool_name);
    if (row.tool_name != null && row.tool_name !== '' && activityToolName == null) {
      return { ok: false, error: 'tool_name must be a short name.', status: 400 };
    }
    activities.push({
      external_id: externalId,
      date,
      started_at: asIso(row.started_at),
      ended_at: asIso(row.ended_at),
      summary,
      domain: normalizeDomain(row.domain),
      category,
      suggested_category: suggested,
      kind: normalizeKind(row.kind),
      completed: row.completed !== false,
      mike_minutes: asInt(row.mike_minutes, 0, MAX_MIKE_MINUTES),
      estimated_manual_minutes: row.estimated_manual_minutes == null
        ? null
        : asInt(row.estimated_manual_minutes, 0, MAX_ESTIMATED_MANUAL_MINUTES),
      task_type: typeof row.task_type === 'string' && row.task_type.trim()
        ? row.task_type.trim().slice(0, 80)
        : null,
      prompt_count: row.prompt_count == null || !Number.isFinite(Number(row.prompt_count))
        ? null
        : asInt(row.prompt_count, 0, 5000),
      tool_name: activityToolName,
    });
  }

  return { ok: true, payload: { report_date: reportDate, tool_name: payloadToolName, activities } };
}

export function intakeReceipt(input: {
  accepted: number;
  updated: number;
  skipped: number;
  source: InsightsIntakeSource;
  report_date: string | null;
}) {
  return {
    ok: true as const,
    accepted: input.accepted,
    updated: input.updated,
    skipped: input.skipped,
    source: input.source,
    report_date: input.report_date,
  };
}

export function sourceAllowedForKey(keySource: string, requested?: unknown): boolean {
  if (requested == null || requested === '') return true;
  return requested === keySource;
}

export function toolNameAllowedForKey(
  keySource: string,
  keyToolName: string | null | undefined,
  requested?: unknown,
): boolean {
  if (keySource !== 'other_ai') return true;
  const expected = normalizeToolName(keyToolName);
  if (!expected) return false;
  if (requested == null || requested === '') return true;
  return normalizeToolName(requested) === expected;
}

export function isIntakeSource(source: string): source is InsightsIntakeSource {
  return source === 'claude' || source === 'openai' || source === 'other_ai';
}
