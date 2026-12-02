// Fitness Challenge planning logic. Pure functions only (no imports) so the math
// is unit-tested and identical on every screen.
//
// Energy: Mifflin-St Jeor resting energy x an activity factor, OR (preferred when
// the person has it) observed stable intake corrected for their recent weight
// trend. Either way the result is labelled provisional.
// Macros: protein and fat in grams set by the person (or defaults), carbohydrate
// is whatever calories remain at 4/4/9 kcal per gram. Fiber is its own target.

export type Focus = 'fat_loss' | 'strength' | 'running' | 'maintenance';
export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very';
export type PlanType = 'run' | 'gym' | 'crossfit' | 'walk' | 'other';

export const FOCUS_LABELS: Record<Focus, string> = {
  fat_loss: 'Fat loss',
  strength: 'Strength',
  running: 'Running maintenance',
  maintenance: 'Weight maintenance',
};

export const ACTIVITY_FACTORS: Record<ActivityLevel, { factor: number; label: string }> = {
  sedentary: { factor: 1.2, label: 'Mostly sitting, little training' },
  light: { factor: 1.375, label: 'Training 1–3 days a week' },
  moderate: { factor: 1.55, label: 'Training 3–5 days a week' },
  very: { factor: 1.725, label: 'Hard training 6–7 days a week' },
};

export const KCAL_PER_LB = 3500;
const LB_PER_KG = 2.20462;

export function lbsToKg(lbs: number): number { return lbs / LB_PER_KG; }
export function kgToLbs(kg: number): number { return kg * LB_PER_KG; }
export function kmToMi(km: number): number { return km / 1.609344; }

export interface PlanInputs {
  focus: Focus;
  weightLbs: number | null;
  heightCm: number | null;
  age: number | null;
  sex: Sex | null;
  activity: ActivityLevel;
  /** average calories per day over a recent stable stretch, if known */
  observedIntake: number | null;
  /** recent weight change in lbs per week (negative = losing), if known */
  weightTrendLbsPerWeek: number | null;
  targetMinLbs: number | null;
  targetMaxLbs: number | null;
  weeksAvailable: number;
  /** overrides: when set they replace the calculated value */
  caloriesOverride: number | null;
  proteinOverride: number | null;
  fatOverride: number | null;
  fiberOverride: number | null;
}

export interface PlanResult {
  ok: boolean;
  /** what is missing or impossible; empty when ok */
  problems: string[];
  /** warnings that do not block saving */
  flags: string[];
  maintenance: number | null;
  maintenanceSource: 'observed' | 'formula' | 'manual' | null;
  bmr: number | null;
  /** planned change in lbs per week, positive = losing */
  plannedRateLbs: number;
  /** rate needed to hit the middle of the target range by the date */
  neededRateLbs: number | null;
  dailyDeficit: number;
  raw: { calories: number; protein: number; fat: number; carbs: number; fiber: number } | null;
  targets: { calories: number; protein: number; fat: number; carbs: number; fiber: number } | null;
  assumptions: string[];
}

const round = (v: number, step: number) => Math.round(v / step) * step;

