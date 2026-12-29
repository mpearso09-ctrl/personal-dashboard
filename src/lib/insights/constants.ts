export const INSIGHTS_OWNER_ID = 'ef7d8079-ded2-486a-b0c8-d0812f890c07';

export const INSIGHTS_TIME_ZONE = 'America/Halifax';

export const INSIGHTS_SOURCES = [
  'grok',
  'claude',
  'openai',
  'calendar',
  'nextcloud',
  'manual',
  'other_ai',
] as const;

export type InsightsSource = (typeof INSIGHTS_SOURCES)[number];

export const SOURCE_LABELS: Record<InsightsSource, string> = {
  grok: 'Grok',
  claude: 'Claude',
  openai: 'ChatGPT',
  calendar: 'Google Calendar',
  nextcloud: 'Work calendar',
  manual: 'Manual',
  other_ai: 'Other AI',
};

export function sourceLabel(source: string, toolName?: string | null): string {
  if (source === 'other_ai') {
    const name = toolName?.trim();
    return name || SOURCE_LABELS.other_ai;
  }
  return SOURCE_LABELS[source as InsightsSource] ?? source;
}

export function activitySourceLabel(activity: {
  source: string;
  tool_name?: string | null;
}): string {
  return sourceLabel(activity.source, activity.tool_name);
}

/** Grouping key for AI-by-tool figures. Extra tools use their short name. */
export function aiToolKey(activity: {
  source: string;
  tool_name?: string | null;
}): string {
  if (activity.source === 'other_ai') {
    const name = activity.tool_name?.trim();
    return name || 'other_ai';
  }
  return activity.source;
}

export const INSIGHTS_INTAKE_SOURCES = ['claude', 'openai', 'other_ai'] as const;
export type InsightsIntakeSource = (typeof INSIGHTS_INTAKE_SOURCES)[number];

export const INSIGHTS_AI_SOURCES = ['grok', 'claude', 'openai', 'other_ai'] as const;

export const INSIGHTS_DAY_SOURCES = [
  'grok',
  'claude',
  'openai',
  'google_calendar',
  'nextcloud',
] as const;
export type InsightsDaySource = (typeof INSIGHTS_DAY_SOURCES)[number];

export const INSIGHTS_CATEGORIES = [
  'management_people',
  'business_operations',
  'customers_sales_marketing',
  'building_ai_software',
  'money_legal',
  'home_family_errands',
  'health_fitness',
  'leisure_curiosity',
  'uncategorized',
] as const;
export type InsightsCategory = (typeof INSIGHTS_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<InsightsCategory, string> = {
  management_people: 'Management & people',
  business_operations: 'Business operations',
  customers_sales_marketing: 'Customers, sales & marketing',
  building_ai_software: 'Building AI & software',
  money_legal: 'Money & legal',
  home_family_errands: 'Home, family & errands',
  health_fitness: 'Health & fitness',
  leisure_curiosity: 'Leisure & curiosity',
  uncategorized: 'Uncategorized',
};

export const INSIGHTS_KINDS = ['human', 'ai_assisted', 'automated'] as const;
export type InsightsKind = (typeof INSIGHTS_KINDS)[number];

export const KIND_LABELS: Record<InsightsKind, string> = {
  human: 'Human / calendar time',
  ai_assisted: 'AI-assisted (Mike initiated)',
  automated: 'Automated background AI',
};

export const INSIGHTS_DOMAINS = ['work', 'personal'] as const;
export type InsightsDomain = (typeof INSIGHTS_DOMAINS)[number];

export const DEFAULT_SLEEP_MINUTES = 480;
export const INTAKE_MAX_BYTES = 131072;
export const INTAKE_MAX_ACTIVITIES = 200;
export const INTAKE_KEY_PREFIX = 'idk_';
export const MAX_MIKE_MINUTES = 1440;
export const MAX_ESTIMATED_MANUAL_MINUTES = 60000;
export const MAX_TOOL_NAME_LENGTH = 40;

export function normalizeToolName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name || name.length > MAX_TOOL_NAME_LENGTH) return null;
  return name;
}

export const DEFAULT_TASK_ESTIMATES: { task_type: string; label: string; manual_minutes: number }[] = [
  { task_type: 'find_email', label: 'Find an email', manual_minutes: 10 },
  { task_type: 'draft_email', label: 'Draft an email', manual_minutes: 15 },
  { task_type: 'reply_email', label: 'Reply to an email', manual_minutes: 12 },
  { task_type: 'read_email', label: 'Read and triage email', manual_minutes: 5 },
  { task_type: 'research_purchase', label: 'Research a purchase', manual_minutes: 45 },
  { task_type: 'review_contract', label: 'Review a contract', manual_minutes: 90 },
  { task_type: 'schedule_meeting', label: 'Schedule a meeting', manual_minutes: 15 },
  { task_type: 'summarize_document', label: 'Summarize a document', manual_minutes: 30 },
  { task_type: 'write_report', label: 'Write a report', manual_minutes: 60 },
  { task_type: 'code_change', label: 'Make a software change', manual_minutes: 45 },
  { task_type: 'debug_issue', label: 'Debug an issue', manual_minutes: 40 },
  { task_type: 'research_topic', label: 'Research a topic', manual_minutes: 40 },
  { task_type: 'prepare_meeting', label: 'Prepare for a meeting', manual_minutes: 30 },
  { task_type: 'customer_followup', label: 'Customer follow-up', manual_minutes: 20 },
  { task_type: 'file_expense', label: 'File an expense', manual_minutes: 15 },
  { task_type: 'data_entry', label: 'Data entry', manual_minutes: 20 },
  { task_type: 'calendar_review', label: 'Review the calendar', manual_minutes: 10 },
  { task_type: 'plan_day', label: 'Plan the day', manual_minutes: 15 },
  { task_type: 'other', label: 'Other task', manual_minutes: 20 },
];

export const ASSUMPTIONS = [
  'All figures are estimates.',
  'Times are America/Halifax. Morning is 5:00–11:59, afternoon 12:00–16:59, evening 17:00–4:59.',
  'Overlapping minutes of Mike\'s own time count once. AI-assisted time wins over calendar time.',
  'Waking time is 24 hours minus sleep. Missing sleep is treated as 8 hours.',
  'Unrecorded time is waking time not covered by Mike\'s recorded activities.',
  'AI share is the portion of recorded waking time that involved AI, split by tool.',
  'Work completed by AI sums manual-minute estimates for completed AI tasks. Parallel tasks all count.',
  'Time saved on each completed AI-assisted task is minutes by hand minus prompting minutes, floored at zero. The day and week totals add those same per-task figures.',
  'Leisure & curiosity saves nothing. Tasks with no by-hand estimate and no matching task-type default also save nothing. Automated background work is shown separately and is not Mike\'s time.',
  'Claude, ChatGPT, and extra AI tool submissions count in totals even before the nightly review.',
];
