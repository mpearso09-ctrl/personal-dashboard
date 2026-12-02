import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { runCoach, coachError } from '@/lib/coach';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** In-app coach chat for the signed-in person (row-level security applies). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to talk to the coach.' }, { status: 401 });
  let body: { message?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Send a message.' }, { status: 400 }); }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 4000) return NextResponse.json({ error: 'Send a message (up to 4,000 characters).' }, { status: 400 });
  try {
    const reply = await runCoach(supabase, user.id, message, 'app');
    return NextResponse.json({ reply });
  } catch (err) {
    console.error('coach chat failed', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: coachError(err) }, { status: 502 });
  }
}
