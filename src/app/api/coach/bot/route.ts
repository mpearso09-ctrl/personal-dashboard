import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-admin';
import { runCoach, coachError, hashKey } from '@/lib/coach';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * For the person's own Grok bot. Authorization: Bearer <personal bot key>.
 * POST {"message": "..."} → {"reply": "..."}. Acts only on the key owner's data.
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
  let body: { message?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Send JSON: {"message": "..."}' }, { status: 400 }); }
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
  return NextResponse.json({ ok: true, usage: 'POST {"message": "what you want logged or asked"} with this same Authorization header.' });
}
