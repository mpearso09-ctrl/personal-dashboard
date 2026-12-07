import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOG_SLEEP_DESCRIPTION,
  SLEEP_COACH_RULES,
  hasAmbiguousSleepDate,
  lastSleepLog,
  logSleepSchema,
  parseSleepHours,
  planSleep,
  sleepConfirmation,
  sleepDate,
  sleepFromOutput,
  sleepRow,
  withSleepConfirmation,
} from './sleep-log.ts';

const TODAY = '2026-12-07';

test('stated sleep durations round to 0.1 hours', () => {
  const cases: [string, number][] = [
    ['slept 9h 55m', 9.9],
    ['slept 9h55m', 9.9],
    ['sleep 9.9 h', 9.9],
    ['sleep 9.9h', 9.9],
    ['slept 9 hours 55 minutes', 9.9],
    ['slept 9 hours and 55 minutes', 9.9],
    ['slept for 9 hrs 55 min', 9.9],
    ['sleep: 7.5 hours', 7.5],
    ['Sleep: 7.5 hours', 7.5],
    ['asleep for 7.5 hours', 7.5],
    ['slept 8 hours', 8],
  ];
  for (const [message, hours] of cases) {
    assert.equal(parseSleepHours(message), hours, message);
    const plan = planSleep(message, TODAY);
    assert.equal(plan.saveNow, true, message);
    assert.equal(plan.date, TODAY, message);
    assert.equal(plan.hours, hours, message);
  }
});

test('bed, wake, and awake time become hours asleep on the wake-up date', () => {
  const message = 'bed 8:30 PM, up 6:40 AM, awake 15 min';
  assert.equal(parseSleepHours(message), 9.9);
  assert.equal(parseSleepHours('bed 8:30pm, up 6:40am, awake 15 minutes'), 9.9);
  assert.equal(parseSleepHours('bed at 8:30 PM, woke up at 6:40 AM, awake for 15 min'), 9.9);
  assert.equal(parseSleepHours('bedtime 20:30, up 06:40, awake 15m'), 9.9);
  assert.equal(parseSleepHours('in bed 8:30 PM, up 6:40 AM'), 10.2);
  assert.equal(parseSleepHours('went to bed at 8 PM, got up at 6:40 AM, lay awake 15 min'), 10.4);
  const plan = planSleep('slept last night. bed 8:30 PM, up 6:40 AM, awake 15 min', TODAY);
  assert.equal(plan.hours, 9.9);
  assert.equal(plan.date, TODAY);
  assert.equal(plan.saveNow, true);
});

test('a stated duration is kept when the message also names bed and wake', () => {
  assert.equal(parseSleepHours('slept 8 hours, bed 8:30 PM, up 6:40 AM, awake 15 min'), 8);
});

test('no date and last night mean today, and yesterday and YYYY-MM-DD select that day', () => {
  assert.equal(sleepDate('slept 9h 55m', TODAY), TODAY);
  assert.equal(sleepDate('slept 9 hours 55 minutes last night', TODAY), TODAY);
  assert.equal(planSleep('sleep 9.9 h last night', TODAY).saveNow, true);
  assert.equal(planSleep('sleep 9.9 h last night', TODAY).date, TODAY);
  assert.equal(sleepDate('slept 7.5 hours yesterday', TODAY), '2026-12-06');
  assert.equal(planSleep('slept 7.5 hours yesterday', TODAY).saveNow, true);
  assert.equal(sleepDate('slept 8 hours on 2026-12-05', TODAY), '2026-12-05');
  assert.equal(planSleep('sleep: 7.5 hours 2026-12-01', TODAY).date, '2026-12-01');
  assert.equal(planSleep('slept 8 hours on Friday', TODAY).saveNow, false);
  assert.equal(planSleep('slept 8 hours on Friday', TODAY).hours, 8);
  assert.equal(hasAmbiguousSleepDate('slept 8 hours tomorrow', TODAY), true);
  assert.equal(planSleep('slept 8 hours on 2026-12-31', TODAY).saveNow, false);
  assert.equal(planSleep('slept 8 hours on 2026-02-31', TODAY).saveNow, false);
  assert.equal(sleepDate('slept 8 hours on 2026-12-31', TODAY), TODAY);
});

