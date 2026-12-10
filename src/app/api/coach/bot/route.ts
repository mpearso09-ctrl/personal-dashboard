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
        const date = coachFoodDate(body.date);
        if ('error' in date) return NextResponse.json({ error: date.error }, { status: 400 });
        const result = await listCoachFood(owner.admin, owner.userId, date.date);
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
      return NextResponse.json({ error: 'Unknown action. Use list, edit, remove, or send {"message":"..."}.' }, { status: 400 });
    } catch (err) {
      console.error('coach food action failed', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'Could not update the food log.' }, { status: 502 });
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
    usage: `POST {"message": "what you want logged or asked"} with this same Authorization header. ${COACH_FOOD_USAGE}`,
  });
}
