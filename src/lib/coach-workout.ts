import type { SupabaseClient } from '@supabase/supabase-js';
import { getToday } from './utils.ts';
import {
  parseMuscleGroupOverride,
  resolveMuscleGroups,
  unknownExerciseNames,
  weeklyMuscleVolume,
  type StrengthExercise,
  type StrengthSet,
} from './fitness/muscle-groups.ts';
import { isRemovedSession, keepActiveSessions, trainingSoftRemovePatch } from './training-sessions.ts';

export const COACH_WORKOUT_USAGE = `Workout actions use this same Authorization header.
{"action":"log_workout","type":"gym","duration_min":25,"distance_km":null,"notes":"...","date":"YYYY-MM-DD","exercises":[...]} logs a session. exercises is optional. Each exercise is {"name","sets":[{"reps","weight_lb","notes?"}],"notes?","muscle_groups?"} or the shorthand {"name","sets_count","reps","weight_lb"}. weight_lb 0 means bodyweight.
{"action":"list_workouts","date":"YYYY-MM-DD"} lists that day's sessions and skips removed rows. Omit date for today in Halifax.
{"action":"merge_workouts","coach_session_id":"<uuid>","synced_session_id":"<uuid>"} copies exercises and coach notes onto the synced row, then soft-removes the coach row.`;

const SESSION_TYPES = new Set(['run', 'gym', 'crossfit', 'walk', 'hyrox']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_EXERCISES = 40;
const MAX_SETS = 30;
const MAX_REPS = 200;
const MAX_WEIGHT = 2000;
const MAX_NOTES = 500;

export type CoachWorkoutResponse =
  | { status: 200; body: Record<string, unknown> }
  | { status: 400 | 404; body: { error: string } };

export type ParsedWorkoutLog = {
  type: string;
  duration_min: number | null;
  distance_km: number | null;
  notes: string | null;
  date: string;
  exercises: StrengthExercise[] | null;
  unknown_exercises: string[];
  attach_to_session_id: string | null;
};

function fail(error: string, status: 400 | 404 = 400): CoachWorkoutResponse {
  return { status, body: { error } };
}

function sessionId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  return UUID_RE.test(id) ? id : null;
}

export function coachWorkoutDate(value: unknown): { date: string } | { error: string } {
  if (value == null || value === '') return { date: getToday() };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: 'date must be YYYY-MM-DD.' };
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return { error: 'date must be YYYY-MM-DD.' };
  }
  if (value > getToday()) return { error: 'date cannot be in the future.' };
  return { date: value };
}

function readOptionalNumber(
  value: unknown,
  field: string,
  opts: { min: number; max: number; integer?: boolean },
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value == null || value === '') return { ok: true, value: null };
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return { ok: false, error: `${field} must be a number.` };
  if (opts.integer && !Number.isInteger(parsed)) return { ok: false, error: `${field} must be an integer.` };
  if (parsed < opts.min || parsed > opts.max) return { ok: false, error: `${field} must be between ${opts.min} and ${opts.max}.` };
  return { ok: true, value: parsed };
}

function readNotes(value: unknown, field: string): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (value == null || value === '') return { ok: true, value: undefined };
  if (typeof value !== 'string') return { ok: false, error: `${field} must be a string.` };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: undefined };
  if (trimmed.length > MAX_NOTES) return { ok: false, error: `${field} must be ${MAX_NOTES} characters or fewer.` };
  return { ok: true, value: trimmed };
}