test('questions and goals are not logged', () => {
  assert.equal(planSleep('how long did I sleep last night?', TODAY).saveNow, false);
  assert.equal(planSleep('did I sleep 8 hours?', TODAY).saveNow, false);
  assert.equal(parseSleepHours('I want to sleep 8 hours'), null);
  assert.equal(parseSleepHours('goal sleep 8 hours'), null);
  assert.equal(parseSleepHours('I should sleep 8 hours'), null);
  assert.equal(parseSleepHours('I want to sleep 8 hours but I slept 7 hours'), 7);
  assert.equal(parseSleepHours('Weighed 180 lb, body fat 19.5%'), null);
});

test('the saved row writes sleep_hours and nothing else', () => {
  const row = sleepRow('user-1', TODAY, 9.9);
  assert.deepEqual(row, { user_id: 'user-1', date: TODAY, sleep_hours: 9.9 });
  assert.deepEqual(Object.keys(row).sort(), ['date', 'sleep_hours', 'user_id']);
});

test('the reply names the hours and the date', () => {
  const saved = { hours: 9.9, date: TODAY };
  assert.equal(sleepConfirmation(9.9, TODAY), `Saved 9.9 hours of sleep for ${TODAY}.`);
  assert.equal(withSleepConfirmation('Done.', saved), `Saved 9.9 hours of sleep for ${TODAY}.`);
  assert.equal(withSleepConfirmation('', saved), `Saved 9.9 hours of sleep for ${TODAY}.`);
  const partial = withSleepConfirmation('Logged your sleep.', saved);
  assert.match(partial, /9\.9/);
  assert.match(partial, new RegExp(TODAY));
  const already = `Saved 9.9 hours of sleep for ${TODAY}.`;
  assert.equal(withSleepConfirmation(already, saved), already);
  assert.equal(withSleepConfirmation('No sleep logged.', null), 'No sleep logged.');
});

test('log_sleep is strict and nullable, and a tool save can be read back', () => {
  assert.match(LOG_SLEEP_DESCRIPTION, /sleep_hours/);
  assert.match(SLEEP_COACH_RULES, /last night/);
  const parsed = logSleepSchema.safeParse({ hours: 9.9, date: null });
  assert.equal(parsed.success, true);
  assert.equal(logSleepSchema.safeParse({ hours: null }).success, false);
  const json = logSleepSchema.toJSONSchema() as {
    required?: string[];
    properties?: Record<string, { anyOf?: { type?: string }[]; oneOf?: { type?: string }[]; type?: string | string[] }>;
  };
  const keys = Object.keys(json.properties ?? {});
  assert.deepEqual([...(json.required ?? [])].sort(), [...keys].sort());
  for (const key of keys) {
    const property = json.properties?.[key];
    const types = [
      ...(Array.isArray(property?.type) ? property.type : property?.type ? [property.type] : []),
      ...(property?.anyOf ?? []).map((branch) => branch.type).filter((type): type is string => typeof type === 'string'),
      ...(property?.oneOf ?? []).map((branch) => branch.type).filter((type): type is string => typeof type === 'string'),
    ];
    assert.ok(types.includes('null'), `${key} must be nullable, got ${JSON.stringify(property)}`);
  }
  const found = lastSleepLog([
    { toolName: 'check_in', output: { ok: true, saved: { date: TODAY, weight_lbs: 180 } } },
    { toolName: 'log_sleep', output: { ok: true, saved: sleepRow('user-1', TODAY, 9.9) } },
  ]);
  assert.deepEqual(found, { date: TODAY, hours: 9.9 });
  assert.equal(sleepFromOutput({ ok: true, saved: { date: TODAY, sleep_hours: 9.9, weight_lbs: 180 } })?.hours, 9.9);
  assert.equal(sleepFromOutput({ ok: false, saved: { date: TODAY, sleep_hours: 9.9 } }), null);
});
