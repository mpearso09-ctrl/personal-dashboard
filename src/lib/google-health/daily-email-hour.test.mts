import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FITBIT_REPORT_LOCAL_HOUR,
  fitbitCronEmailEnabled,
  fitbitDailyEmailIdempotencyKey,
  fitbitEmailForceRequested,
  halifaxDate,
  halifaxHour,
  isVercelCronRequest,
} from './config.ts';

test('America/Halifax hour uses the IANA zone in both AST and ADT', () => {
  assert.equal(FITBIT_REPORT_LOCAL_HOUR, 5);
  // Atlantic standard time, UTC-4: 09:00 UTC is 5:00 AM Halifax.
  assert.equal(halifaxHour(new Date('2026-01-15T08:00:00.000Z')), 4);
  assert.equal(halifaxHour(new Date('2026-01-15T09:00:00.000Z')), 5);
  // Atlantic daylight time, UTC-3: 08:00 UTC is 5:00 AM Halifax.
  assert.equal(halifaxHour(new Date('2026-07-15T08:00:00.000Z')), 5);
  assert.equal(halifaxHour(new Date('2026-07-15T09:00:00.000Z')), 6);
  // Spring forward 2026-03-08 and fall back 2026-11-01 still land on hour 5.
  assert.equal(halifaxHour(new Date('2026-03-08T08:00:00.000Z')), 5);
  assert.equal(halifaxHour(new Date('2026-11-01T09:00:00.000Z')), 5);
});

test('the Vercel daily cron sends the report only in the Halifax 5 AM hour', () => {
  const astFive = new Date('2026-01-15T09:00:00.000Z');
  const astFour = new Date('2026-01-15T08:00:00.000Z');
  const adtFive = new Date('2026-07-15T08:00:00.000Z');
  const adtSix = new Date('2026-07-15T09:00:00.000Z');

  assert.equal(fitbitCronEmailEnabled(null, { vercelCron: true, now: astFive }), true);
  assert.equal(fitbitCronEmailEnabled('', { vercelCron: true, now: adtFive }), true);
  assert.equal(fitbitCronEmailEnabled(null, { vercelCron: true, now: astFour }), false);
  assert.equal(fitbitCronEmailEnabled(null, { vercelCron: true, now: adtSix }), false);
});

test('email=0 never sends, and the Halifax hour does not block manual or force-send calls', () => {
  const afternoon = new Date('2026-07-15T18:00:00.000Z');
  assert.equal(halifaxHour(afternoon), 15);

  for (const flag of ['0', 'false', 'no', 'off']) {
    assert.equal(fitbitCronEmailEnabled(flag, { vercelCron: true, now: afternoon }), false, flag);
    assert.equal(fitbitCronEmailEnabled(flag, { vercelCron: false, now: afternoon }), false, flag);
    assert.equal(
      fitbitCronEmailEnabled(flag, { vercelCron: true, now: new Date('2026-01-15T09:00:00.000Z') }),
      false,
      flag,
    );
  }

  assert.equal(fitbitEmailForceRequested('1'), true);
  assert.equal(fitbitCronEmailEnabled('1', { vercelCron: true, now: afternoon }), true);
  assert.equal(fitbitCronEmailEnabled('1', { vercelCron: false, now: afternoon }), true);
  assert.equal(fitbitCronEmailEnabled(null, { vercelCron: false, now: afternoon }), true);
});

test('Vercel cron requests are recognized without treating a manual call as cron', () => {
  assert.equal(isVercelCronRequest(new Headers({ 'user-agent': 'vercel-cron/1.0' })), true);
  assert.equal(isVercelCronRequest(new Headers({ 'x-vercel-cron-schedule': '0 8,9 * * *' })), true);
  assert.equal(isVercelCronRequest(new Headers({ 'x-vercel-cron': '1' })), true);
  assert.equal(isVercelCronRequest(new Headers({ 'user-agent': 'curl/8.5.0' })), false);
});

test('the once-per-day key follows the Halifax date, including late evening UTC', () => {
  // 02:30 UTC on July 16 is still July 15 in Halifax.
  const lateEvening = new Date('2026-07-16T02:30:00.000Z');
  assert.equal(halifaxDate(lateEvening), '2026-07-15');
  assert.equal(fitbitDailyEmailIdempotencyKey('report', lateEvening), 'fitbit-report-2026-07-15');
  assert.equal(
    fitbitDailyEmailIdempotencyKey('report', new Date('2026-07-16T08:00:00.000Z')),
    'fitbit-report-2026-07-16',
  );
});
