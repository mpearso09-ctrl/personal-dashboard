import { CATEGORY_LABELS, sourceLabel, type InsightsCategory } from './constants.ts';
import { formatMinutes, formatShare } from './aggregate.ts';
import type { PeriodMetrics } from './types.ts';

const PRIVATE_PATTERNS = [
  /\brussell\b/i,
  /special moment/i,
];

export function sanitizeShareText(text: string): string {
  return text
    .split('\n')
    .filter((line) => !PRIVATE_PATTERNS.some((pattern) => pattern.test(line)))
    .join('\n')
    .trim();
}

function topCategories(metrics: PeriodMetrics, limit = 3): string[] {
  return (Object.entries(metrics.byCategory) as [InsightsCategory, number][])
    .filter(([, minutes]) => minutes > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([category]) => CATEGORY_LABELS[category]);
}

export function narrativeFromAggregates(
  metrics: PeriodMetrics,
  periodLabel: string,
): string {
  const tops = topCategories(metrics);
  const where = tops.length
    ? `Most recorded time went to ${tops.join(', ')}.`
    : 'Little recorded time was captured for this period.';
  const domain = metrics.byDomain.work >= metrics.byDomain.personal
    ? 'Work took more of the recorded time than personal time.'
    : 'Personal time took more of the recorded time than work.';

  const p1 = `${periodLabel}, ${where} ${domain} About ${formatMinutes(metrics.recordedMinutes)} of waking time was recorded, and about ${formatMinutes(metrics.unrecordedMinutes)} of waking time was unrecorded.`;

  const tools = Object.entries(metrics.aiByTool)
    .filter(([, minutes]) => minutes > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([tool]) => sourceLabel(tool));
  const toolText = tools.length ? ` Tools involved included ${tools.join(', ')}.` : '';
  const p2 = `AI was involved in about ${formatShare(metrics.aiShare)} of recorded time.${toolText} Automated background work is counted separately and is not part of Mike's own hours.`;

  const p3 = `Completed AI tasks represent about ${formatMinutes(metrics.aiWorkMinutes)} of estimated manual work. Mike spent about ${formatMinutes(metrics.mikeMinutesOnAi)} of his own time on those tasks. Estimated time saved is about ${formatMinutes(metrics.timeSavedMinutes)}.`;

  const p4 = 'These figures are estimates based on categorized activity and typical manual times. They leave out individual activities, names, and private details.';

  return [p1, p2, p3, p4].join('\n\n');
}

export function shareNarrative(
  stored: string | null | undefined,
  metrics: PeriodMetrics,
  periodLabel: string,
): string {
  if (stored && stored.trim()) return sanitizeShareText(stored);
  return narrativeFromAggregates(metrics, periodLabel);
}