function parseSet(value: unknown, exerciseIndex: number, setIndex: number): { ok: true; set: StrengthSet } | { ok: false; error: string } {
  const label = `exercises[${exerciseIndex}].sets[${setIndex}]`;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: `${label} must be {"reps": int, "weight_lb": number}.` };
  }
  const row = value as Record<string, unknown>;
  const reps = readOptionalNumber(row.reps, `${label}.reps`, { min: 1, max: MAX_REPS, integer: true });
  if (!reps.ok) return reps;
  if (reps.value == null) return { ok: false, error: `${label}.reps is required and must be an integer of 1 or more.` };
  const weight = readOptionalNumber(row.weight_lb, `${label}.weight_lb`, { min: 0, max: MAX_WEIGHT });
  if (!weight.ok) return weight;
  if (weight.value == null) return { ok: false, error: `${label}.weight_lb is required. Use 0 for bodyweight.` };
  const notes = readNotes(row.notes, `${label}.notes`);
  if (!notes.ok) return notes;
  return { ok: true, set: { reps: reps.value, weight_lb: weight.value, ...(notes.value ? { notes: notes.value } : {}) } };
}

function expandShorthand(row: Record<string, unknown>, index: number): { ok: true; sets: StrengthSet[] } | { ok: false; error: string } {
  const count = readOptionalNumber(row.sets_count, `exercises[${index}].sets_count`, { min: 1, max: MAX_SETS, integer: true });
  if (!count.ok) return count;
  if (count.value == null) return { ok: false, error: `exercises[${index}] needs a sets array, or sets_count, reps, and weight_lb.` };
  const reps = readOptionalNumber(row.reps, `exercises[${index}].reps`, { min: 1, max: MAX_REPS, integer: true });
  if (!reps.ok) return reps;
  if (reps.value == null) return { ok: false, error: `exercises[${index}].reps is required with the sets_count shorthand.` };
  const weight = readOptionalNumber(row.weight_lb, `exercises[${index}].weight_lb`, { min: 0, max: MAX_WEIGHT });
  if (!weight.ok) return weight;
  if (weight.value == null) return { ok: false, error: `exercises[${index}].weight_lb is required with the sets_count shorthand. Use 0 for bodyweight.` };
  return {
    ok: true,
    sets: Array.from({ length: count.value }, () => ({ reps: reps.value as number, weight_lb: weight.value as number })),
  };
}

export function parseExercises(value: unknown): { ok: true; exercises: StrengthExercise[]; unknown: string[] } | { ok: false; error: string } {
  if (value == null) return { ok: true, exercises: [], unknown: [] };
  if (!Array.isArray(value)) return { ok: false, error: 'exercises must be an array.' };
  if (value.length > MAX_EXERCISES) return { ok: false, error: `exercises can include at most ${MAX_EXERCISES} movements.` };
  const exercises: StrengthExercise[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `exercises[${index}] must be an object with a name and sets.` };
    }
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string' || !row.name.trim()) {
      return { ok: false, error: `exercises[${index}].name is required.` };
    }
    const name = row.name.trim().slice(0, 80);
    let sets: StrengthSet[];
    if (row.sets != null) {
      if (!Array.isArray(row.sets)) return { ok: false, error: `exercises[${index}].sets must be an array.` };
      if (!row.sets.length) return { ok: false, error: `exercises[${index}].sets must include at least one set.` };
      if (row.sets.length > MAX_SETS) return { ok: false, error: `exercises[${index}].sets can include at most ${MAX_SETS} sets.` };
      sets = [];
      for (let setIndex = 0; setIndex < row.sets.length; setIndex += 1) {
        const parsed = parseSet(row.sets[setIndex], index, setIndex);
        if (!parsed.ok) return parsed;
        sets.push(parsed.set);
      }
    } else {
      const shorthand = expandShorthand(row, index);
      if (!shorthand.ok) return shorthand;
      sets = shorthand.sets;
    }
    const notes = readNotes(row.notes, `exercises[${index}].notes`);
    if (!notes.ok) return notes;
    let override: string[] | null = null;
    if ('muscle_groups' in row && row.muscle_groups != null) {
      const parsed = parseMuscleGroupOverride(row.muscle_groups);
      if (!parsed.ok) return parsed;
      if (!parsed.groups.length) return { ok: false, error: `exercises[${index}].muscle_groups must include at least one group when sent.` };
      override = parsed.groups;
    }
    const resolved = resolveMuscleGroups(name, override);
    exercises.push({
      name,
      sets,
      ...(notes.value ? { notes: notes.value } : {}),
      muscle_groups: resolved.groups,
    });
  }
  return { ok: true, exercises, unknown: unknownExerciseNames(exercises.map((exercise, index) => ({
    name: exercise.name,
    muscle_groups: Array.isArray((value[index] as Record<string, unknown>).muscle_groups)
      ? (value[index] as Record<string, unknown>).muscle_groups
      : undefined,
  }))) };
}

