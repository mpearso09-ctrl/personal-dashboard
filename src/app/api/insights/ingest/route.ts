import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-admin';
import { INSIGHTS_OWNER_ID } from '@/lib/insights/constants';
import { parseIntakeBody, sourceAllowedForKey, validateIntakeAuth } from '@/lib/insights/intake';
import { hashIntakeKey, readBearerKey } from '@/lib/insights/keys';
import { persistIntake } from '@/lib/insights/persist';

export const dynamic = 'force-dynamic';

/**
 * Write-only intake for Claude and OpenAI daily reports.
 * Authorization: Bearer <idk_...>.
 * Returns a receipt only. Never reads insights data back.
 */
export async function POST(request: Request) {
  const key = readBearerKey(request.headers.get('authorization'));
  const auth = validateIntakeAuth(key);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let admin;
  try {
    admin = createServiceClient();
  } catch {
    return NextResponse.json({ error: 'Intake is not configured.' }, { status: 503 });
  }

  const { data: keyRow } = await admin
    .from('insights_intake_keys')
    .select('id, user_id, source, revoked_at')
    .eq('key_hash', hashIntakeKey(key))
    .maybeSingle();

  if (
    !keyRow
    || keyRow.revoked_at
    || keyRow.user_id !== INSIGHTS_OWNER_ID
    || (keyRow.source !== 'claude' && keyRow.source !== 'openai')
  ) {
    return NextResponse.json({ error: 'Invalid or missing intake key.' }, { status: 401 });
  }

  const raw = await request.text();
  const parsed = parseIntakeBody(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  let bodySource: unknown;
  try {
    bodySource = JSON.parse(raw)?.source;
  } catch {
    bodySource = undefined;
  }
  if (!sourceAllowedForKey(keyRow.source, bodySource)) {
    return NextResponse.json({ error: 'This key cannot submit for that source.' }, { status: 403 });
  }

  try {
    const receipt = await persistIntake(admin, keyRow.source, parsed.payload);
    await admin
      .from('insights_intake_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id);
    return NextResponse.json(receipt);
  } catch (err) {
    console.error('insights ingest failed', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not store the report.' }, { status: 502 });
  }
}

export async function GET() {
  return NextResponse.json({ error: 'This endpoint only accepts POST.' }, { status: 405 });
}
