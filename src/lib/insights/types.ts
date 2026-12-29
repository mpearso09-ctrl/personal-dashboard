import type {
  InsightsCategory,
  InsightsDaySource,
  InsightsDomain,
  InsightsKind,
  InsightsSource,
} from './constants.ts';

export type InsightsActivity = {
  id: string;
  user_id: string;
  source: InsightsSource;
  tool_name: string | null;
  external_id: string;
  activity_date: string;
  started_at: string | null;
  ended_at: string | null;
  summary: string;
  domain: InsightsDomain;
  category: InsightsCategory;
  suggested_category: InsightsCategory | null;
  kind: InsightsKind;
  completed: boolean;
  mike_minutes: number;
  estimated_manual_minutes: number | null;
  task_type: string | null;
  prompt_count: number | null;
  review_status: 'pending' | 'reviewed';
  created_at: string;
  updated_at: string;
  removed_at: string | null;
  removed_reason: string | null;
};

export type InsightsTaskEstimate = {
  id: string;
  user_id: string;
  task_type: string;
  label: string;
  manual_minutes: number;
  removed_at: string | null;
};

export type InsightsQuestion = {
  id: string;
  user_id: string;
  activity_id: string | null;
  external_id: string | null;
  activity_date: string | null;
  question: string;
  options: unknown;
  answer: string | null;
  answered_at: string | null;
  answered_by: 'mike' | 'nightly_job' | null;
  created_at: string;
  removed_at: string | null;
};

export type InsightsRule = {
  id: string;
  user_id: string;
  match_text: string;
  source: InsightsSource | null;
  category: InsightsCategory | null;
  domain: InsightsDomain | null;
  kind: InsightsKind | null;
  task_type: string | null;
  created_from_question_id: string | null;
  created_at: string;
  removed_at: string | null;
};

export type InsightsDayStatus = {
  id: string;
  user_id: string;
  status_date: string;
  sources: Partial<Record<string, 'arrived' | 'missing'>>;
  sleep_minutes: number | null;
  processed_at: string | null;
  notes: string | null;
  removed_at: string | null;
};

export type InsightsNarrative = {
  id: string;
  user_id: string;
  period_kind: 'day' | 'week';
  period_start: string;
  period_end: string;
  body: string;
  created_at: string;
  updated_at: string;
  removed_at: string | null;
};

export type InsightsIntakeKey = {
  id: string;
  user_id: string;
  source: 'claude' | 'openai' | 'other_ai';
  tool_name: string | null;
  key_prefix: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

export type AiToolBreakdown = {
  tasks: number;
  promptingMinutes: number;
  estimatedWorkMinutes: number;
  timeSavedMinutes: number;
};

export type PeriodMetrics = {
  recordedMinutes: number;
  unrecordedMinutes: number;
  wakingMinutes: number;
  sleepMinutes: number;
  sleepAssumed: boolean;
  byCategory: Record<InsightsCategory, number>;
  byDomain: Record<InsightsDomain, number>;
  byTimeOfDay: Record<TimeOfDay, number>;
  aiMinutes: number;
  aiShare: number;
  aiByTool: Record<string, number>;
  aiToolBreakdown: Record<string, AiToolBreakdown>;
  aiWorkMinutes: number;
  mikeMinutesOnAi: number;
  timeSavedMinutes: number;
  automatedCount: number;
  automatedEstimatedMinutes: number;
  automatedMikeMinutes: number;
};

export type DailyKpis = {
  /** Null when no task that day came with a prompt count. */
  prompts: number | null;
  tasksWithPrompts: number;
  promptedTasks: number;
  tasks: number;
  completed: number;
  automated: number;
  involvementMinutes: number;
  manualMinutes: number;
  savedMinutes: number;
  multiplier: number | null;
};

export type DayMetrics = PeriodMetrics & {
  date: string;
  missingSources: InsightsDaySource[];
  arrivedSources: InsightsDaySource[];
};

export type WeekMetrics = PeriodMetrics & {
  weekStart: string;
  weekEnd: string;
  days: DayMetrics[];
};
