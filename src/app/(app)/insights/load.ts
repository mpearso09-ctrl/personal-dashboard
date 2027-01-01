import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows } from '@/lib/utils';
import type { BotTimeSavedRow } from '@/lib/insights/bot-time-saved';
import type {
  InsightsActivity,
  InsightsDayStatus,
  InsightsNarrative,
  InsightsQuestion,
  InsightsRule,
  InsightsTaskEstimate,
} from '@/lib/insights/types';

async function page<T>(
  query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const result = await query;
  if (result.error) throw new Error(result.error.message);
  return result;
}

export async function loadInsightsRange(
  supabase: SupabaseClient,
  start: string,
  end: string,
) {
  const [activities, statuses, narratives, questions, rules, estimates] = await Promise.all([
    fetchAllRows<InsightsActivity>((from, to) =>
      page(supabase
        .from('insights_activities')
        .select('*')
        .is('removed_at', null)
        .gte('activity_date', start)
        .lte('activity_date', end)
        .order('activity_date')
        .range(from, to)),
    ),
    fetchAllRows<InsightsDayStatus>((from, to) =>
      page(supabase
        .from('insights_day_status')
        .select('*')
        .is('removed_at', null)
        .gte('status_date', start)
        .lte('status_date', end)
        .range(from, to)),
    ),
    fetchAllRows<InsightsNarrative>((from, to) =>
      page(supabase
        .from('insights_narratives')
        .select('*')
        .is('removed_at', null)
        .gte('period_start', start)
        .lte('period_start', end)
        .range(from, to)),
    ),
    fetchAllRows<InsightsQuestion>((from, to) =>
      page(supabase
        .from('insights_questions')
        .select('*')
        .is('removed_at', null)
        .order('created_at', { ascending: false })
        .range(from, to)),
    ),
    fetchAllRows<InsightsRule>((from, to) =>
      page(supabase
        .from('insights_rules')
        .select('*')
        .is('removed_at', null)
        .order('created_at', { ascending: false })
        .range(from, to)),
    ),
    fetchAllRows<InsightsTaskEstimate>((from, to) =>
      page(supabase
        .from('insights_task_estimates')
        .select('*')
        .is('removed_at', null)
        .order('label')
        .range(from, to)),
    ),
  ]);

  return { activities, statuses, narratives, questions, rules, estimates };
}

export async function loadBotTimeSaved(supabase: SupabaseClient) {
  return fetchAllRows<BotTimeSavedRow>((from, to) =>
    page(supabase
      .from('bot_time_saved')
      .select('id, user_id, activity_date, bot, task_type, count, minutes_each, minutes_source, minutes_saved, updated_at, removed_at')
      .is('removed_at', null)
      .order('activity_date')
      .range(from, to)),
  );
}

export async function latestProcessedDay(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase
    .from('insights_day_status')
    .select('status_date')
    .is('removed_at', null)
    .order('status_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.status_date ?? null;
}
