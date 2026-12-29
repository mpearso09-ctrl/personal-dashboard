import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateDay, aggregateWeek, averageKpis, compareWeeks, dailyKpis, estimateMinutes, savedMinutes } from './aggregate.ts';
import type { InsightsActivity, InsightsDayStatus } from './types.ts';

function activity(partial: Partial<InsightsActivity> & Pick<InsightsActivity, 'id' | 'kind' | 'summary'>): InsightsActivity {
  return {
    user_id: 'ef7d8079-ded2-486a-b0c8-d0812f890c07',
    source: 'grok',
    external_id: partial.id,
    activity_date: '2026-12-28',
    started_at: null,
    ended_at: null,
    domain: 'work',
    category: 'business_operations',
    suggested_category: null,
    completed: true,
    mike_minutes: 0,
    estimated_manual_minutes: null,
    task_type: null,
    prompt_count: null,
    review_status: 'reviewed',
    created_at: '2026-12-29T07:00:00.000Z',
    updated_at: '2026-12-29T07:00:00.000Z',
    removed_at: null,
    removed_reason: null,
    ...partial,
  };
}

const estimates = { draft_email: 15, find_email: 10, other: 20 };

test('overlapping Mike minutes count once and AI wins over calendar', () => {
  const metrics = aggregateDay(
    '2026-12-28',
    [
      activity({
        id: 'cal',
        kind: 'human',
        summary: 'Calendar block',
        source: 'calendar',
        started_at: '2026-12-28T13:00:00.000Z',
        ended_at: '2026-12-28T14:00:00.000Z',
        mike_minutes: 60,
        category: 'management_people',
      }),
      activity({
        id: 'ai',
        kind: 'ai_assisted',
        summary: 'Drafted a note',
        source: 'claude',
        started_at: '2026-12-28T13:15:00.000Z',
        ended_at: '2026-12-28T13:45:00.000Z',
        mike_minutes: 30,
        estimated_manual_minutes: 15,
        task_type: 'draft_email',
        category: 'customers_sales_marketing',
      }),
    ],
    {
      id: 's',
      user_id: 'ef7d8079-ded2-486a-b0c8-d0812f890c07',
      status_date: '2026-12-28',
      sources: { grok: 'arrived', claude: 'arrived', openai: 'missing', google_calendar: 'arrived', nextcloud: 'arrived' },
      sleep_minutes: 480,
      processed_at: '2026-12-29T07:00:00.000Z',
      notes: null,
      removed_at: null,
    },
    estimates,
  );

  // 9:00-10:00 Halifax is 13:00-14:00 UTC in winter (AST, UTC-4).
  assert.equal(metrics.recordedMinutes, 60);
  assert.equal(metrics.aiMinutes, 30);
  assert.equal(metrics.byCategory.customers_sales_marketing, 30);
  assert.equal(metrics.byCategory.management_people, 30);
  assert.equal(metrics.aiByTool.claude, 30);
  assert.equal(metrics.missingSources.includes('openai'), true);
});

test('leisure saves nothing and automated work is separate', () => {
  const metrics = aggregateDay(
    '2026-12-28',
    [
      activity({
        id: 'fun',
        kind: 'ai_assisted',
        summary: 'Looked up a hobby',
        mike_minutes: 10,
        estimated_manual_minutes: 40,
        category: 'leisure_curiosity',
        domain: 'personal',
      }),
      activity({
        id: 'bg',
        kind: 'automated',
        summary: 'Overnight digest',
        mike_minutes: 0,
        estimated_manual_minutes: 25,
        source: 'grok',
      }),
    ],
    null,
    estimates,
  );
  assert.equal(metrics.timeSavedMinutes, 0);
  assert.equal(metrics.aiWorkMinutes, 65);
  assert.equal(metrics.automatedCount, 1);
  assert.equal(metrics.automatedEstimatedMinutes, 25);
  assert.equal(metrics.recordedMinutes, 10);
});

test('pending suggested categories still count, and removed rows do not', () => {
  const metrics = aggregateDay(
    '2026-12-28',
    [
      activity({
        id: 'pending',
        kind: 'ai_assisted',
        summary: 'Filed a receipt',
        category: 'uncategorized',
        suggested_category: 'money_legal',
        mike_minutes: 8,
        estimated_manual_minutes: 15,
        review_status: 'pending',
        source: 'openai',
      }),
      activity({
        id: 'gone',
        kind: 'human',
        summary: 'Removed',
        mike_minutes: 50,
        removed_at: '2026-12-29T08:00:00.000Z',
      }),
    ],
    null,
    estimates,
  );
  assert.equal(metrics.recordedMinutes, 8);
  assert.equal(metrics.byCategory.money_legal, 8);
});

