import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-admin';
import { runCoach, coachError, hashKey } from '@/lib/coach';
import {
  COACH_FOOD_USAGE,
  coachFoodDate,
  editCoachFood,
  listCoachFood,
  removeCoachFood,
} from '@/lib/coach-food';
import {
  COACH_WORKOUT_USAGE,
  coachWorkoutDate,
  listCoachWorkouts,
  logCoachWorkout,
  mergeCoachWorkouts,
  wantsWorkoutList,
} from '@/lib/coach-workout';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * For the person's own Grok bot. Authorization: Bearer <personal bot key>.
 * Acts only on the key owner's data. Food rows are never hard-deleted.
 *
 * Chat: POST {"message":"..."} → {"reply":"..."}
 *
 * List one day's foods (removed rows left out):
 * POST {"action":"list","date":"YYYY-MM-DD"}
 * date omitted means today in Halifax.
 * → {"date":"YYYY-MM-DD","items":[{"id","name","quantity","calories","protein_g","fat_g","carbs_g","fiber_g","sugar_g","sodium_mg","created_at"}]}
 *
 * Edit one entry. Send only the fields to change. id is required.
 * POST {"action":"edit","id":"<uuid>","name":"Morning protein shake","quantity":"1","calories":165,"protein_g":36,"fat_g":2,"carbs_g":4,"fiber_g":0,"sugar_g":null,"sodium_mg":null}
 * → {"ok":true,"item":{...same fields as list...}}
 *
 * Soft-remove one entry. Sets removed_at and removed_reason. Does not delete the row.
 * POST {"action":"remove","id":"<uuid>","reason":"duplicate"}
 * → {"ok":true,"id":"<uuid>","removed_at":"...","removed_reason":"duplicate"}
 *
 * Log a workout. exercises is optional and backward compatible.
 * POST {"action":"log_workout","type":"gym","duration_min":25,"notes":"...","exercises":[...]}
 *
 * List that day's sessions (removed rows left out):
 * POST {"action":"list_workouts","date":"YYYY-MM-DD"}
 * or {"action":"list","kind":"workouts","date":"YYYY-MM-DD"}
 *
 * Merge a coach-logged session into a synced Fitbit row, then soft-remove the coach row:
 * POST {"action":"merge_workouts","coach_session_id":"<uuid>","synced_session_id":"<uuid>"}
 */
async function ownerOf(request: Request) {
  const auth = request.headers.get('authorization') ?? '';
  const key = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!key.startsWith('pdk_') || key.length < 20) return null;
  const admin = createServiceClient();
  const { data } = await admin.from('coach_keys').select('id, user_id').eq('key_hash', hashKey(key)).maybeSingle();
  if (!data) return null;
  await admin.from('coach_keys').update({ last_used_at: new Date().toISOString() }).eq('id', data.id);
  return { admin, userId: data.user_id as string };
}

export async function POST(request: Request) {
  const owner = await ownerOf(request);
  if (!owner) return NextResponse.json({ error: 'Invalid or missing bot key.' }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Send JSON: {"message": "..."}' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch { return NextResponse.json({ error: 'Send JSON: {"message": "..."}' }, { status: 400 }); }
  const action = typeof body.action === 'string' ? body.action.trim() : '';
  if (action) {
    try {
      if (action === 'list') {
        if (wantsWorkoutList(body)) {
          const date = coachWorkoutDate(body.date);
          if ('error' in date) return NextResponse.json({ error: date.error }, { status: 400 });
          const result = await listCoachWorkouts(owner.admin, owner.userId, date.date);
          return NextResponse.json(result.body, { status: result.status });
        }
        const date = coachFoodDate(body.date);
        if ('error' in date) return NextResponse.json({ error: date.error }, { status: 400 });
        const result = await listCoachFood(owner.admin, owner.userId, date.date);
        return NextResponse.json(result.body, { status: result.status });
      }
      if (action === 'list_workouts') {
        const date = coachWorkoutDate(body.date);
        if ('error' in date) return NextResponse.json({ error: date.error }, { status: 400 });
        const result = await listCoachWorkouts(owner.admin, owner.userId, date.date);
        return NextResponse.json(result.body, { status: result.status });
      }
      if (action === 'edit') {
        const result = await editCoachFood(owner.admin, owner.userId, body);
        return NextResponse.json(result.body, { status: result.status });
      }
      if (action === 'remove') {
        const result = await removeCoachFood(owner.admin, owner.userId, body);
        return NextResponse.json(result.body, { status: result.status });
      }
      if (action === 'log_workout') {
        const result = await logCoachWorkout(owner.admin, owner.userId, body);
        return NextResponse.json(result.body, { status: result.status });
      }
      if (action === 'merge_workouts') {
        const result = await mergeCoachWorkouts(owner.admin, owner.userId, body);
        return NextResponse.json(result.body, { status: result.status });
      }
      return NextResponse.json({ error: 'Unknown action. Use list, edit, remove, log_workout, list_workouts, merge_workouts, or send {"message":"..."}.' }, { status: 400 });
    } catch (err) {
      console.error('coach action failed', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'Could not update the coach log.' }, { status: 502 });
    }
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 4000) return NextResponse.json({ error: 'Send {"message": "..."} up to 4,000 characters.' }, { status: 400 });
  try {
    const reply = await runCoach(owner.admin, owner.userId, message, 'bot');
    return NextResponse.json({ reply });
  } catch (err) {
    console.error('coach bot failed', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: coachError(err) }, { status: 502 });
  }
}

export async function GET(request: Request) {
  const owner = await ownerOf(request);
  if (!owner) return NextResponse.json({ error: 'Invalid or missing bot key.' }, { status: 401 });
  return NextResponse.json({
    ok: true,
    usage: `POST {"message": "what you want logged or asked"} with this same Authorization header. ${COACH_FOOD_USAGE} ${COACH_WORKOUT_USAGE}`,
  });
}
