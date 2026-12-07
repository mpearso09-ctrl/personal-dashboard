import { generateText, stepCountIs, tool, type ModelMessage } from 'ai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getToday, shiftDate } from '@/lib/utils';
import { logFoodTurn } from '@/lib/nutrition-ai';
import { syncFitnessNutritionFromFood } from '@/lib/nutrition';
import { forPortion, portionLabel, normalizeIngredient, type SavedMeal } from '@/lib/saved-meals';
import { isKept, type PlanType } from '@/lib/challenge-plan';
import {
  CHECK_IN_DESCRIPTION,
  COACH_DAILY_COLUMNS,
  COACH_WEIGH_IN_COLUMNS,
  COACH_WEIGH_IN_FILTER,
  GET_STATUS_DESCRIPTION,
  WEIGH_IN_COACH_RULES,
  buildWeighInPatch,
  checkInRow,
  checkInSchema,
  finishWeighInReply,
  hasCheckInFields,
  isWeighInQuestion,
  lastCheckIn,
  missingWeighInFields,
  hasUnparsedWeighInDate,
  normalizeWeighInReading,
  planWeighIn,
  weighInConfirmation,
  weighInSystemHint,
  type WeighInPatch,
} from '@/lib/weigh-in';
import {
  LOG_SLEEP_DESCRIPTION,
  SLEEP_COACH_RULES,
  lastSleepLog,
  logSleepSchema,
  planSleep,
  sleepConfirmation,
  sleepRow,
  sleepSystemHint,
  withSleepConfirmation,
  isSleepQuestion,
  roundSleepHours,
  type SleepSave,
} from '@/lib/sleep-log';

/** Grok through the Vercel AI Gateway. Override with COACH_MODEL. */
export const DEFAULT_COACH_MODEL = 'spacexai/grok-4.3';
export function coachModel(): string {
  const configured = process.env.COACH_MODEL?.trim();
  return configured && configured.includes('/') ? configured : DEFAULT_COACH_MODEL;
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
export function newBotKey(): string {
  return `pdk_${randomBytes(24).toString('base64url')}`;
}

const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().describe('YYYY-MM-DD in Halifax time; null for today');
const day = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= getToday() ? d : getToday());
const dayAny = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : getToday());

/**
 * The coach acts only on the given user's rows. With the session client, row-level security
 * enforces that; with the service client (bot key), every query below filters by userId.
 */