test('unrecorded time uses waking minutes after sleep', () => {
  const status: InsightsDayStatus = {
    id: 's',
    user_id: 'x',
    status_date: '2026-12-28',
    sources: {},
    sleep_minutes: 420,
    processed_at: null,
    notes: null,
    removed_at: null,
  };
  const metrics = aggregateDay(
    '2026-12-28',
    [activity({ id: 'a', kind: 'human', summary: 'Work', mike_minutes: 60 })],
    status,
    estimates,
  );
  assert.equal(metrics.wakingMinutes, 1020);
  assert.equal(metrics.unrecordedMinutes, 960);
});

test('week totals add days and compare with the previous week', () => {
  const week = aggregateWeek(
    '2026-12-21',
    [
      activity({ id: 'mon', kind: 'human', summary: 'Monday', activity_date: '2026-12-21', mike_minutes: 30 }),
      activity({ id: 'tue', kind: 'ai_assisted', summary: 'Tuesday', activity_date: '2026-12-22', mike_minutes: 10, estimated_manual_minutes: 40 }),
    ],
    [],
    estimates,
    '2026-12-22',
  );
  assert.equal(week.days.length, 2);
  assert.equal(week.recordedMinutes, 40);
  assert.equal(week.timeSavedMinutes, 30);

  const previous = aggregateWeek('2026-12-14', [], [], estimates);
  const delta = compareWeeks(week, previous);
  assert.equal(delta.recordedMinutes, 40);
});

test('task estimates fall back to the type default', () => {
  assert.equal(estimateMinutes({ estimated_manual_minutes: null, task_type: 'find_email' }, estimates), 10);
  assert.equal(estimateMinutes({ estimated_manual_minutes: 12, task_type: 'find_email' }, estimates), 12);
});

test('saved minutes per activity match the day total', () => {
  const rows = [
    activity({ id: 'a', kind: 'ai_assisted', summary: 'Report', mike_minutes: 10, estimated_manual_minutes: 60 }),
    activity({ id: 'b', kind: 'ai_assisted', summary: 'Slow', mike_minutes: 30, estimated_manual_minutes: 20 }),
    activity({ id: 'c', kind: 'ai_assisted', summary: 'Open', completed: false, mike_minutes: 5, estimated_manual_minutes: 60 }),
    activity({ id: 'd', kind: 'ai_assisted', summary: 'Trivia', category: 'leisure_curiosity', mike_minutes: 2, estimated_manual_minutes: 30 }),
    activity({ id: 'e', kind: 'automated', summary: 'Briefing', mike_minutes: 0, estimated_manual_minutes: 40 }),
  ];
  assert.deepEqual(rows.map((row) => savedMinutes(row, estimates)), [50, 0, 0, 0, 0]);
  assert.equal(aggregateDay(rows[0].activity_date, rows, null, estimates).timeSavedMinutes, 50);
});

test('daily KPIs count prompts and tasks, and average only recorded days', () => {
  const rows = [
    activity({ id: 'a', kind: 'ai_assisted', summary: 'Report', mike_minutes: 10, estimated_manual_minutes: 60, prompt_count: 5 }),
    activity({ id: 'b', kind: 'ai_assisted', summary: 'Open', completed: false, mike_minutes: 4, estimated_manual_minutes: 30 }),
    activity({ id: 'c', kind: 'automated', summary: 'Briefing', estimated_manual_minutes: 40 }),
    activity({ id: 'd', kind: 'human', summary: 'Meeting', mike_minutes: 60 }),
    activity({ id: 'e', kind: 'ai_assisted', summary: 'Earlier', activity_date: '2026-12-26', mike_minutes: 20, estimated_manual_minutes: 40, prompt_count: 9 }),
    activity({ id: 'f', kind: 'ai_assisted', summary: 'Too old', activity_date: '2026-12-21', mike_minutes: 1, estimated_manual_minutes: 999, prompt_count: 99 }),
  ];
  const day = dailyKpis('2026-12-28', rows, estimates);
  assert.deepEqual(day, {
    prompts: 5, tasksWithPrompts: 1, promptedTasks: 2, tasks: 3, completed: 2, automated: 1,
    involvementMinutes: 10, manualMinutes: 60, savedMinutes: 50, multiplier: 6,
  });
  const average = averageKpis('2026-12-28', rows, estimates);
  assert.equal(average.days, 2);
  assert.equal(average.kpis.prompts, 7);
  assert.equal(average.kpis.tasks, 2);
  assert.equal(average.kpis.multiplier, 100 / 30);
  assert.equal(dailyKpis('2026-12-27', rows, estimates).prompts, null);
});
