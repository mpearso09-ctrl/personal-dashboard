import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateBotTimeSaved, formatBotHours, type BotTimeSavedRow } from './bot-time-saved.ts';

function row(partial: Partial<BotTimeSavedRow> & Pick<BotTimeSavedRow, 'id' | 'activity_date' | 'bot' | 'task_type'>): BotTimeSavedRow {
  return {
    user_id: 'ef7d8079-ded2-486a-b0c8-d0812f890c07',
    count: 1,
    minutes_each: 6,
    minutes_source: 'mike',
    minutes_saved: 6,
    updated_at: '2027-01-01T12:00:00.000Z',
    removed_at: null,
    ...partial,
  };
}

test('aggregates this week and all-time hours by bot and task type', () => {
  const summary = aggregateBotTimeSaved(
    [
      row({
        id: 'mon-email',
        activity_date: '2026-12-28',
        bot: 'Personal Email',
        task_type: 'Emails sorted and filed',
        count: 10,
        minutes_each: 3,
        minutes_saved: 30,
      }),
      row({
        id: 'wed-sync',
        activity_date: '2026-12-30',
        bot: 'Dashboard',
        task_type: 'Bank and finance syncs',
        count: 4,
        minutes_each: 7.5,
        minutes_saved: 30,
      }),
      row({
        id: 'prev-email',
        activity_date: '2026-12-27',
        bot: 'Personal Email',
        task_type: 'Emails sorted and filed',
        count: 20,
        minutes_each: 3,
        minutes_saved: 60,
      }),
      row({
        id: 'removed',
        activity_date: '2026-12-29',
        bot: 'Dashboard',
        task_type: 'Bank and finance syncs',
        minutes_saved: 120,
        removed_at: '2026-12-31T08:00:00.000Z',
      }),
    ],
    '2026-12-28',
  );

  assert.equal(summary.empty, false);
  assert.equal(summary.weekHours, 1);
  assert.equal(summary.totalHours, 2);
  assert.deepEqual(summary.weekByBot, [
    { name: 'Dashboard', hours: 0.5 },
    { name: 'Personal Email', hours: 0.5 },
  ]);
  assert.deepEqual(summary.totalByBot, [
    { name: 'Personal Email', hours: 1.5 },
    { name: 'Dashboard', hours: 0.5 },
  ]);
  assert.deepEqual(summary.weekByTaskType, [
    { name: 'Bank and finance syncs', hours: 0.5 },
    { name: 'Emails sorted and filed', hours: 0.5 },
  ]);
  assert.deepEqual(summary.totalByTaskType, [
    { name: 'Emails sorted and filed', hours: 1.5 },
    { name: 'Bank and finance syncs', hours: 0.5 },
  ]);
  assert.equal(summary.usesDefaultMinutes, false);
});

test('flags default minutes, ignores removed rows, and reports empty data', () => {
  const withDefault = aggregateBotTimeSaved(
    [
      row({
        id: 'default',
        activity_date: '2026-12-29',
        bot: 'Brief',
        task_type: 'Briefs delivered',
        minutes_source: 'default',
        minutes_saved: '12.0',
      }),
    ],
    '2026-12-28',
  );
  assert.equal(withDefault.usesDefaultMinutes, true);
  assert.equal(withDefault.weekHours, 0.2);
  assert.equal(formatBotHours(withDefault.weekHours), '0.2 hrs');

  const empty = aggregateBotTimeSaved(
    [
      row({
        id: 'gone',
        activity_date: '2026-12-29',
        bot: 'Brief',
        task_type: 'Briefs delivered',
        minutes_source: 'default',
        removed_at: '2026-12-30T00:00:00.000Z',
      }),
    ],
    '2026-12-28',
  );
  assert.equal(empty.empty, true);
  assert.equal(empty.weekHours, 0);
  assert.equal(empty.totalHours, 0);
  assert.equal(empty.usesDefaultMinutes, false);
  assert.deepEqual(empty.totalByBot, []);
});

test('falls back to count times minutes_each when minutes_saved is missing', () => {
  const summary = aggregateBotTimeSaved(
    [
      row({
        id: 'fallback',
        activity_date: '2026-12-31',
        bot: 'MMP Money',
        task_type: 'Bank and finance syncs',
        count: 3,
        minutes_each: '10.0',
        minutes_saved: null,
      }),
    ],
    '2026-12-28',
  );
  assert.equal(summary.weekHours, 0.5);
  assert.equal(summary.totalByTaskType[0]?.hours, 0.5);
});