export function parseLogWorkout(body: Record<string, unknown>): { ok: true; value: ParsedWorkoutLog } | { ok: false; error: string } {
  const typeRaw = typeof body.type === 'string' ? body.type.trim().toLowerCase() : '';
  const type = typeRaw === 'strength' || typeRaw === 'weights' || typeRaw === 'weightlifting' ? 'gym' : typeRaw;
  if (!SESSION_TYPES.has(type)) {
    return { ok: false, error: 'type must be run, gym, crossfit, walk, or hyrox.' };
  }
  const duration = readOptionalNumber(body.duration_min ?? body.duration, 'duration_min', { min: 0.1, max: 600 });
  if (!duration.ok) return duration;
  const distance = readOptionalNumber(body.distance_km ?? body.distance, 'distance_km', { min: 0.01, max: 200 });
  if (!distance.ok) return distance;
  const notes = readNotes(body.notes, 'notes');
  if (!notes.ok) return notes;
  const date = coachWorkoutDate(body.date);
  if ('error' in date) return { ok: false, error: date.error };
  let exercises: StrengthExercise[] | null = null;
  let unknown: string[] = [];
  if ('exercises' in body && body.exercises != null) {
    const parsed = parseExercises(body.exercises);
    if (!parsed.ok) return parsed;
    exercises = parsed.exercises;
    unknown = parsed.unknown;
  }
  let attach: string | null = null;
  if (body.attach_to_session_id != null && body.attach_to_session_id !== '') {
    attach = sessionId(body.attach_to_session_id);
    if (!attach) return { ok: false, error: 'attach_to_session_id must be a session uuid.' };
  }
  return {
    ok: true,
    value: {
      type,
      duration_min: duration.value,
      distance_km: distance.value,
      notes: notes.value ?? null,
      date: date.date,
      exercises,
      unknown_exercises: unknown,
      attach_to_session_id: attach,
    },
  };
}

type SessionRow = {
  id: string;
  user_id: string;
  date: string;
  type: string;
  subtype: string | null;
  duration_min: number | null;
  distance_km: number | null;
  avg_hr: number | null;
  notes: string | null;
  coach_notes?: string | null;
  source: string | null;
  source_id: string | null;
  exercises: unknown;
  removed_at?: string | null;
};

function isStrengthSynced(row: SessionRow): boolean {
  if (row.source !== 'google_health') return false;
  if (row.type === 'gym' || row.type === 'crossfit' || row.type === 'hyrox') return true;
  const label = `${row.subtype ?? ''} ${row.notes ?? ''}`.toLowerCase();
  return /weight|strength|lift|gym/.test(label);
}

async function loadSession(supabase: SupabaseClient, userId: string, id: string): Promise<SessionRow | null> {
  const { data, error } = await supabase
    .from('training_sessions')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as SessionRow | null) ?? null;
}

async function markWorkoutDay(supabase: SupabaseClient, userId: string, date: string, type: string) {
  await supabase.from('fitness_daily').upsert(
    { user_id: userId, date, workout: true, ...(type === 'walk' ? { evening_walk: true } : {}) },
    { onConflict: 'user_id,date' },
  );
}

async function matchPlan(supabase: SupabaseClient, userId: string, date: string, type: string, sessionIdValue: string) {
  const { data: plan } = await supabase.from('planned_sessions').select('id, type').eq('user_id', userId).eq('date', date).eq('status', 'planned');
  const match = ((plan ?? []) as { id: string; type: string }[]).find((row) => row.type === type || (row.type === 'gym' && type === 'crossfit'));
  if (match) {
    await supabase.from('planned_sessions').update({
      status: 'done',
      session_id: sessionIdValue,
      updated_at: new Date().toISOString(),
    }).eq('id', match.id).eq('user_id', userId);
  }
  return !!match;
}

