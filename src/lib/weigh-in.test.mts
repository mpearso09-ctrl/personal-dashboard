import assert from 'node:assert/strict';
import test from 'node:test';
import { kgToLbs } from './challenge-plan.ts';
import {
  CHECK_IN_DESCRIPTION,
  COACH_DAILY_COLUMNS,
  COACH_WEIGH_IN_COLUMNS,
  COACH_WEIGH_IN_FILTER,
  WEIGH_IN_COACH_RULES,
  buildWeighInPatch,
  checkInFromOutput,
  checkInRow,
  checkInSchema,
  finishWeighInReply,
  lastCheckIn,
  missingWeighInFields,
  parseWeighIn,
  planWeighIn,
  weighInConfirmation,
  weighInDate,
} from './weigh-in.ts';

const TODAY = '2026-12-02';

function saved(message: string) {
  return buildWeighInPatch(parseWeighIn(message));
}

test('weight, scale, and body fat from one weigh-in are kept together', () => {
  const patch = saved('Weighed 180.0 lb on the Sydney scale, body fat 19.5%');
  assert.equal(patch.weight_lbs, 180);
  assert.equal(patch.body_fat_pct, 19.5);
  assert.equal(patch.scale, 'Sydney');
  assert.equal('visceral_fat_pct' in patch, false);
  const plan = planWeighIn('Weighed 180.0 lb on the Sydney scale, body fat 19.5%', TODAY);
  assert.equal(plan.saveNow, true);
  assert.equal(plan.date, TODAY);
});

test('body fat phrasings save body_fat_pct and do not include weight', () => {
  const messages = [
    'body fat 19.5%',
    'body fat of 19.5%',
    'body fat: 19.5',
    'body fat is 19.5%',
    'bodyfat 19.5%',
    'body-fat 19.5%',
    '19.5% body fat',
    '19.5 percent body fat',
    'BF 19.5%',
    'bf 19.5',
    'bf: 19.5%',
    '19.5% bf',
  ];
  for (const message of messages) {
    const patch = saved(message);
    assert.equal(patch.body_fat_pct, 19.5, message);
    assert.equal('weight_lbs' in patch, false, message);
    assert.equal(planWeighIn(message, TODAY).saveNow, true, message);
  }
});

test('each body fat phrasing keeps the weight logged in the same message', () => {
  const messages = [
    'Weighed 180.0 lb on the Sydney scale, body fat 19.5%',
    'Weighed 180 lbs, 19.5% body fat',
    'weight is 180, BF 19.5%',
    '180 lb, bf 19.5',
    'Weighed 180 pounds. Body fat: 19.5%',
  ];
  for (const message of messages) {
    const patch = saved(message);
    assert.equal(patch.weight_lbs, 180, message);
    assert.equal(patch.body_fat_pct, 19.5, message);
    assert.equal('body_fat_pct' in checkInRow('user-1', TODAY, { weight_lbs: patch.weight_lbs }), false);
  }
});

test('weight alone does not include body fat, and body fat alone does not include weight', () => {
  const weight = saved('Weighed 180 lb');
  assert.deepEqual(weight, { weight_lbs: 180 });
  const fat = saved('bf 19.5');
  assert.deepEqual(fat, { body_fat_pct: 19.5 });
  const fatRow = checkInRow('user-1', TODAY, fat);
  assert.deepEqual(fatRow, { user_id: 'user-1', date: TODAY, body_fat_pct: 19.5 });
  assert.equal('weight_lbs' in fatRow, false);
  const weightRow = checkInRow('user-1', TODAY, weight);
  assert.equal('body_fat_pct' in weightRow, false);
});

test('kilograms convert to pounds and visceral fat is stored beside body fat', () => {
  const patch = saved('Weighed 82 kg on my Withings scale, body fat 19.5%, visceral fat 8.5%');
  assert.equal(patch.weight_lbs, Math.round(kgToLbs(82) * 10) / 10);
  assert.equal(patch.body_fat_pct, 19.5);
  assert.equal(patch.visceral_fat_pct, 8.5);
  assert.equal(patch.scale, 'Withings');
  for (const message of ['visceral fat 8%', '8% visceral fat', 'VF 8', 'vf 8.5%']) {
    const visceral = message.includes('8.5') ? 8.5 : 8;
    assert.equal(saved(message).visceral_fat_pct, visceral, message);
    assert.equal('body_fat_pct' in saved(message), false, message);
  }
});

test('questions and goals are not logged as weigh-ins', () => {
  assert.equal(planWeighIn('what was my body fat today?', TODAY).saveNow, false);
  assert.equal(planWeighIn('what was my body fat today?', TODAY).askedBodyFat, true);
  assert.equal(planWeighIn('what was my visceral fat yesterday?', TODAY).askedVisceralFat, true);
  assert.equal(planWeighIn('what was my weigh-in today?', TODAY).askedBodyFat, true);
  assert.deepEqual(saved('I want to weigh 170 lb'), {});
  assert.deepEqual(saved('goal body fat 15%'), {});
  assert.deepEqual(saved('goal weight 170'), {});
  const mixed = saved('goal weight 170 but I weighed 180 lb, bf 19.5');
  assert.equal(mixed.weight_lbs, 180);
  assert.equal(mixed.body_fat_pct, 19.5);
});

