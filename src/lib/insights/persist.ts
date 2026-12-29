import type { SupabaseClient } from '@supabase/supabase-js';
import { INSIGHTS_OWNER_ID, type InsightsIntakeSource } from './constants.ts';
import { intakeReceipt, type IntakePayload } from './intake.ts';

export async function persistIntake(
  admin: SupabaseClient,
  source: InsightsIntakeSource,
  payload: IntakePayload,
) {
  let accepted = 0;
  let updated = 0;
  const skipped = 0;

  for (const activity of payload.activities) {
    const { data: existing } = await admin
      .from('insights_activities')
      .select('id')
      .eq('user_id', INSIGHTS_OWNER_ID)
      .eq('source', source)
      .eq('external_id', activity.external_id)
      .maybeSingle();

    const row = {
      user_id: INSIGHTS_OWNER_ID,
      source,
      external_id: activity.external_id,
      activity_date: activity.date,
      started_at: activity.started_at,
      ended_at: activity.ended_at,
      summary: activity.summary,
      domain: activity.domain,
      category: activity.category,
      suggested_category: activity.suggested_category,
      kind: activity.kind,
      completed: activity.completed,
      mike_minutes: activity.mike_minutes,
      estimated_manual_minutes: activity.estimated_manual_minutes,
      task_type: activity.task_type,
      // Leave a stored count alone when a later report omits it.
      ...(activity.prompt_count == null ? {} : { prompt_count: activity.prompt_count }),
      review_status: 'pending',
      removed_at: null,
      removed_reason: null,
    };

    if (existing?.id) {
      const { error } = await admin.from('insights_activities').update(row).eq('id', existing.id);
      if (error) throw new Error(error.message);
      updated += 1;
    } else {
      const { error } = await admin.from('insights_activities').insert(row);
      if (error) throw new Error(error.message);
      accepted += 1;
    }
  }

  if (payload.report_date) {
    const { data: status } = await admin
      .from('insights_day_status')
      .select('id, sources')
      .eq('user_id', INSIGHTS_OWNER_ID)
      .eq('status_date', payload.report_date)
      .maybeSingle();
    const sources = {
      ...((status?.sources as Record<string, string> | null) ?? {}),
      [source]: 'arrived',
    };
    if (status?.id) {
      await admin
        .from('insights_day_status')
        .update({ sources, removed_at: null })
        .eq('id', status.id);
    } else {
      await admin.from('insights_day_status').insert({
        user_id: INSIGHTS_OWNER_ID,
        status_date: payload.report_date,
        sources,
      });
    }
  }

  return intakeReceipt({
    accepted,
    updated,
    skipped,
    source,
    report_date: payload.report_date,
  });
}
