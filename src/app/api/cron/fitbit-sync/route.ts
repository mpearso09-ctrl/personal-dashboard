import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import {
  fitbitCronEmailEnabled,
  fitbitEmailForceRequested,
  isVercelCronRequest,
} from '@/lib/google-health/config';
import { syncAllConnected } from '@/lib/google-health/sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const actualBuffer = Buffer.from(header);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(actualBuffer, expectedBuffer);
}

/**
 * The daily Vercel cron omits the email flag. Both UTC runs still sync; the
 * report goes out only when America/Halifax is in the 5 AM hour. Hourly runs
 * pass email=0 and stay silent. email=1 force-sends, and a manual call with
 * the flag omitted still sends, so the Halifax-hour check does not block those
 * paths. The report is sent only for the connected account whose auth email is
 * listed in FITBIT_REPORT_EMAIL; every account still syncs.
 */
function emailDecision(request: Request): { email: boolean; forceEmail: boolean } {
  const flag = new URL(request.url).searchParams.get('email');
  const email = fitbitCronEmailEnabled(flag, {
    vercelCron: isVercelCronRequest(request.headers),
  });
  return { email, forceEmail: email && fitbitEmailForceRequested(flag) };
}

async function handle(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 });
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { email, forceEmail } = emailDecision(request);
    const results = await syncAllConnected({ email, forceEmail });
    const failed = results.filter((result) => !result.ok).length;
    return NextResponse.json({ ok: failed === 0, synced: results.length, failed, email, results });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
