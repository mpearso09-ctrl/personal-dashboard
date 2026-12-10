import type { SupabaseClient } from '@supabase/supabase-js';
import { activeNutritionItemsQuery, softRemovePatch, syncFitnessNutritionFromFood } from '@/lib/nutrition';
import { getToday, toNumber } from '@/lib/utils';

/**
 * Same Authorization header as POST {"message":"..."}.
 * date is YYYY-MM-DD in Halifax; omit it on list to use today.
 *
 * List:  {"action":"list","date":"2026-12-10"}
 *        -> {"date":"2026-12-10","items":[{"id","name","quantity","calories","protein_g","fat_g","carbs_g","fiber_g","sugar_g","sodium_mg","created_at"}]}
 *        Removed rows are left out.
 * Edit:  {"action":"edit","id":"<uuid>","name":"Morning protein shake","quantity":"1","calories":165,"protein_g":36,"fat_g":2,"carbs_g":4,"fiber_g":0,"sugar_g":null,"sodium_mg":null}
 *        Send only the fields to change. id is required.
 *        -> {"ok":true,"item":{...same fields as list...}}
 * Remove: {"action":"remove","id":"<uuid>","reason":"duplicate"}
 *        Sets removed_at and removed_reason. The row is not deleted.
 *        -> {"ok":true,"id","removed_at","removed_reason"}
 */
export const COACH_FOOD_USAGE = `Food actions use this same Authorization header.
{"action":"list","date":"YYYY-MM-DD"} lists that day's items. Omit date for today in Halifax. Each item has id, name, quantity, calories, protein_g, fat_g, carbs_g, fiber_g, sugar_g, sodium_mg, created_at. Removed rows are left out.
{"action":"edit","id":"<uuid>","name":"Morning protein shake","quantity":"1","calories":165,"protein_g":36,"fat_g":2,"carbs_g":4,"fiber_g":0} changes one entry. Send only the fields to change.
{"action":"remove","id":"<uuid>","reason":"duplicate"} sets removed_at and removed_reason. The row stays in the database.`;

const MACRO_LIMITS = {
  calories: { max: 8000, digits: 0 },
  protein_g: { max: 500, digits: 1 },
  fat_g: { max: 500, digits: 1 },
  carbs_g: { max: 800, digits: 1 },
  fiber_g: { max: 150, digits: 1 },
  sugar_g: { max: 500, digits: 1 },
  sodium_mg: { max: 20000, digits: 0 },
} as const;

type MacroField = keyof typeof MACRO_LIMITS;

const MACRO_FIELDS = Object.keys(MACRO_LIMITS) as MacroField[];

export type CoachFoodEntry = {
  id: string;
  name: string;
  quantity: string | null;
  calories: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carbs_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  created_at: string | null;
};

export type CoachFoodResponse =
  | { status: 200; body: Record<string, unknown> }
  | { status: 400 | 404; body: { error: string } };

export function coachFoodDate(value: unknown): { date: string } | { error: string } {
  if (value == null || value === '') return { date: getToday() };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: 'date must be YYYY-MM-DD.' };
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return { error: 'date must be YYYY-MM-DD.' };
  }
  return { date: value };
}

function entryId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

function toEntry(row: Record<string, unknown>): CoachFoodEntry {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    quantity: row.quantity == null ? null : String(row.quantity),
    calories: toNumber(row.calories),
    protein_g: toNumber(row.protein_g),
    fat_g: toNumber(row.fat_g),
    carbs_g: toNumber(row.carbs_g),
    fiber_g: toNumber(row.fiber_g),
    sugar_g: toNumber(row.sugar_g),
    sodium_mg: toNumber(row.sodium_mg),
    created_at: typeof row.created_at === 'string' ? row.created_at : null,
  };
}

function readMacro(value: unknown, field: MacroField): { ok: true; value: number | null } | { ok: false } {
  if (value == null || value === '') return { ok: true, value: null };
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) return { ok: false };
  const limit = MACRO_LIMITS[field];
  const factor = 10 ** limit.digits;
  return { ok: true, value: Math.round(Math.min(parsed, limit.max) * factor) / factor };
}

export async function listCoachFood(
  supabase: SupabaseClient,
  userId: string,
  date: string,
): Promise<CoachFoodResponse> {
  const { data, error } = await activeNutritionItemsQuery(supabase, userId, date);
  if (error) throw new Error(error.message);
  const items = ((data ?? []) as Record<string, unknown>[])
    .filter((row) => row.removed_at == null)
    .map(toEntry);
  return { status: 200, body: { date, items } };
}

export async function editCoachFood(
  supabase: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<CoachFoodResponse> {
  const id = entryId(body.id);
  if (!id) return { status: 400, body: { error: 'Send {"action":"edit","id":"<uuid>"} plus the fields to change.' } };
  const patch: Record<string, unknown> = {};
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim()) return { status: 400, body: { error: 'name must be the food, not an empty string.' } };
    patch.name = body.name.trim().slice(0, 120);
  }
  if ('quantity' in body) {
    if (body.quantity == null || body.quantity === '') patch.quantity = null;
    else if (typeof body.quantity !== 'string') return { status: 400, body: { error: 'quantity must be a short portion phrase.' } };
    else patch.quantity = body.quantity.trim().slice(0, 80) || null;
  }
  for (const field of MACRO_FIELDS) {
    if (!(field in body)) continue;
    const parsed = readMacro(body[field], field);
    if (!parsed.ok) return { status: 400, body: { error: `${field} must be a number that is zero or more.` } };
    patch[field] = parsed.value;
  }
  if (!Object.keys(patch).length) return { status: 400, body: { error: 'Send a name, quantity, or macro to change.' } };

  const { data: existing, error: readError } = await supabase
    .from('nutrition_items')
    .select('id, date, removed_at')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!existing || existing.removed_at != null) return { status: 404, body: { error: 'No food entry with that id.' } };

  const { data: updated, error } = await supabase
    .from('nutrition_items')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('removed_at', null)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) return { status: 404, body: { error: 'No food entry with that id.' } };
  await syncFitnessNutritionFromFood(supabase, userId, String(existing.date));
  return { status: 200, body: { ok: true, item: toEntry(updated as Record<string, unknown>) } };
}

export async function removeCoachFood(
  supabase: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<CoachFoodResponse> {
  const id = entryId(body.id);
  if (!id) return { status: 400, body: { error: 'Send {"action":"remove","id":"<uuid>"}.' } };
  const reason = typeof body.reason === 'string' && body.reason.trim()
    ? body.reason
    : 'Removed from the coach.';
  const { data: existing, error: readError } = await supabase
    .from('nutrition_items')
    .select('id, date, removed_at, removed_reason')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!existing) return { status: 404, body: { error: 'No food entry with that id.' } };
  if (existing.removed_at != null) {
    return {
      status: 200,
      body: {
        ok: true,
        id,
        already_removed: true,
        removed_at: existing.removed_at,
        removed_reason: existing.removed_reason,
      },
    };
  }
  const removed = softRemovePatch(reason);
  const { data: updated, error } = await supabase
    .from('nutrition_items')
    .update(removed)
    .eq('id', id)
    .eq('user_id', userId)
    .is('removed_at', null)
    .select('id, removed_at, removed_reason')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) return { status: 404, body: { error: 'No food entry with that id.' } };
  await syncFitnessNutritionFromFood(supabase, userId, String(existing.date));
  return {
    status: 200,
    body: {
      ok: true,
      id,
      removed_at: updated.removed_at,
      removed_reason: updated.removed_reason,
    },
  };
}
