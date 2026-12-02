'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { useHousehold } from '@/components/household-provider';
import { syncFitnessNutritionFromFood, type NutritionItem } from '@/lib/nutrition';
import { forPortion, perServing, portionLabel, normalizeIngredient, type SavedMeal, type MealIngredient } from '@/lib/saved-meals';
import { cn } from '@/lib/utils';
import { HelpButton } from './help-button';

const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const blank = (): MealIngredient => ({ name: '', quantity: null, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
const cell = 'h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-sm text-white outline-none focus:border-blue-500 min-w-0';

interface Draft { id: string | null; name: string; recipe_servings: string; ingredients: MealIngredient[]; shared: boolean }

export function SavedMeals({ userId, date, dayItems, onLogged }: { userId: string; date: string; dayItems: NutritionItem[]; onLogged: () => void }) {
  const supabase = createClient();
  const { householdId } = useHousehold();
  const [meals, setMeals] = useState<SavedMeal[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [portion, setPortion] = useState(1);
  const [custom, setCustom] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('saved_meals').select('*').order('use_count', { ascending: false }).order('name');
    setMeals(((data ?? []) as SavedMeal[]).map((m) => ({ ...m, recipe_servings: Number(m.recipe_servings), ingredients: (m.ingredients ?? []).map((i) => normalizeIngredient(i as unknown as Record<string, unknown>)) })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const meal = meals.find((m) => m.id === picked) ?? null;
  const p = custom.trim() && !isNaN(Number(custom)) && Number(custom) > 0 ? Number(custom) : portion;
  const preview = meal ? forPortion(meal, p) : null;

  const logMeal = async () => {
    if (!meal || !preview) return;
    setBusy(true); setMsg('');
    const { error } = await supabase.from('nutrition_items').insert({
      user_id: userId, date, name: meal.name, quantity: portionLabel(p),
      calories: preview.calories, protein_g: preview.protein_g, carbs_g: preview.carbs_g, fat_g: preview.fat_g, fiber_g: preview.fiber_g,
      saved_meal_id: meal.id, portion: p,
    });
    if (error) { setMsg('Could not log that meal.'); setBusy(false); return; }
    await supabase.from('saved_meals').update({ use_count: meal.use_count + 1, last_used_at: new Date().toISOString() }).eq('id', meal.id);
    try { await syncFitnessNutritionFromFood(supabase, userId, date); } catch { /* totals catch up on next load */ }
    setBusy(false); setPicked(null); setCustom(''); setPortion(1);
    setMsg(`Logged ${meal.name} (${portionLabel(p)}).`);
    onLogged(); load();
  };

  const startNew = () => setDraft({ id: null, name: '', recipe_servings: '1', ingredients: [blank()], shared: true });
  const startFromDay = () => setDraft({
    id: null, name: '', recipe_servings: '1', shared: true,
    ingredients: dayItems.map((i) => normalizeIngredient({ name: i.name, quantity: i.quantity, calories: i.calories, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g, fiber_g: i.fiber_g })),
  });
  const startEdit = (m: SavedMeal) => setDraft({ id: m.id, name: m.name, recipe_servings: String(m.recipe_servings), ingredients: m.ingredients.map((i) => ({ ...i })), shared: m.shared });

  const draftTotals = useMemo(() => draft ? perServing({ ingredients: draft.ingredients, recipe_servings: Number(draft.recipe_servings) || 1 }) : null, [draft]);

  const saveDraft = async () => {
    if (!draft) return;
    const ingredients = draft.ingredients.map((i) => normalizeIngredient(i as unknown as Record<string, unknown>)).filter((i) => i.name);
    if (!draft.name.trim() || !ingredients.length) { setMsg('Give the meal a name and at least one ingredient.'); return; }
    setBusy(true); setMsg('');
    const row = { name: draft.name.trim(), recipe_servings: Number(draft.recipe_servings) || 1, ingredients, shared: draft.shared, updated_at: new Date().toISOString() };
    const { error } = draft.id
      ? await supabase.from('saved_meals').update(row).eq('id', draft.id)
      : await supabase.from('saved_meals').insert({ ...row, household_id: householdId, created_by: userId });
    setBusy(false);
    if (error) { setMsg('Could not save the meal.'); return; }
    setDraft(null); setMsg('Meal saved.'); load();
  };

  const deleteMeal = async (id: string) => {
    if (!window.confirm('Delete this saved meal? Days you already logged keep their numbers.')) return;
    await supabase.from('saved_meals').delete().eq('id', id);
    setDraft(null); load();
  };

  const setIng = (idx: number, patch: Partial<MealIngredient>) => setDraft((d) => d && ({ ...d, ingredients: d.ingredients.map((i, j) => (j === idx ? { ...i, ...patch } : i)) }));

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2"><Bookmark className="h-4 w-4 text-amber-400" />Saved meals</h3>
        <div className="flex items-center gap-2">
          {dayItems.length > 0 && !draft && <button onClick={startFromDay} className="text-xs text-blue-400 hover:text-blue-300">Save this day&apos;s foods as a meal</button>}
          <HelpButton title="Saved meals">
            <p><b>Log in one tap:</b> pick a meal, choose your portion, press Log. It adds one line to this day&apos;s food log and updates your totals.</p>
            <p><b>Portions:</b> a meal is stored as its ingredients. One serving is the whole recipe divided by how many servings it makes. Mike can log 1½ and Melissa ¾ of the same chicken-and-rice, and each gets the right numbers.</p>
            <p><b>Build one:</b> log a meal once (voice or typing), then tap <b>Save this day&apos;s foods as a meal</b> and untick anything that isn&apos;t part of it. Or tap <b>+ New</b> and type the label numbers.</p>
            <p><b>Shared:</b> meals are shared with your household by default. Your logs and portions stay yours.</p>
            <p>Editing a meal never changes days you already logged.</p>
          </HelpButton>
        </div>
      </div>

      {!draft && (
        <div className="flex flex-wrap gap-1.5">
          {meals.map((m) => {
            const s = perServing(m);
            return (
              <button key={m.id} onClick={() => { setPicked(picked === m.id ? null : m.id); setPortion(1); setCustom(''); }}
                className={cn('h-10 px-3 rounded-xl border text-sm flex items-center gap-1.5', picked === m.id ? 'bg-amber-500/15 border-amber-500/50 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-200')}>
                {m.name}<span className="text-[11px] text-zinc-500 tabular-nums">{Math.round(s.calories)}</span>
              </button>
            );
          })}
          <button onClick={startNew} className="h-10 px-3 rounded-xl border border-dashed border-zinc-700 text-sm text-zinc-400 hover:text-white flex items-center gap-1"><Plus className="h-4 w-4" />New</button>
        </div>
      )}
      {!draft && meals.length === 0 && <p className="text-xs text-zinc-500">No saved meals yet. Log a meal once, then save it here to reuse.</p>}

      {meal && preview && !draft && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">{meal.name}</span>
            <button onClick={() => startEdit(meal)} className="text-xs text-zinc-400 hover:text-white flex items-center gap-1"><Pencil className="h-3.5 w-3.5" />Edit</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PORTIONS.map((x) => (
              <button key={x} onClick={() => { setPortion(x); setCustom(''); }} className={cn('h-9 px-3 rounded-lg text-xs border tabular-nums', !custom && portion === x ? 'bg-blue-600/25 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-300')}>{portionLabel(x).replace(/ servings?/, '×')}</button>
            ))}
            <input inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="other" className="w-16 h-9 bg-zinc-900 border border-zinc-700 rounded-lg px-2 text-xs text-white" />
          </div>
          <div className="grid grid-cols-5 gap-1.5 text-center">
            {([['kcal', preview.calories], ['P', preview.protein_g], ['C', preview.carbs_g], ['F', preview.fat_g], ['Fib', preview.fiber_g]] as const).map(([l, v]) => (
              <div key={l} className="bg-zinc-800/70 rounded-lg py-1.5"><div className="text-[10px] text-zinc-500">{l}</div><div className="text-sm font-semibold text-white tabular-nums">{v}</div></div>
            ))}
          </div>
          <button disabled={busy} onClick={logMeal} className="w-full h-11 rounded-lg bg-emerald-600 text-white font-semibold text-sm disabled:opacity-50">{busy ? 'Logging…' : `Log ${portionLabel(p)}`}</button>
        </div>
      )}

      {draft && (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Meal name (e.g. Chicken & rice)" className={cn(cell, 'flex-1')} />
            <label className="text-xs text-zinc-400 flex items-center gap-1.5 shrink-0">Makes<input inputMode="decimal" value={draft.recipe_servings} onChange={(e) => setDraft({ ...draft, recipe_servings: e.target.value })} className={cn(cell, 'w-14 text-right')} />servings</label>
          </div>
          <div className="space-y-1.5">
            <div className="hidden sm:grid grid-cols-[1fr_5rem_4rem_3.5rem_3.5rem_3.5rem_3.5rem_2.25rem] gap-1 text-[10px] text-zinc-500 px-0.5"><span>Ingredient</span><span>Amount</span><span>kcal</span><span>Protein</span><span>Carbs</span><span>Fat</span><span>Fiber</span><span /></div>
            {draft.ingredients.map((ing, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_5rem_2.25rem] sm:grid-cols-[1fr_5rem_4rem_3.5rem_3.5rem_3.5rem_3.5rem_2.25rem] gap-1">
                <input value={ing.name} onChange={(e) => setIng(idx, { name: e.target.value })} placeholder="Ingredient" className={cell} />
                <input value={ing.quantity ?? ''} onChange={(e) => setIng(idx, { quantity: e.target.value })} placeholder="200 g" className={cell} />
                <button onClick={() => setDraft({ ...draft, ingredients: draft.ingredients.filter((_, j) => j !== idx) })} aria-label="Remove ingredient" className="sm:order-last h-9 rounded-lg bg-zinc-800 text-zinc-500 hover:text-red-400 flex items-center justify-center"><X className="h-4 w-4" /></button>
                <div className="col-span-3 sm:col-span-1 sm:contents grid grid-cols-5 gap-1">
                  {(['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const).map((k) => (
                    <input key={k} inputMode="decimal" aria-label={k} value={ing[k] || ''} onChange={(e) => setIng(idx, { [k]: Number(e.target.value) || 0 } as Partial<MealIngredient>)} placeholder={k === 'calories' ? 'kcal' : k.replace('_g', '')} className={cn(cell, 'text-right')} />
                  ))}
                </div>
              </div>
            ))}
            <button onClick={() => setDraft({ ...draft, ingredients: [...draft.ingredients, blank()] })} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus className="h-3.5 w-3.5" />Add ingredient</button>
          </div>
          {draftTotals && <p className="text-xs text-zinc-400 tabular-nums">Per serving: {Math.round(draftTotals.calories)} kcal · P {draftTotals.protein_g.toFixed(1)} · C {draftTotals.carbs_g.toFixed(1)} · F {draftTotals.fat_g.toFixed(1)} · Fiber {draftTotals.fiber_g.toFixed(1)}</p>}
          <label className="flex items-center gap-2 text-xs text-zinc-400"><input type="checkbox" checked={draft.shared} onChange={(e) => setDraft({ ...draft, shared: e.target.checked })} />Share with my household</label>
          <div className="flex gap-2">
            <button disabled={busy} onClick={saveDraft} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold flex items-center gap-1"><Check className="h-4 w-4" />Save meal</button>
            <button onClick={() => setDraft(null)} className="h-10 px-4 rounded-lg bg-zinc-800 text-zinc-300 text-sm">Cancel</button>
            {draft.id && <button onClick={() => deleteMeal(draft.id!)} className="ml-auto h-10 px-3 rounded-lg text-zinc-500 hover:text-red-400 text-sm flex items-center gap-1"><Trash2 className="h-4 w-4" />Delete</button>}
          </div>
        </div>
      )}
      {msg && <p className="text-xs text-emerald-300">{msg}</p>}
    </div>
  );
}