function mergeNotes(existing: string | null, coachNotes: string | null): string | null {
  if (!coachNotes) return existing;
  if (!existing) return coachNotes;
  if (existing.includes(coachNotes)) return existing;
  if (/^Fitbit · /.test(existing)) return `${existing}\n${coachNotes}`;
  return coachNotes;
}

async function attachToSession(
  supabase: SupabaseClient,
  userId: string,
  target: SessionRow,
  parsed: ParsedWorkoutLog,
): Promise<CoachWorkoutResponse> {
  if (isRemovedSession(target)) return fail('That session was removed.', 404);
  const patch: Record<string, unknown> = {};
  if (parsed.exercises?.length) patch.exercises = parsed.exercises;
  if (parsed.notes) {
    patch.coach_notes = parsed.notes;
    patch.notes = mergeNotes(target.notes, parsed.notes);
  }
  if (parsed.duration_min != null && target.duration_min == null) patch.duration_min = parsed.duration_min;
  if (parsed.distance_km != null && target.distance_km == null) patch.distance_km = parsed.distance_km;
  if (!Object.keys(patch).length) return fail('Nothing to attach to that session.');
  const { data, error } = await supabase
    .from('training_sessions')
    .update(patch)
    .eq('id', target.id)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return fail('No training session with that id.', 404);
  await markWorkoutDay(supabase, userId, target.date, parsed.type);
  const matched = await matchPlan(supabase, userId, target.date, parsed.type, target.id);
  return {
    status: 200,
    body: {
      ok: true,
      logged: parsed.type,
      date: target.date,
      id: target.id,
      attached: true,
      attached_to_session_id: target.id,
      matched_plan: matched,
      exercises: parsed.exercises ?? data.exercises ?? null,
      unknown_exercises: parsed.unknown_exercises,
      weekly_volume: parsed.exercises?.length ? weeklyMuscleVolume([{ exercises: parsed.exercises }]) : undefined,
    },
  };
}