export function mifflinStJeor(weightLbs: number, heightCm: number, age: number, sex: Sex): number {
  const kg = lbsToKg(weightLbs);
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function calculatePlan(input: PlanInputs): PlanResult {
  const problems: string[] = [];
  const flags: string[] = [];
  const assumptions: string[] = [];

  // ---- maintenance ---------------------------------------------------------
  let maintenance: number | null = null;
  let maintenanceSource: PlanResult['maintenanceSource'] = null;
  let bmr: number | null = null;

  if (input.weightLbs && input.heightCm && input.age && input.sex) {
    bmr = mifflinStJeor(input.weightLbs, input.heightCm, input.age, input.sex);
  }

  if (input.observedIntake && input.weightTrendLbsPerWeek != null) {
    // Eating X while losing T lb/week means maintenance is X + T*3500/7.
    maintenance = input.observedIntake - (input.weightTrendLbsPerWeek * KCAL_PER_LB) / 7;
    maintenanceSource = 'observed';
    assumptions.push(
      `Maintenance from what you actually eat: ${Math.round(input.observedIntake)} kcal/day with weight ${
        input.weightTrendLbsPerWeek <= 0 ? 'down' : 'up'
      } ${Math.abs(input.weightTrendLbsPerWeek).toFixed(1)} lb/week (1 lb ≈ 3,500 kcal).`
    );
  } else if (bmr != null) {
    const a = ACTIVITY_FACTORS[input.activity];
    maintenance = bmr * a.factor;
    maintenanceSource = 'formula';
    assumptions.push(
      `Maintenance from the Mifflin-St Jeor formula: resting ${Math.round(bmr)} kcal × ${a.factor} (${a.label.toLowerCase()}).`
    );
  } else if (input.caloriesOverride) {
    maintenanceSource = 'manual';
  } else {
    problems.push('Add weight, height, age and the formula sex — or your normal daily calories and weight trend — or type a calorie target yourself.');
  }
  if (maintenanceSource && maintenanceSource !== 'manual') {
    assumptions.push('Provisional: the weekly review corrects this from your real weight trend.');
  }

  // ---- rate of change ------------------------------------------------------
  const w = input.weightLbs;
  const mid = input.targetMinLbs != null && input.targetMaxLbs != null
    ? (input.targetMinLbs + input.targetMaxLbs) / 2
    : input.targetMinLbs ?? input.targetMaxLbs ?? null;
  if (input.targetMinLbs != null && input.targetMaxLbs != null && input.targetMinLbs > input.targetMaxLbs) {
    problems.push('The low end of the target weight range is above the high end.');
  }

  let neededRateLbs: number | null = null;
  let plannedRateLbs = 0;
  if (w && mid != null && input.weeksAvailable > 0) {
    neededRateLbs = (w - mid) / input.weeksAvailable;
  }
  const safeMax = w ? w * 0.01 : 1.5; // about 1% of body weight per week

  if (input.focus === 'fat_loss') {
    if (neededRateLbs == null) {
      plannedRateLbs = w ? round(w * 0.005, 0.1) : 1;
      assumptions.push(`No target weight, so the plan uses a steady ${plannedRateLbs.toFixed(1)} lb/week (about 0.5% of body weight).`);
    } else if (neededRateLbs <= 0) {
      plannedRateLbs = 0;
      flags.push('You are already at or below the target range, so the plan holds weight steady.');
    } else if (neededRateLbs > safeMax) {
      plannedRateLbs = round(safeMax, 0.1);
      flags.push(
        `Reaching the middle of your range by the date needs ${neededRateLbs.toFixed(1)} lb/week. That is aggressive (over 1% of body weight a week), so the plan uses ${plannedRateLbs.toFixed(1)} lb/week. Review the target or the date — the plan will not force the deadline.`
      );
    } else {
      plannedRateLbs = round(neededRateLbs, 0.1);
      assumptions.push(`Planned change: ${plannedRateLbs.toFixed(1)} lb/week to reach ${(mid ?? 0).toFixed(0)} lb in ${input.weeksAvailable} weeks.`);
    }
  } else {
    plannedRateLbs = 0;
    assumptions.push(`${FOCUS_LABELS[input.focus]} focus: calories set at maintenance.`);
  }
  const dailyDeficit = (plannedRateLbs * KCAL_PER_LB) / 7;

  // ---- calories ------------------------------------------------------------
  let calories: number | null = null;
  if (input.caloriesOverride) {
    calories = input.caloriesOverride;
    assumptions.push('Calories: your own number.');
  } else if (maintenance != null) {
    calories = maintenance - dailyDeficit;
  }
  if (calories != null) {
    const floor = input.sex === 'female' ? 1200 : 1500;
    if (calories < floor) flags.push(`${Math.round(calories)} kcal is below ${floor} kcal/day. Consider a slower pace.`);
    if (bmr != null && calories < bmr) flags.push('Calories are below your estimated resting energy. Consider a slower pace.');
  }

  // ---- macros (4/4/9) ------------------------------------------------------
  let raw: PlanResult['raw'] = null;
  let targets: PlanResult['targets'] = null;
  if (calories != null) {
    const refWeight = mid ?? w ?? null;
    const protein = input.proteinOverride ?? (refWeight ? refWeight * (input.focus === 'fat_loss' || input.focus === 'strength' ? 1.0 : 0.8) : null);
    const fat = input.fatOverride ?? (w ? w * 0.3 : null);
    if (protein == null || fat == null) {
      problems.push('Add your weight, or type protein and fat grams yourself.');
    } else {
      if (input.proteinOverride == null) assumptions.push(`Protein: ${input.focus === 'fat_loss' || input.focus === 'strength' ? '1.0' : '0.8'} g per lb of ${mid ? 'target' : 'current'} weight.`);
      if (input.fatOverride == null) assumptions.push('Fat: 0.3 g per lb of current weight.');
      const carbs = (calories - protein * 4 - fat * 9) / 4;
      const fiber = input.fiberOverride ?? (calories / 1000) * 14;
      if (input.fiberOverride == null) assumptions.push('Fiber: 14 g per 1,000 kcal. Fiber is counted inside total carbohydrate.');
      assumptions.push('Carbohydrate: whatever calories remain after protein (4 kcal/g) and fat (9 kcal/g), at 4 kcal/g.');
      if (carbs < 0) {
        problems.push(`Protein ${Math.round(protein)} g and fat ${Math.round(fat)} g already add up to ${Math.round(protein * 4 + fat * 9)} kcal — more than ${Math.round(calories)}. Lower one of them or raise calories.`);
      } else {
        if (fiber > carbs) problems.push('Fiber cannot be more than total carbohydrate.');
        raw = { calories, protein, fat, carbs, fiber };
        targets = {
          calories: round(calories, 10),
          protein: round(protein, 5),
          fat: round(fat, 5),
          carbs: round(carbs, 5),
          fiber: round(fiber, 1),
        };
      }
    }
  }

  return {
    ok: problems.length === 0 && targets != null,
    problems,
    flags,
    maintenance: maintenance == null ? null : Math.round(maintenance),
    maintenanceSource,
    bmr: bmr == null ? null : Math.round(bmr),
    plannedRateLbs,
    neededRateLbs,
    dailyDeficit: Math.round(dailyDeficit),
    raw,
    targets,
    assumptions,
  };
}

// ---------------------------------------------------------------------------
// Weekly schedule
// ---------------------------------------------------------------------------

export interface ScheduleDay {
  /** ISO weekday: 1 = Monday … 7 = Sunday */
  dow: number;
  type: PlanType;
  title: string;
  duration_min: number | null;
  details: string;
}

export const DOW_LABELS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const TYPE_LABELS: Record<PlanType, string> = {
  run: 'Run', gym: 'Gym', crossfit: 'CrossFit', walk: 'Walk', other: 'Other',
};

export function defaultDetails(type: PlanType, title: string, comfortableKm: number | null, distanceUnit: 'km' | 'mi' = 'km'): string {
  const dist = (km: number) => distanceUnit === 'mi' ? `${kmToMi(km).toFixed(1)} mi` : `${km.toFixed(1)} km`;
  switch (type) {
    case 'gym':
      return 'Strength 4×12: Bench, Lat Pulldown, Back Squat, OH DB Press, DB Curl, Rope Crunch. Substitute: any push/pull/legs machine. Log weight and reps.';
    case 'crossfit':
      return 'Class. Counts as the strength session — log what you did (lifts, sets, reps, load).';
    case 'run':
      return /long/i.test(title)
        ? `Long easy run${comfortableKm ? ` — start at your recent comfortable ${dist(comfortableKm)}` : ''}. Add distance only after you report a good week. Log distance, time and effort.`
        : 'Easy-to-steady run. Time cap 45 min. Substitute: bike or row. Log distance, time and effort.';
    case 'walk':
      return 'Brisk walk. Log distance and time.';
    default:
      return 'Log what you did.';
  }
}

export interface HistorySession { date: string; type: string; duration_min: number | null; distance_km: number | null }

function isoDow(date: string): number {
  const d = new Date(date + 'T12:00:00Z').getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * Starter week from the last 6 weeks: for each weekday, the training type logged on
 * that weekday at least twice (walks are a daily habit, not a planned session).
 */
export function scheduleFromHistory(sessions: HistorySession[], distanceUnit: 'km' | 'mi' = 'km'): ScheduleDay[] {
  const byDow = new Map<number, Map<string, HistorySession[]>>();
  for (const s of sessions) {
    if (!['run', 'gym', 'crossfit'].includes(s.type)) continue;
    const dow = isoDow(s.date);
    if (!byDow.has(dow)) byDow.set(dow, new Map());
    const m = byDow.get(dow)!;
    if (!m.has(s.type)) m.set(s.type, []);
    m.get(s.type)!.push(s);
  }
  const runs = sessions.filter((s) => s.type === 'run' && s.distance_km);
  const out: ScheduleDay[] = [];
  for (let dow = 1; dow <= 7; dow++) {
    const m = byDow.get(dow);
    if (!m) continue;
    const [type, list] = [...m.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    if (list.length < 2) continue;
    const durs = list.map((s) => s.duration_min).filter((v): v is number => v != null && v > 0);
    const kms = list.map((s) => s.distance_km).filter((v): v is number => v != null && v > 0);
    const avgKm = kms.length ? kms.reduce((a, b) => a + b, 0) / kms.length : null;
    const isLong = type === 'run' && avgKm != null && avgKm >= 10;
    const title = type === 'crossfit' ? 'CrossFit class' : type === 'gym' ? 'Gym — strength' : isLong ? 'Long run' : 'Run';
    const comfortable = isLong && runs.length ? Math.min(...kms) : null;
    const dur = durs.length ? Math.max(20, Math.round(durs.reduce((a, b) => a + b, 0) / durs.length / 5) * 5) : null;
    out.push({
      dow,
      type: type as PlanType,
      title,
      duration_min: type === 'crossfit' ? 60 : dur,
      details: defaultDetails(type as PlanType, title, comfortable, distanceUnit),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Week maths, streaks and badges
// ---------------------------------------------------------------------------

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(date: string): string {
  return addDays(date, 1 - isoDow(date));
}

export function weekNumber(start: string, date: string): number {
  const ms = new Date(mondayOf(date) + 'T12:00:00Z').getTime() - new Date(mondayOf(start) + 'T12:00:00Z').getTime();
  return Math.floor(ms / (7 * 86400000)) + 1;
}

export function totalWeeks(start: string, end: string): number {
  return weekNumber(start, end);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(to + 'T12:00:00Z').getTime() - new Date(from + 'T12:00:00Z').getTime()) / 86400000);
}

export interface PlannedRow { id?: string; date: string; type: string; status: string }
export interface LoggedRow { date: string; type: string }

/** A planned session counts as kept if it was marked done/swapped/rest, or the matching
 *  work was logged that day (a CrossFit class satisfies a planned gym session). */
export function isKept(p: PlannedRow, logged: LoggedRow[]): boolean {
  if (p.status === 'done' || p.status === 'swapped' || p.status === 'rest') return true;
  return logged.some((l) => l.date === p.date && (l.type === p.type || (p.type === 'gym' && l.type === 'crossfit') || (p.type === 'crossfit' && l.type === 'gym')));
}

/** Days in a row on plan, ending today (if today is already kept) or yesterday.
 *  A day with no planned session is a rest day and counts as kept. */
export function planStreak(start: string, today: string, planned: PlannedRow[], logged: LoggedRow[]): { current: number; best: number } {
  const keptOn = (d: string) => planned.filter((p) => p.date === d).every((p) => isKept(p, logged));
  let best = 0;
  let run = 0;
  for (let d = start; d < today; d = addDays(d, 1)) {
    run = keptOn(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  let current = run;
  const todayPlanned = planned.filter((p) => p.date === today);
  if (today >= start && todayPlanned.length > 0 && todayPlanned.every((p) => isKept(p, logged))) {
    current += 1;
    best = Math.max(best, current);
  }
  return { current, best };
}

export function weekRing(monday: string, planned: PlannedRow[], logged: LoggedRow[]): { done: number; total: number } {
  const sunday = addDays(monday, 6);
  const week = planned.filter((p) => p.date >= monday && p.date <= sunday && p.status !== 'rest');
  return { done: week.filter((p) => isKept(p, logged)).length, total: week.length };
}

export interface Badge { key: string; label: string; detail: string }

export function earnedBadges(
  start: string,
  today: string,
  planned: PlannedRow[],
  logged: LoggedRow[],
  bestStreak: number,
  prCount: number
): Badge[] {
  const out: Badge[] = [];
  const sessionCount = logged.filter((l) => l.date >= start && l.type !== 'walk').length;
  if (sessionCount >= 1) out.push({ key: 'first', label: 'First session', detail: 'Logged your first workout of the challenge' });
  for (const n of [10, 25, 50, 100]) if (sessionCount >= n) out.push({ key: `s${n}`, label: `${n} sessions`, detail: `${n} workouts logged this challenge` });
  for (const n of [7, 14, 30, 60]) if (bestStreak >= n) out.push({ key: `streak${n}`, label: `${n}-day streak`, detail: `${n} days in a row on plan` });
  let perfect = 0;
  for (let m = mondayOf(start); addDays(m, 6) < today; m = addDays(m, 7)) {
    const r = weekRing(m, planned, logged);
    if (r.total > 0 && r.done === r.total) perfect++;
  }
  if (perfect > 0) out.push({ key: 'perfect', label: `Perfect week${perfect > 1 ? ` ×${perfect}` : ''}`, detail: 'Every planned session done in a week' });
  if (prCount > 0) out.push({ key: 'pr', label: `${prCount} PR${prCount > 1 ? 's' : ''}`, detail: 'Personal records set this challenge' });
  return out;
}

/** Least-squares slope of weight over time, in lbs per week. Needs 4+ weigh-ins over 10+ days. */
export function weightTrendPerWeek(points: { date: string; weight: number }[]): number | null {
  if (points.length < 4) return null;
  const t0 = points[0].date;
  const xs = points.map((p) => daysBetween(t0, p.date));
  if (xs[xs.length - 1] - xs[0] < 10) return null;
  const ys = points.map((p) => p.weight);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? null : (num / den) * 7;
}

// ---------------------------------------------------------------------------
// Weekly review
// ---------------------------------------------------------------------------

export interface WeekData {
  weekStart: string;
  /** weigh-ins that week (one per day, lbs) — missing days are simply absent */
  weights: number[];
  foodDays: number;
  sessionsDone: number;
  sessionsPlanned: number;
  /** energy ratings 1–5 that week */
  energy: number[];
}

export interface ReviewProposal {
  kind: 'need_data' | 'hold' | 'adjust_calories' | 'review_load';
  title: string;
  reason: string;
  /** for adjust_calories: change in kcal/day (negative = eat less) */
  calorieChange?: number;
}

export interface ReviewResult {
  coverage: { weighIns: number; foodDays: number; sessions: string; energyEntries: number; enough: boolean };
  avgWeight: number | null;
  actualRateLbs: number | null; // positive = losing
  plannedRateLbs: number;
  avgEnergy: number | null;
  proposal: ReviewProposal;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const enoughData = (w: WeekData) => w.weights.length >= 3 && w.foodDays >= 3;

/**
 * Review the most recent completed week against the plan.
 * Weight is compared as weekly averages (never single weigh-ins), and a calorie change is
 * proposed only when two reasonably logged weeks in a row are off pace and energy is not falling.
 */
export function weeklyReview(weeks: WeekData[], plannedRateLbs: number): ReviewResult {
  const cur = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2] ?? null;
  const prev2 = weeks[weeks.length - 3] ?? null;
  const avg = mean(cur.weights);
  const prevAvg = prev ? mean(prev.weights) : null;
  const prev2Avg = prev2 ? mean(prev2.weights) : null;
  const rate = avg != null && prevAvg != null ? prevAvg - avg : null;
  const prevRate = prevAvg != null && prev2Avg != null ? prev2Avg - prevAvg : null;
  const avgEnergy = mean(cur.energy);
  const prevEnergy = prev ? mean(prev.energy) : null;
  const coverage = {
    weighIns: cur.weights.length,
    foodDays: cur.foodDays,
    sessions: `${cur.sessionsDone}/${cur.sessionsPlanned}`,
    energyEntries: cur.energy.length,
    enough: enoughData(cur),
  };
  const base = { coverage, avgWeight: avg == null ? null : Math.round(avg * 10) / 10, actualRateLbs: rate == null ? null : Math.round(rate * 100) / 100, plannedRateLbs, avgEnergy: avgEnergy == null ? null : Math.round(avgEnergy * 10) / 10 };

  if (!coverage.enough || rate == null) {
    return { ...base, proposal: { kind: 'need_data', title: 'Log a little more', reason: `This week had ${coverage.weighIns} weigh-ins and ${coverage.foodDays} days of food logged. Aim for 3+ of each (and a weigh-in last week) so the trend is real, not noise.` } };
  }

  const energyFalling = (avgEnergy != null && avgEnergy <= 2) || (avgEnergy != null && prevEnergy != null && prevEnergy - avgEnergy >= 1);
  if (energyFalling) {
    return { ...base, proposal: { kind: 'review_load', title: 'Check food and training load first', reason: `Energy averaged ${avgEnergy!.toFixed(1)}/5${prevEnergy != null ? ` (was ${prevEnergy.toFixed(1)})` : ''}. Before eating less, make sure you are hitting your calories and protein and that recovery days are real rest. No calorie cut proposed.` } };
  }

  const tolerance = 0.3;
  const offNow = rate - plannedRateLbs;
  const offPrev = prevRate == null ? null : prevRate - plannedRateLbs;
  const twoWeeksLogged = prev ? enoughData(prev) && prevRate != null : false;

  if (Math.abs(offNow) <= tolerance || !twoWeeksLogged || offPrev == null || Math.abs(offPrev) <= tolerance || Math.sign(offNow) !== Math.sign(offPrev)) {
    const why = Math.abs(offNow) <= tolerance
      ? `Weekly average ${rate >= 0 ? 'down' : 'up'} ${Math.abs(rate).toFixed(1)} lb vs a planned ${plannedRateLbs.toFixed(1)} lb — on pace.`
      : `One week off pace (${rate >= 0 ? '−' : '+'}${Math.abs(rate).toFixed(1)} lb vs ${plannedRateLbs.toFixed(1)} planned). One week can be water or salt — hold and see next week.`;
    return { ...base, proposal: { kind: 'hold', title: 'Hold steady', reason: why } };
  }

  // Two logged weeks in a row on the same side of the plan: propose one modest change.
  const slower = offNow < 0; // losing less than planned
  const change = slower ? -100 : 100;
  return {
    ...base,
    proposal: {
      kind: 'adjust_calories',
      title: `${slower ? 'Lower' : 'Raise'} calories by 100 a day`,
      reason: `Two weeks in a row ${slower ? 'slower' : 'faster'} than planned (${prevRate!.toFixed(1)} and ${rate.toFixed(1)} lb/week vs ${plannedRateLbs.toFixed(1)}). A 100 kcal change adjusts carbs only and applies from next Monday.`,
      calorieChange: change,
    },
  };
}