test('yesterday and an explicit date choose the weigh-in day', () => {
  assert.equal(weighInDate('Weighed 180 lb yesterday, bf 19.5', TODAY), '2026-12-01');
  assert.equal(weighInDate('Weighed 180 lb on 2026-11-30, body fat 19.5%', TODAY), '2026-11-30');
  assert.equal(weighInDate('Weighed 180 lb', TODAY), TODAY);
  assert.equal(planWeighIn('Weighed 180 lb on Friday, bf 19.5', TODAY).saveNow, false);
});

test('a model reply that omits body fat still confirms the saved percentage', () => {
  const savedPatch = saved('Weighed 180.0 lb on the Sydney scale, body fat 19.5%');
  const reply = finishWeighInReply({
    modelReply: 'Logged 180.0 lb on the Sydney scale.',
    recorded: savedPatch,
    reading: null,
    askedBodyFat: false,
    askedVisceralFat: false,
  });
  assert.match(reply, /body fat 19\.5%/);
  assert.match(reply, /Logged 180\.0 lb/);
  const already = finishWeighInReply({
    modelReply: 'Saved 180.0 lb, body fat 19.5% on the Sydney scale.',
    recorded: savedPatch,
    reading: null,
    askedBodyFat: false,
    askedVisceralFat: false,
  });
  assert.equal(already, 'Saved 180.0 lb, body fat 19.5% on the Sydney scale.');
  assert.equal(weighInConfirmation(savedPatch), 'Saved 180.0 lb, body fat 19.5% on the Sydney scale.');
});

test('a body fat question includes body_fat_pct from the stored day', () => {
  const told = finishWeighInReply({
    modelReply: 'No body fat is recorded.',
    recorded: null,
    reading: { date: TODAY, weight_lbs: 180, body_fat_pct: 19.5, visceral_fat_pct: null, scale: 'Sydney' },
    askedBodyFat: true,
    askedVisceralFat: false,
  });
  assert.equal(told, `Body fat on ${TODAY} was 19.5%.`);
  assert.match(told, /19\.5/);
  const empty = finishWeighInReply({
    modelReply: 'Done.',
    recorded: null,
    reading: { date: TODAY, weight_lbs: 180, body_fat_pct: null, visceral_fat_pct: 8, scale: null },
    askedBodyFat: true,
    askedVisceralFat: true,
  });
  assert.match(empty, new RegExp(`No body fat is recorded for ${TODAY}`));
  assert.match(empty, /Visceral fat on 2026-12-02 was 8\.0%/);
});

test('status columns and the check-in tool expose body_fat_pct without making fields optional', () => {
  assert.match(COACH_DAILY_COLUMNS, /body_fat_pct/);
  assert.match(COACH_DAILY_COLUMNS, /visceral_fat_pct/);
  assert.match(COACH_WEIGH_IN_COLUMNS, /body_fat_pct/);
  assert.match(COACH_WEIGH_IN_FILTER, /body_fat_pct\.not\.is\.null/);
  assert.match(COACH_WEIGH_IN_FILTER, /weight_lbs\.not\.is\.null/);
  assert.match(CHECK_IN_DESCRIPTION, /bf 19\.5/);
  assert.match(WEIGH_IN_COACH_RULES, /body_fat_pct/);
  const parsed = checkInSchema.safeParse({
    weight: 180,
    unit: 'lb',
    body_fat_pct: 19.5,
    visceral_fat_pct: null,
    scale: 'Sydney',
    energy: null,
    date: null,
  });
  assert.equal(parsed.success, true);
  const missing = checkInSchema.safeParse({ weight: null, unit: null, scale: null, energy: null, date: null });
  assert.equal(missing.success, false);
  const json = checkInSchema.toJSONSchema() as {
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
});

test('a check-in that omitted body fat can be filled without touching the saved weight', () => {
  const want = saved('Weighed 180 lb, bf 19.5');
  const have = { weight_lbs: 180 };
  const missing = missingWeighInFields(want, have);
  assert.deepEqual(missing, { body_fat_pct: 19.5 });
  const tool = checkInFromOutput({ ok: true, saved: { user_id: 'user-1', date: TODAY, weight_lbs: 180, scale: 'Sydney' } });
  assert.deepEqual(tool, { date: TODAY, patch: { weight_lbs: 180, scale: 'Sydney' } });
  const found = lastCheckIn([
    { toolName: 'log_food', output: { ok: true } },
    { toolName: 'check_in', output: { ok: true, saved: { date: TODAY, weight_lbs: 180, body_fat_pct: 19.5 } } },
  ]);
  assert.equal(found?.patch.body_fat_pct, 19.5);
  assert.equal(found?.patch.weight_lbs, 180);
});
