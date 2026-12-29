import {
  CATEGORY_LABELS,
  INSIGHTS_CATEGORIES,
  type InsightsCategory,
} from './constants.ts';

const ALIASES: Record<string, InsightsCategory> = {
  management: 'management_people',
  people: 'management_people',
  management_and_people: 'management_people',
  operations: 'business_operations',
  business: 'business_operations',
  business_ops: 'business_operations',
  customers: 'customers_sales_marketing',
  sales: 'customers_sales_marketing',
  marketing: 'customers_sales_marketing',
  customers_sales_and_marketing: 'customers_sales_marketing',
  building: 'building_ai_software',
  software: 'building_ai_software',
  ai: 'building_ai_software',
  building_ai: 'building_ai_software',
  building_ai_and_software: 'building_ai_software',
  money: 'money_legal',
  legal: 'money_legal',
  money_and_legal: 'money_legal',
  finance: 'money_legal',
  home: 'home_family_errands',
  family: 'home_family_errands',
  errands: 'home_family_errands',
  home_family: 'home_family_errands',
  home_family_and_errands: 'home_family_errands',
  health: 'health_fitness',
  fitness: 'health_fitness',
  health_and_fitness: 'health_fitness',
  leisure: 'leisure_curiosity',
  curiosity: 'leisure_curiosity',
  leisure_and_curiosity: 'leisure_curiosity',
};

export function normalizeCategory(raw: unknown): InsightsCategory {
  if (typeof raw !== 'string' || raw.trim() === '') return 'uncategorized';
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if ((INSIGHTS_CATEGORIES as readonly string[]).includes(slug)) {
    return slug as InsightsCategory;
  }
  return ALIASES[slug] ?? 'uncategorized';
}

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[normalizeCategory(category)] ?? CATEGORY_LABELS.uncategorized;
}

export function effectiveCategory(activity: {
  category?: string | null;
  suggested_category?: string | null;
}): InsightsCategory {
  if (activity.category && activity.category !== 'uncategorized') {
    return normalizeCategory(activity.category);
  }
  if (activity.suggested_category) return normalizeCategory(activity.suggested_category);
  return normalizeCategory(activity.category);
}
