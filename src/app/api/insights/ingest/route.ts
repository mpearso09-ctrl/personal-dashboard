import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-admin';
import { INSIGHTS_OWNER_ID } from '@/lib/insights/constants';
import {
  isIntakeSource,
  parseIntakeBody,
  sourceAllowedForKey,
  toolNameAllowedForKey,
  validateIntakeAuth,
} from '@/lib/insights/intake';
import { hashIntakeKey, readBearerKey } from '@/lib/insights/keys';
import { persistIntake } from '@/lib/insights/persist';

export const dynamic = 'force-dynamic';

/**
 * Write-only intake for Claude, ChatGPT, and extra AI daily reports.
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
    .select('id, user_id, source, tool_name, revoked_at')
    .eq('key_hash', hashIntakeKey(key))
    .maybeSingle();

  if (
    !keyRow
    || keyRow.revoked_at
    || keyRow.user_id !== INSIGHTS_OWNER_ID
    || !isIntakeSource(keyRow.source)
  ) {
    return NextResponse.json({ error: 'Invalid or missing intake key.' }, { status: 401 });
  }

  const raw = await request.text();
  const parsed = parseIntakeBody(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  let bodySource: unknown;
  let bodyToolName: unknown;
  try {
    const parsedBody = JSON.parse(raw) as { source?: unknown; tool_name?: unknown };
    bodySource = parsedBody?.source;
    bodyToolName = parsedBody?.tool_name;
  } catch {
    bodySource = undefined;
    bodyToolName = undefined;
  }
  if (!sourceAllowedForKey(keyRow.source, bodySource)) {
    return NextResponse.json({ error: 'This key cannot submit for that source.' }, { status: 403 });
  }
  if (!toolNameAllowedForKey(keyRow.source, keyRow.tool_name, bodyToolName ?? parsed.payload.tool_name)) {
    return NextResponse.json({ error: 'This key cannot submit for that AI tool.' }, { status: 403 });
  }
  if (keyRow.source === 'other_ai') {
    const mismatched = parsed.payload.activities.some((activity) => (
      activity.tool_name && activity.tool_name !== keyRow.tool_name
    ));
    if (mismatched) {
      return NextResponse.json({ error: 'This key cannot submit for that AI tool.' }, { status: 403 });
    }
  }

  try {
    const receipt = await persistIntake(
      admin,
      keyRow.source,
      parsed.payload,
      keyRow.source === 'other_ai' ? keyRow.tool_name : null,
    );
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