export async function logCoachWorkout(
  supabase: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<CoachWorkoutResponse> {
  const parsed = parseLogWorkout(body);
  if (!parsed.ok) return fail(parsed.error);
  const input = parsed.value;

  if (input.attach_to_session_id) {
    const target = await loadSession(supabase, userId, input.attach_to_session_id);
    if (!target) return fail('No training session with that id.', 404);
    return attachToSession(supabase, userId, target, input);
  }

  if (input.exercises?.length) {
    const { data, error } = await supabase
      .from('training_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('date', input.date);
    if (error) throw new Error(error.message);
    const synced = keepActiveSessions((data ?? []) as SessionRow[]).filter(isStrengthSynced);
    if (synced.length === 1) return attachToSession(supabase, userId, synced[0], input);
    if (synced.length > 1) {
      const open = synced.filter((row) => !Array.isArray(row.exercises) || row.exercises.length === 0);
      if (open.length === 1) return attachToSession(supabase, userId, open[0], input);
      return fail('More than one Fitbit gym session is on that date. Send attach_to_session_id to pick one.');
    }
  }

  const insert = {
    user_id: userId,
    date: input.date,
    type: input.type,
    duration_min: input.duration_min,
    distance_km: input.distance_km,
    notes: input.notes,
    coach_notes: input.notes,
    source: 'coach',
    exercises: input.exercises?.length ? input.exercises : null,
  };
  const { data, error } = await supabase.from('training_sessions').insert(insert).select('id').single();
  if (error) throw new Error(error.message);
  await markWorkoutDay(supabase, userId, input.date, input.type);
  const matched = await matchPlan(supabase, userId, input.date, input.type, data.id as string);
  return {
    status: 200,
    body: {
      ok: true,
      logged: input.type,
      date: input.date,
      id: data.id,
      attached: false,
      matched_plan: matched,
      exercises: input.exercises,
      unknown_exercises: input.unknown_exercises,
      weekly_volume: input.exercises?.length ? weeklyMuscleVolume([{ exercises: input.exercises }]) : undefined,
    },
  };
}

export async function listCoachWorkouts(
  supabase: SupabaseClient,
  userId: string,
  date: string,
): Promise<CoachWorkoutResponse> {
  const { data, error } = await supabase
    .from('training_sessions')
    .select('*')
    .eq('user_id', userId)
    .eq('date', date)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  const sessions = keepActiveSessions((data ?? []) as SessionRow[]).map((row) => ({
    id: row.id,
    date: row.date,
    type: row.type,
    subtype: row.subtype,
    duration_min: row.duration_min,
    distance_km: row.distance_km,
    avg_hr: row.avg_hr,
    notes: row.notes,
    coach_notes: row.coach_notes ?? null,
    source: row.source,
    source_id: row.source_id,
    exercises: row.exercises,
  }));
  return { status: 200, body: { date, sessions } };
}

export async function mergeCoachWorkouts(
  supabase: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<CoachWorkoutResponse> {
  const coachId = sessionId(body.coach_session_id ?? body.from_session_id ?? body.from_id);
  const syncedId = sessionId(body.synced_session_id ?? body.into_session_id ?? body.to_id ?? body.attach_to_session_id);
  if (!coachId || !syncedId) {
    return fail('Send {"action":"merge_workouts","coach_session_id":"<uuid>","synced_session_id":"<uuid>"}.');
  }
  if (coachId === syncedId) return fail('coach_session_id and synced_session_id must be different sessions.');

  const coach = await loadSession(supabase, userId, coachId);
  const synced = await loadSession(supabase, userId, syncedId);
  if (!coach) return fail('No coach session with that id.', 404);
  if (!synced) return fail('No synced session with that id.', 404);
  if (isRemovedSession(coach)) return fail('The coach session was already removed.', 404);
  if (isRemovedSession(synced)) return fail('The synced session was removed.', 404);

  const coachNotes = (typeof coach.coach_notes === 'string' && coach.coach_notes.trim())
    ? coach.coach_notes.trim()
    : (coach.notes && !/^Fitbit · /.test(coach.notes) ? coach.notes : null);
  const patch: Record<string, unknown> = {};
  if (coach.exercises != null) patch.exercises = coach.exercises;
  if (coachNotes) {
    patch.coach_notes = coachNotes;
    patch.notes = mergeNotes(synced.notes, coachNotes);
  }
  if (!Object.keys(patch).length) return fail('The coach session has no exercises or notes to merge.');

  const { error: updateError } = await supabase
    .from('training_sessions')
    .update(patch)
    .eq('id', synced.id)
    .eq('user_id', userId);
  if (updateError) throw new Error(updateError.message);

  const removed = trainingSoftRemovePatch(`Merged into synced session ${synced.id}.`);
  const { data: removedRow, error: removeError } = await supabase
    .from('training_sessions')
    .update(removed)
    .eq('id', coach.id)
    .eq('user_id', userId)
    .select('id, removed_at, removed_reason')
    .maybeSingle();
  if (removeError) throw new Error(removeError.message);

  await supabase
    .from('planned_sessions')
    .update({ session_id: synced.id, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('session_id', coach.id);

  return {
    status: 200,
    body: {
      ok: true,
      merged_into: synced.id,
      removed_coach_session_id: coach.id,
      removed_at: removedRow?.removed_at ?? removed.removed_at,
      removed_reason: removedRow?.removed_reason ?? removed.removed_reason,
      exercises: patch.exercises ?? synced.exercises ?? null,
      coach_notes: coachNotes,
    },
  };
}

export function wantsWorkoutList(body: Record<string, unknown>): boolean {
  const kind = typeof body.kind === 'string' ? body.kind.trim().toLowerCase() : '';
  const target = typeof body.target === 'string' ? body.target.trim().toLowerCase() : '';
  return body.workouts === true || kind === 'workout' || kind === 'workouts' || target === 'workout' || target === 'workouts';
}
