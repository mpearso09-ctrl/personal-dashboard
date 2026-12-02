import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, type ScheduleDay, type PlanType } from '@/lib/challenge-plan';

export interface ChallengeTemplate {
  id: string;
  slug: string;
  title: string;
  end_date: string | null;
  weeks: number | null;
  suggested_habits: { key: string; label: string }[];
}

export interface Challenge {
  id: string;
  user_id: string;
  template_id: string | null;
  title: string;
  start_date: string;
  end_date: string;
  phase: string;
  status: 'active' | 'archived';
  focus: 'fat_loss' | 'strength' | 'running' | 'maintenance';
  secondary: string | null;
  weight_min_lbs: number | null;
  weight_max_lbs: number | null;
  body_fat_goal: number | null;
  body_fat_device: string | null;
  look_feel: string | null;
  performance_goal: string | null;
  units: { weight: 'lb' | 'kg'; distance: 'km' | 'mi' };
  habits: string[];
  drinks_per_week_max: number | null;
  materialized_through: string | null;
}

export interface PlanTargets { calories: number; protein: number; fat: number; carbs: number; fiber: number }

export interface PlanVersion {
  id: string;
  challenge_id: string;
  effective_date: string;
  baseline: Record<string, unknown>;
  assumptions: { lines?: string[]; flags?: string[]; maintenance?: number | null; source?: string | null; raw?: PlanTargets | null };
  targets: PlanTargets;
  schedule: ScheduleDay[];
  reason: string | null;
}

export interface PlannedSession {
  id: string;
  challenge_id: string;
  user_id: string;
  date: string;
  type: PlanType;
  title: string;
  duration_min: number | null;
  details: string | null;
  status: 'planned' | 'done' | 'swapped' | 'rest';
  done_note: string | null;
  session_id: string | null;
  original_date: string | null;
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export function coerceChallenge(row: Record<string, unknown>): Challenge {
  return {
    ...(row as unknown as Challenge),
    weight_min_lbs: num(row.weight_min_lbs),
    weight_max_lbs: num(row.weight_max_lbs),
    body_fat_goal: num(row.body_fat_goal),
    drinks_per_week_max: num(row.drinks_per_week_max),
    units: (row.units as Challenge['units']) ?? { weight: 'lb', distance: 'km' },
    habits: Array.isArray(row.habits) ? (row.habits as string[]) : [],
  };
}

/** The plan version in force on a date: the latest one effective on or before it. */
export function planOn(versions: PlanVersion[], date: string): PlanVersion | null {
  const eligible = versions.filter((v) => v.effective_date <= date).sort((a, b) => b.effective_date.localeCompare(a.effective_date));
  return eligible[0] ?? versions.slice().sort((a, b) => a.effective_date.localeCompare(b.effective_date))[0] ?? null;
}

export async function loadChallengeBundle(supabase: SupabaseClient, userId: string) {
  const { data: c } = await supabase.from('challenges').select('*').eq('user_id', userId).eq('status', 'active').maybeSingle();
  if (!c) return { challenge: null, versions: [] as PlanVersion[] };
  const { data: v } = await supabase.from('plan_versions').select('*').eq('challenge_id', c.id).order('effective_date');
  return { challenge: coerceChallenge(c), versions: (v as PlanVersion[]) ?? [] };
}

/**
 * Create planned sessions from the weekly schedule for days that have never been
 * generated (after materialized_through), from today forward. Days the person already
 * edited or deleted are never regenerated.
 */
export async function materializeThrough(
  supabase: SupabaseClient,
  challenge: Challenge,
  versions: PlanVersion[],
  through: string,
  today: string
): Promise<boolean> {
  const end = through > challenge.end_date ? challenge.end_date : through;
  let from = challenge.materialized_through ? addDays(challenge.materialized_through, 1) : challenge.start_date;
  if (from < today) from = today;
  if (from > end) return false;
  const rows: Omit<PlannedSession, 'id' | 'status' | 'done_note' | 'session_id' | 'original_date'>[] = [];
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const plan = planOn(versions, d);
    if (!plan) continue;
    const dow = ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
    for (const s of plan.schedule.filter((x) => x.dow === dow)) {
      rows.push({ challenge_id: challenge.id, user_id: challenge.user_id, date: d, type: s.type, title: s.title, duration_min: s.duration_min, details: s.details });
    }
  }
  if (rows.length) {
    const { error } = await supabase.from('planned_sessions').insert(rows);
    if (error) return false;
  }
  await supabase.from('challenges').update({ materialized_through: end, updated_at: new Date().toISOString() }).eq('id', challenge.id);
  challenge.materialized_through = end;
  return true;
}

/** Replace future, not-yet-completed planned sessions with the current plan's schedule.
 *  Completed, swapped and rest entries (history) are left untouched. */
export async function regenerateFuture(
  supabase: SupabaseClient,
  challenge: Challenge,
  versions: PlanVersion[],
  fromDate: string,
  through: string
) {
  await supabase.from('planned_sessions').delete()
    .eq('challenge_id', challenge.id).gte('date', fromDate).eq('status', 'planned');
  await supabase.from('challenges').update({ materialized_through: addDays(fromDate, -1) }).eq('id', challenge.id);
  challenge.materialized_through = addDays(fromDate, -1);
  await materializeThrough(supabase, challenge, versions, through, fromDate);
}

/** Keep the daily screens' goals (fitness_goals) in line with the plan in force today. */
export async function syncGoalsFromPlan(supabase: SupabaseClient, userId: string, challenge: Challenge, plan: PlanVersion | null) {
  if (!plan?.targets?.calories) return;
  const days = Math.round((new Date(challenge.end_date + 'T12:00:00Z').getTime() - new Date(challenge.start_date + 'T12:00:00Z').getTime()) / 86400000) + 1;
  const t = plan.targets;
  const patch: Record<string, unknown> = {
    user_id: userId,
    calories_max: t.calories,
    protein_min: t.protein,
    fat_max: t.fat,
    carbs_max: t.carbs,
    fiber_min: t.fiber,
    challenge_name: challenge.title,
    challenge_start_date: challenge.start_date,
    challenge_days: days,
    updated_at: new Date().toISOString(),
  };
  if (challenge.weight_min_lbs != null && challenge.weight_max_lbs != null) {
    patch.goal_weight = Math.round(((challenge.weight_min_lbs + challenge.weight_max_lbs) / 2) * 10) / 10;
  }
  if (challenge.body_fat_goal != null) patch.goal_body_fat = challenge.body_fat_goal;
  const { data: existing } = await supabase.from('fitness_goals').select('id, calories_max, protein_min, fat_max, carbs_max, fiber_min, challenge_name, challenge_start_date').eq('user_id', userId).maybeSingle();
  if (existing) {
    const same = Number(existing.calories_max) === t.calories && Number(existing.protein_min) === t.protein && Number(existing.fat_max) === t.fat
      && Number(existing.carbs_max) === t.carbs && Number(existing.fiber_min) === t.fiber && existing.challenge_name === challenge.title
      && existing.challenge_start_date === challenge.start_date;
    if (same) return;
    await supabase.from('fitness_goals').update(patch).eq('id', existing.id);
  } else {
    await supabase.from('fitness_goals').insert(patch);
  }
}
