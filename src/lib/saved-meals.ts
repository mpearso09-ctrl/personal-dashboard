// Saved meals: a recipe is a list of ingredients with their nutrition. One serving is
// the recipe total divided by recipe_servings; a person logs any portion of a serving.
// Pure functions (no imports) so they are unit-tested.

export interface MealIngredient {
  name: string;
  quantity: string | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface SavedMeal {
  id: string;
  household_id: string | null;
  created_by: string;
  name: string;
  recipe_servings: number;
  ingredients: MealIngredient[];
  shared: boolean;
  use_count: number;
  last_used_at: string | null;
}

export interface MealTotals { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number }

const r1 = (v: number) => Math.round(v * 10) / 10;

export function perServing(meal: Pick<SavedMeal, 'ingredients' | 'recipe_servings'>): MealTotals {
  const sum = (k: keyof MealTotals) => meal.ingredients.reduce((s, i) => s + (Number(i[k]) || 0), 0);
  const n = meal.recipe_servings > 0 ? meal.recipe_servings : 1;
  return {
    calories: sum('calories') / n,
    protein_g: sum('protein_g') / n,
    carbs_g: sum('carbs_g') / n,
    fat_g: sum('fat_g') / n,
    fiber_g: sum('fiber_g') / n,
  };
}

/** Nutrition for a portion (1 = one serving). Rounded for display and storage. */
export function forPortion(meal: Pick<SavedMeal, 'ingredients' | 'recipe_servings'>, portion: number): MealTotals {
  const s = perServing(meal);
  return {
    calories: Math.round(s.calories * portion),
    protein_g: r1(s.protein_g * portion),
    carbs_g: r1(s.carbs_g * portion),
    fat_g: r1(s.fat_g * portion),
    fiber_g: r1(s.fiber_g * portion),
  };
}

export function portionLabel(portion: number): string {
  const nice: Record<string, string> = { '0.5': '½', '0.25': '¼', '0.75': '¾', '1.5': '1½', '1': '1' };
  const key = String(portion);
  return `${nice[key] ?? key} serving${portion === 1 ? '' : 's'}`;
}

export function normalizeIngredient(row: Record<string, unknown>): MealIngredient {
  const n = (v: unknown) => (v == null || v === '' || isNaN(Number(v)) ? 0 : Number(v));
  return {
    name: String(row.name ?? '').trim(),
    quantity: row.quantity == null || row.quantity === '' ? null : String(row.quantity),
    calories: n(row.calories),
    protein_g: n(row.protein_g),
    carbs_g: n(row.carbs_g),
    fat_g: n(row.fat_g),
    fiber_g: n(row.fiber_g),
  };
}