function coachTools(
  supabase: SupabaseClient,
  userId: string,
  message: string,
  alreadySaved: { date: string; patch: WeighInPatch } | null,
  alreadySleep: SleepSave | null,
) {
  const activeChallenge = async () => {
    const { data } = await supabase.from('challenges').select('id, title, start_date, end_date, units').eq('user_id', userId).eq('status', 'active').maybeSingle();
    return data as { id: string; title: string; start_date: string; end_date: string; units: { weight: 'lb' | 'kg' } } | null;
  };

  // Saved meals this person may use: their own, plus shared ones in their household.
  // (Explicit filter so the bot path, which bypasses row-level security, stays scoped.)
  const visibleMeals = async () => {
    const { data: hh } = await supabase.from('household_members').select('household_id').eq('user_id', userId);
    const ids = ((hh ?? []) as { household_id: string }[]).map((h) => h.household_id);
    const { data } = await supabase.from('saved_meals').select('*')
      .or(`created_by.eq.${userId}${ids.length ? `,and(shared.eq.true,household_id.in.(${ids.join(',')}))` : ''}`)
      .order('use_count', { ascending: false });
    return (data ?? []) as SavedMeal[];
  };

  return {
    get_status: tool({
      description: GET_STATUS_DESCRIPTION,
      inputSchema: z.object({ date: dateArg }),
      execute: async ({ date }) => {
        const d = dayAny(date);
        const c = await activeChallenge();
        const [{ data: daily }, { data: planned }, { data: sessions }, { data: plan }, meals, { data: weights }] = await Promise.all([
          supabase.from('fitness_daily').select(COACH_DAILY_COLUMNS).eq('user_id', userId).eq('date', d).maybeSingle(),
          c ? supabase.from('planned_sessions').select('id, date, type, title, duration_min, status').eq('user_id', userId).gte('date', shiftDate(d, -1)).lte('date', shiftDate(d, 6)).order('date') : Promise.resolve({ data: [] }),
          supabase.from('training_sessions').select('date, type, duration_min, distance_km').eq('user_id', userId).gte('date', shiftDate(d, -6)).lte('date', d).order('date'),
          c ? supabase.from('plan_versions').select('targets, effective_date').eq('challenge_id', c.id).lte('effective_date', d).order('effective_date', { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
          visibleMeals(),
          supabase.from('fitness_daily').select(COACH_WEIGH_IN_COLUMNS).eq('user_id', userId).or(COACH_WEIGH_IN_FILTER).order('date', { ascending: false }).limit(7),
        ]);
        const logged = (sessions ?? []) as { date: string; type: string }[];
        return {
          date: d,
          challenge: c ? { title: c.title, ends: c.end_date } : null,
          targets: (plan as { targets: unknown }[] | null)?.[0]?.targets ?? null,
          today: daily ?? null,
          planned: ((planned ?? []) as { id: string; date: string; type: string; title: string; duration_min: number | null; status: string }[])
            .map((p) => ({ ...p, kept: isKept(p, logged) })),
          sessions_last_7_days: sessions ?? [],
          recent_weigh_ins: weights ?? [],
          saved_meals: (meals as SavedMeal[]).slice(0, 30).map((m) => m.name),
        };
      },
    }),

    log_food: tool({
      description: 'Log food the person ate from a plain description (estimates nutrition). Use for anything that is not a saved meal.',
      inputSchema: z.object({ description: z.string().min(2), date: dateArg }),
      execute: async ({ description, date }) => {
        const r = await logFoodTurn(supabase, userId, day(date), description);
        return r.pending ? { ok: false, note: 'Food model unavailable; the words were saved for a retry on the Food tab.' } : { ok: true, reply: r.reply };
      },
    }),

    log_saved_meal: tool({
      description: 'Log one of the saved meals at a portion (1 = one serving, 1.5 = one and a half).',
      inputSchema: z.object({ meal_name: z.string(), portion: z.number().positive().max(10), date: dateArg }),
      execute: async ({ meal_name, portion, date }) => {
        const visible = await visibleMeals();
        const q = meal_name.toLowerCase();
        const meal = visible.find((m) => m.name.toLowerCase() === q) ?? visible.find((m) => m.name.toLowerCase().includes(q) || q.includes(m.name.toLowerCase()));
        if (!meal) return { ok: false, note: `No saved meal matches "${meal_name}". Saved meals: ${visible.map((m) => m.name).join(', ') || 'none'}.` };
        const m = { ...meal, recipe_servings: Number(meal.recipe_servings), ingredients: (meal.ingredients ?? []).map((i) => normalizeIngredient(i as unknown as Record<string, unknown>)) };
        const t = forPortion(m, portion);
        const d = day(date);
        const { error } = await supabase.from('nutrition_items').insert({ user_id: userId, date: d, name: meal.name, quantity: portionLabel(portion), ...t, saved_meal_id: meal.id, portion });
        if (error) return { ok: false, note: error.message };
        await supabase.from('saved_meals').update({ use_count: (meal.use_count ?? 0) + 1, last_used_at: new Date().toISOString() }).eq('id', meal.id);
        await syncFitnessNutritionFromFood(supabase, userId, d).catch(() => undefined);
        return { ok: true, logged: meal.name, portion, ...t };
      },
    }),

    log_workout: tool({
      description: 'Record a workout that was done. Marks the matching planned session done (a CrossFit class counts as a planned gym session).',
      inputSchema: z.object({
        type: z.enum(['run', 'gym', 'crossfit', 'walk']),
        duration_min: z.number().positive().nullable(),
        distance_km: z.number().positive().nullable(),
        notes: z.string().nullable(),
        date: dateArg,
      }),
      execute: async ({ type, duration_min, distance_km, notes, date }) => {
        const d = day(date);
        const { data: s, error } = await supabase.from('training_sessions').insert({ user_id: userId, date: d, type, duration_min, distance_km, notes, source: 'coach' }).select('id').single();
        if (error) return { ok: false, note: error.message };
        await supabase.from('fitness_daily').upsert({ user_id: userId, date: d, workout: true, ...(type === 'walk' ? { evening_walk: true } : {}) }, { onConflict: 'user_id,date' });
        const { data: plan } = await supabase.from('planned_sessions').select('id, type').eq('user_id', userId).eq('date', d).eq('status', 'planned');
        const match = ((plan ?? []) as { id: string; type: string }[]).find((p) => p.type === type || (p.type === 'gym' && type === 'crossfit'));
        if (match) await supabase.from('planned_sessions').update({ status: 'done', session_id: s.id, updated_at: new Date().toISOString() }).eq('id', match.id).eq('user_id', userId);
        return { ok: true, logged: type, date: d, matched_plan: !!match };
      },
    }),

    update_plan: tool({
      description: "Change a planned session: 'done', 'swap' (did something else instead), 'move' to another date, or 'rest' (make it a rest day).",
      inputSchema: z.object({
        action: z.enum(['done', 'swap', 'move', 'rest']),
        date: dateArg,
        session_type: z.enum(['run', 'gym', 'crossfit', 'walk', 'other']).nullable().describe('which planned session, if more than one that day'),
        new_date: dateArg.describe('for move'),
        swap_type: z.enum(['run', 'gym', 'crossfit', 'walk', 'other']).nullable().describe('for swap: what was done instead'),
        minutes: z.number().positive().nullable(),
      }),
      execute: async ({ action, date, session_type, new_date, swap_type, minutes }) => {
        const d = dayAny(date);
        const { data } = await supabase.from('planned_sessions').select('*').eq('user_id', userId).eq('date', d).eq('status', 'planned');
        const rows = (data ?? []) as { id: string; type: string; title: string; duration_min: number | null; original_date: string | null }[];
        const p = rows.find((r) => !session_type || r.type === session_type) ?? null;
        if (!p) return { ok: false, note: `Nothing still planned on ${d}${session_type ? ` of type ${session_type}` : ''}.` };
        const now = new Date().toISOString();
        if (action === 'move') {
          if (!new_date) return { ok: false, note: 'Which date should it move to?' };
          await supabase.from('planned_sessions').update({ date: new_date, original_date: p.original_date ?? d, updated_at: now }).eq('id', p.id).eq('user_id', userId);
          return { ok: true, moved: p.title, to: new_date };
        }
        if (action === 'rest') {
          await supabase.from('planned_sessions').update({ status: 'rest', updated_at: now }).eq('id', p.id).eq('user_id', userId);
          return { ok: true, rest: p.title };
        }
        const t = (action === 'swap' ? swap_type ?? 'walk' : p.type) as PlanType;
        let sessionId: string | null = null;
        if (t !== 'other') {
          const { data: s } = await supabase.from('training_sessions').insert({ user_id: userId, date: d, type: t, duration_min: minutes ?? p.duration_min, notes: action === 'swap' ? `Instead of ${p.title}` : p.title, source: 'coach' }).select('id').single();
          sessionId = s?.id ?? null;
          await supabase.from('fitness_daily').upsert({ user_id: userId, date: d, workout: true, ...(t === 'walk' ? { evening_walk: true } : {}) }, { onConflict: 'user_id,date' });
        }
        await supabase.from('planned_sessions').update({ status: action === 'swap' ? 'swapped' : 'done', session_id: sessionId, done_note: action === 'swap' ? `${t}${minutes ? ` ${minutes} min` : ''}` : null, updated_at: now }).eq('id', p.id).eq('user_id', userId);
        return { ok: true, [action]: p.title, logged_as: t };
      },
    }),

    check_in: tool({
      description: CHECK_IN_DESCRIPTION,
      inputSchema: checkInSchema,
      execute: async ({ weight, unit, body_fat_pct, visceral_fat_pct, scale, energy, date }) => {
        if (isWeighInQuestion(message)) {
          return { ok: false, note: 'This message is a question. Use get_status and do not record a weigh-in.' };
        }
        const d = day(date);
        let patch = buildWeighInPatch({ weight, unit, body_fat_pct, visceral_fat_pct, scale, energy });
        // A regex save already wrote the stated numbers. Only fill gaps (energy, a
        // field the regex missed) and never null out weight or body fat.
        if (alreadySaved) {
          if (d !== alreadySaved.date) {
            return { ok: true, saved: checkInRow(userId, alreadySaved.date, alreadySaved.patch), note: 'Weigh-in already saved.' };
          }
          patch = missingWeighInFields(patch, alreadySaved.patch);
          if (!hasCheckInFields(patch)) {
            return { ok: true, saved: checkInRow(userId, alreadySaved.date, alreadySaved.patch) };
          }
        }
        return writeCheckIn(supabase, userId, d, patch);
      },
    }),

    log_sleep: tool({
      description: LOG_SLEEP_DESCRIPTION,
      inputSchema: logSleepSchema,
      execute: async ({ hours, date }) => {
        if (isSleepQuestion(message)) {
          return { ok: false, note: 'This message is a question. Use get_status and do not record sleep.' };
        }
        if (alreadySleep) {
          return { ok: true, saved: sleepRow(userId, alreadySleep.date, alreadySleep.hours), note: 'Sleep already saved.' };
        }
        const rounded = hours == null ? null : roundSleepHours(hours);
        if (rounded == null) return { ok: false, note: 'No sleep duration to record.' };
        return writeSleep(supabase, userId, day(date), rounded);
      },
    }),
  };
}

async function writeCheckIn(supabase: SupabaseClient, userId: string, date: string, patch: WeighInPatch) {
  if (!hasCheckInFields(patch)) return { ok: false as const, note: 'Nothing to record.' };
  const saved = checkInRow(userId, date, patch);
  const { error } = await supabase.from('fitness_daily').upsert(saved, { onConflict: 'user_id,date' });
  return error ? { ok: false as const, note: error.message } : { ok: true as const, saved };
}

async function writeSleep(supabase: SupabaseClient, userId: string, date: string, hours: number) {
  const saved = sleepRow(userId, date, hours);
  const { error } = await supabase.from('fitness_daily').upsert(saved, { onConflict: 'user_id,date' });
  return error ? { ok: false as const, note: error.message } : { ok: true as const, saved };
}

async function readWeighIn(supabase: SupabaseClient, userId: string, date: string) {
  const { data, error } = await supabase.from('fitness_daily').select(COACH_WEIGH_IN_COLUMNS).eq('user_id', userId).eq('date', date).maybeSingle();
  if (error) throw new Error(error.message);
  return normalizeWeighInReading(data, date);
}

const SYSTEM = `You are the person's fitness and nutrition coach inside their personal dashboard.
Today is {TODAY} (Halifax time).
- Use tools to read and record. Never invent numbers; call get_status first when asked about progress, food left, or the plan.
- When they say they ate something, log it: use log_saved_meal if it matches a saved meal (ask the portion only if unclear; default 1), otherwise log_food with their words.
- When they say they worked out, use log_workout (or update_plan with 'swap' if they did something other than what was planned).
- Rest days are good. Never shame, never suggest skipping meals, never recommend cutting below the plan's calories.
- Do not give medical advice or infer hormone levels; suggest a doctor for pain, injury or anything medical.
- Be brief and direct: one or two sentences, then the key numbers. Confirm exactly what you recorded.
- ${WEIGH_IN_COACH_RULES}
- ${SLEEP_COACH_RULES}`;

async function rememberReply(supabase: SupabaseClient, userId: string, reply: string, source: 'app' | 'bot') {
  await supabase.from('coach_messages').insert({ user_id: userId, role: 'assistant', content: reply, source });
}

export async function runCoach(
  supabase: SupabaseClient,
  userId: string,
  message: string,
  source: 'app' | 'bot'
): Promise<string> {
  const text = message.trim().slice(0, 4000);
  const today = getToday();
  const plan = planWeighIn(text, today);
  const { data: hist } = await supabase.from('coach_messages').select('role, content').eq('user_id', userId).order('created_at', { ascending: false }).limit(12);
  const messages: ModelMessage[] = [
    ...((hist ?? []) as { role: 'user' | 'assistant'; content: string }[]).reverse().map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: text },
  ];
  await supabase.from('coach_messages').insert({ user_id: userId, role: 'user', content: text, source });

  let recorded: WeighInPatch | null = null;
  if (plan.saveNow) {
    const wrote = await writeCheckIn(supabase, userId, plan.date, plan.patch);
    if (!wrote.ok) throw new Error(wrote.note);
    recorded = plan.patch;
  }

  const sleepPlan = planSleep(text, today);
  let recordedSleep: SleepSave | null = null;
  if (sleepPlan.saveNow && sleepPlan.hours != null) {
    const wrote = await writeSleep(supabase, userId, sleepPlan.date, sleepPlan.hours);
    if (!wrote.ok) throw new Error(wrote.note);
    recordedSleep = { date: sleepPlan.date, hours: sleepPlan.hours };
  }

  const directSaveReply = () => {
    const parts: string[] = [];
    if (recorded && hasCheckInFields(recorded)) parts.push(weighInConfirmation(recorded));
    if (recordedSleep) parts.push(sleepConfirmation(recordedSleep.hours, recordedSleep.date));
    return parts.length ? parts.join(' ') : null;
  };

  const answerFromReading = async (modelReply: string) => {
    const direct = (plan.askedBodyFat || plan.askedVisceralFat) && !hasUnparsedWeighInDate(text);
    const reading = direct ? await readWeighIn(supabase, userId, plan.date) : null;
    return finishWeighInReply({
      modelReply,
      recorded,
      reading,
      askedBodyFat: direct && plan.askedBodyFat,
      askedVisceralFat: direct && plan.askedVisceralFat,
    });
  };

  try {
    const result = await generateText({
      model: coachModel(),
      system: SYSTEM.replace('{TODAY}', today) + weighInSystemHint(text, plan) + sleepSystemHint(text, sleepPlan),
      messages,
      tools: coachTools(supabase, userId, text, recorded ? { date: plan.date, patch: recorded } : null, recordedSleep),
      stopWhen: stepCountIs(6),
    });
    const toolSave = lastCheckIn(result.toolResults.map((item) => ({ toolName: item.toolName, output: item.output })));
    if (!plan.saveNow && toolSave) {
      const missing = missingWeighInFields(plan.patch, toolSave.patch);
      if (hasCheckInFields(missing)) {
        const wrote = await writeCheckIn(supabase, userId, toolSave.date, missing);
        recorded = wrote.ok ? { ...toolSave.patch, ...missing } : toolSave.patch;
      } else {
        recorded = toolSave.patch;
      }
    } else if (toolSave && toolSave.date === plan.date) {
      recorded = { ...recorded, ...missingWeighInFields(toolSave.patch, recorded ?? {}) };
    }
    const toolResults = result.toolResults.map((item) => ({ toolName: item.toolName, output: item.output }));
    if (!recordedSleep) recordedSleep = lastSleepLog(toolResults);
    const reply = withSleepConfirmation(await answerFromReading(result.text?.trim() || ''), recordedSleep);
    await rememberReply(supabase, userId, reply, source);
    return reply;
  } catch (err) {
    console.error('coach reply failed', err instanceof Error ? err.message : err);
    const direct = directSaveReply();
    if (direct) {
      await rememberReply(supabase, userId, direct, source);
      return direct;
    }
    if ((plan.askedBodyFat || plan.askedVisceralFat) && !hasUnparsedWeighInDate(text)) {
      const reading = await readWeighIn(supabase, userId, plan.date);
      const reply = finishWeighInReply({
        modelReply: '',
        recorded: null,
        reading,
        askedBodyFat: plan.askedBodyFat,
        askedVisceralFat: plan.askedVisceralFat,
      });
      await rememberReply(supabase, userId, reply, source);
      return reply;
    }
    throw err;
  }
}

export function coachError(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  if (/AI_GATEWAY_API_KEY|OIDC|authentication|unauthorized|api key/i.test(message)) return 'The coach needs the Vercel AI Gateway, which is automatic on Vercel.';
  if (/credit|billing|quota|insufficient/i.test(message)) return 'The coach model is unavailable right now (AI Gateway credits). Try again later.';
  return 'The coach could not answer just now. Try again.';
}
