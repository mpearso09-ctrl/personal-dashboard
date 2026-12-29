import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { isInsightsOwner } from '@/lib/insights/access';
import {
  INSIGHTS_INTAKE_SOURCES,
  normalizeToolName,
  sourceLabel,
  type InsightsIntakeSource,
} from '@/lib/insights/constants';
import { hashIntakeKey, intakeKeyPrefix, newIntakeKey } from '@/lib/insights/keys';

export const dynamic = 'force-dynamic';

async function ownerClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }) };
  if (!isInsightsOwner(user.id)) {
    return { error: NextResponse.json({ error: 'Not found.' }, { status: 404 }) };
  }
  return { supabase, user };
}

export async function GET() {
  const owner = await ownerClient();
  if ('error' in owner) return owner.error;
  const { data, error } = await owner.supabase
    .from('insights_intake_keys')
    .select('id, source, tool_name, key_prefix, label, created_at, last_used_at, revoked_at')
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Could not load keys.' }, { status: 500 });
  return NextResponse.json({ keys: data ?? [] });
}

export async function POST(request: Request) {
  const owner = await ownerClient();
  if ('error' in owner) return owner.error;
  let body: { source?: unknown; label?: unknown; tool_name?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send JSON.' }, { status: 400 });
  }
  const source = typeof body.source === 'string' ? body.source : '';
  if (!(INSIGHTS_INTAKE_SOURCES as readonly string[]).includes(source)) {
    return NextResponse.json({ error: 'source must be claude, openai, or other_ai.' }, { status: 400 });
  }
  const toolName = source === 'other_ai' ? normalizeToolName(body.tool_name) : null;
  if (source === 'other_ai' && !toolName) {
    return NextResponse.json({ error: 'Extra AI keys need a short tool name.' }, { status: 400 });
  }
  const key = newIntakeKey();
  const label = typeof body.label === 'string' && body.label.trim()
    ? body.label.trim().slice(0, 80)
    : sourceLabel(source, toolName);
  const { data, error } = await owner.supabase
    .from('insights_intake_keys')
    .insert({
      user_id: owner.user.id,
      source: source as InsightsIntakeSource,
      tool_name: toolName,
      key_hash: hashIntakeKey(key),
      key_prefix: intakeKeyPrefix(key),
      label,
    })
    .select('id, source, tool_name, key_prefix, label, created_at, last_used_at, revoked_at')
    .single();
  if (error) return NextResponse.json({ error: 'Could not create a key.' }, { status: 500 });
  return NextResponse.json({ key, record: data });
}

export async function DELETE(request: Request) {
  const owner = await ownerClient();
  if ('error' in owner) return owner.error;
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Missing key id.' }, { status: 400 });
  }
  const { error } = await owner.supabase
    .from('insights_intake_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .is('revoked_at', null);
  if (error) return NextResponse.json({ error: 'Could not revoke that key.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
