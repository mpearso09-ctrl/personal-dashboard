import assert from 'node:assert/strict';
import test from 'node:test';
import { insightsAccessDecision, isInsightsOwner } from './access.ts';
import { INSIGHTS_OWNER_ID } from './constants.ts';
import {
  narrativeFromAggregates,
  narrativeIsStale,
  sanitizeShareText,
  shareNarrative,
  usableStoredNarrative,
} from './narrative.ts';
import { aggregateDay } from './aggregate.ts';

test('only Mike can open Weekly insights', () => {
  assert.equal(isInsightsOwner(INSIGHTS_OWNER_ID), true);
  assert.equal(isInsightsOwner('00000000-0000-0000-0000-000000000000'), false);
  assert.deepEqual(insightsAccessDecision(null), { allowed: false, reason: 'signed_out' });
  assert.deepEqual(insightsAccessDecision('someone-else'), { allowed: false, reason: 'not_owner' });
  assert.deepEqual(insightsAccessDecision(INSIGHTS_OWNER_ID), { allowed: true, reason: 'ok' });
});

test('share text stays generic and drops private lines', () => {
  const metrics = aggregateDay('2026-12-28', [], null, {});
  const generated = narrativeFromAggregates(metrics, 'This week');
  assert.match(generated, /estimates/i);
  assert.equal(generated.includes('Russell'), false);
  const cleaned = sanitizeShareText('Time went to operations.\nRussell asked about a special moment.\nAI saved time.');
  assert.equal(cleaned.includes('Russell'), false);
  assert.equal(cleaned.includes('special moment'), false);
  assert.match(shareNarrative('Stored week summary.', metrics, 'This week'), /Stored week summary/);
});

test('a weekly narrative older than activities is treated as stale', () => {
  const narrative = {
    body: 'Old totals: saved 10 minutes.',
    created_at: '2026-12-27T08:00:00.000Z',
    updated_at: '2026-12-27T08:00:00.000Z',
  };
  const activities = [{
    activity_date: '2026-12-28',
    created_at: '2026-12-28T12:00:00.000Z',
    updated_at: '2026-12-28T18:00:00.000Z',
    removed_at: null,
  }];
  assert.equal(narrativeIsStale(narrative, activities, '2026-12-21', '2026-12-27'), false);
  assert.equal(narrativeIsStale(narrative, activities, '2026-12-22', '2026-12-28'), true);
  assert.equal(usableStoredNarrative(narrative, activities, '2026-12-22', '2026-12-28'), null);
  const metrics = aggregateDay('2026-12-28', [], null, {});
  const generated = shareNarrative(
    usableStoredNarrative(narrative, activities, '2026-12-22', '2026-12-28'),
    metrics,
    'This week',
  );
  assert.equal(generated.includes('Old totals'), false);
  assert.match(generated, /estimates/i);
});
