import assert from 'node:assert/strict';
import test from 'node:test';
import { parseIntakeBody, sourceAllowedForKey, validateIntakeAuth, validateIntakePayload } from './intake.ts';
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
