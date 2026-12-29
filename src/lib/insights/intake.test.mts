import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseIntakeBody,
  sourceAllowedForKey,
  toolNameAllowedForKey,
  validateIntakeAuth,
  validateIntakePayload,
} from './intake.ts';
import { looksLikeIntakeKey, newIntakeKey } from './keys.ts';

test('coach pdk keys cannot authenticate intake', () => {
  assert.equal(validateIntakeAuth('pdk_abcdefghijklmnopqrstuvwxyz').ok, false);
  assert.equal(validateIntakeAuth('').ok, false);
  assert.equal(validateIntakeAuth('idk_short').ok, false);
  const key = newIntakeKey();
  assert.equal(looksLikeIntakeKey(key), true);
  assert.equal(validateIntakeAuth(key).ok, true);
});

test('payload validation size-limits and requires stable ids', () => {
  const good = validateIntakePayload({
    report_date: '2026-12-28',
    activities: [{
      external_id: 'claude-1',
      summary: 'Drafted a follow-up',
      suggested_category: 'Customers, sales & marketing',
      kind: 'ai_assisted',
      mike_minutes: 8,
      task_type: 'draft_email',
    }],
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.payload.activities[0].category, 'customers_sales_marketing');
    assert.equal(good.payload.activities[0].date, '2026-12-28');
  }

  assert.equal(validateIntakePayload({ activities: [{ summary: 'No id' }] }).ok, false);
  assert.equal(parseIntakeBody('x'.repeat(200000)).ok, false);
  assert.equal(parseIntakeBody('{').ok, false);
});

test('a key bound to Claude cannot submit as OpenAI', () => {
  assert.equal(sourceAllowedForKey('claude', 'openai'), false);
  assert.equal(sourceAllowedForKey('claude', 'claude'), true);
  assert.equal(sourceAllowedForKey('openai', undefined), true);
});

test('prompt_count is kept when sent and null when missing', () => {
  const parsed = validateIntakePayload({
    report_date: '2026-12-29',
    activities: [
      { external_id: 'a', summary: 'With', prompt_count: 12 },
      { external_id: 'b', summary: 'Without' },
    ],
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.payload.activities.map((row) => row.prompt_count), [12, null]);
});

test('existing Claude payloads still validate and large by-hand estimates are kept', () => {
  const good = validateIntakePayload({
    report_date: '2026-12-28',
    activities: [{
      external_id: 'claude-1',
      summary: 'Drafted a follow-up',
      mike_minutes: 8,
      estimated_manual_minutes: 5000,
    }],
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.payload.activities[0].estimated_manual_minutes, 5000);
    assert.equal(good.payload.activities[0].mike_minutes, 8);
    assert.equal(good.payload.tool_name, null);
  }

  const capped = validateIntakePayload({
    activities: [{
      external_id: 'claude-2',
      summary: 'Huge estimate',
      date: '2026-12-28',
      mike_minutes: 2000,
      estimated_manual_minutes: 90000,
    }],
  });
  assert.equal(capped.ok, true);
  if (capped.ok) {
    assert.equal(capped.payload.activities[0].mike_minutes, 1440);
    assert.equal(capped.payload.activities[0].estimated_manual_minutes, 60000);
  }
});

test('extra AI intake accepts a short tool name', () => {
  const good = validateIntakePayload({
    report_date: '2026-12-28',
    tool_name: 'Gemini',
    activities: [{
      external_id: 'gem-1',
      summary: 'Compared vendors',
      mike_minutes: 12,
      estimated_manual_minutes: 40,
    }],
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.payload.tool_name, 'Gemini');
    assert.equal(good.payload.activities[0].tool_name, 'Gemini');
  }
  assert.equal(toolNameAllowedForKey('other_ai', 'Gemini', 'Gemini'), true);
  assert.equal(toolNameAllowedForKey('other_ai', 'Gemini', 'Copilot'), false);
  assert.equal(toolNameAllowedForKey('claude', null, undefined), true);
});
