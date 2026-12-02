import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { hashKey, newBotKey } from '@/lib/coach';

export const dynamic = 'force-dynamic';

/** Create a personal bot key. The key is returned once; only its hash is stored. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const key = newBotKey();
  const { error } = await supabase.from('coach_keys').insert({ user_id: user.id, key_hash: hashKey(key), label: 'Grok bot' });
  if (error) return NextResponse.json({ error: 'Could not create a key.' }, { status: 500 });
  return NextResponse.json({ key });
}

/** Revoke all of this person's bot keys. */
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  await supabase.from('coach_keys').delete().eq('user_id', user.id);
  return NextResponse.json({ ok: true });
}
