'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { Card } from '@/components/ui/card';
import { cn, getToday } from '@/lib/utils';
import {
  calculatePlan, scheduleFromHistory, weightTrendPerWeek, defaultDetails, addDays, mondayOf, weekNumber,
  FOCUS_LABELS, ACTIVITY_FACTORS, DOW_LABELS, TYPE_LABELS, lbsToKg, kgToLbs,
  type Focus, type Sex, type ActivityLevel, type ScheduleDay, type PlanType,
} from '@/lib/challenge-plan';
import { syncGoalsFromPlan, type Challenge, type ChallengeTemplate, type PlanVersion } from '@/lib/challenge-data';
import { HelpButton } from './help-button';
import { keepActiveSessions } from '@/lib/training-sessions';
import { Target, ChevronLeft, ChevronRight, Check, AlertTriangle, Plus, Trash2 } from 'lucide-react';

type Step = 0 | 1 | 2;
const STEPS = ['Goal', 'Baseline', 'Plan'];
const FOCI: Focus[] = ['fat_loss', 'strength', 'running', 'maintenance'];
const MENOPAUSE = ['Prefer to skip', 'Not applicable', 'Pre', 'Peri', 'Post', 'Unsure'];
const HABITS = [
  { key: 'evening_walk', label: 'Daily walk' },
  { key: 'stretching', label: 'Mobility / stretch' },
];

const inputCls = 'w-full h-11 bg-zinc-800 border border-zinc-700 rounded-lg px-3 text-sm text-white outline-none focus:border-blue-500 disabled:opacity-50';
const labelCls = 'block text-xs text-zinc-400 mb-1';
const n = (v: string): number | null => (v.trim() === '' || isNaN(Number(v)) ? null : Number(v));

export function ChallengeSetup({
  userId,
  existing,
  versions,
  onDone,
  onCancel,
}: {
  userId: string;
  existing: Challenge | null;
  versions: PlanVersion[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const supabase = createClient();
  const today = getToday();
  const editing = !!existing;
  const current = versions.length ? versions[versions.length - 1] : null;
  const base = (current?.baseline ?? {}) as Record<string, string | number | null>;
  const s = (k: string) => (base[k] == null ? '' : String(base[k]));

  const [step, setStep] = useState<Step>(0);
  const [templates, setTemplates] = useState<ChallengeTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(existing?.template_id ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // goal
  const [title, setTitle] = useState(existing?.title ?? 'Mexico');
  const [startDate, setStartDate] = useState(existing?.start_date ?? today);
  const [endDate, setEndDate] = useState(existing?.end_date ?? '2027-03-17');
  const [focus, setFocus] = useState<Focus>(existing?.focus ?? 'fat_loss');
  const [secondary, setSecondary] = useState(existing?.secondary ?? '');
  const [weightUnit, setWeightUnit] = useState<'lb' | 'kg'>(existing?.units.weight ?? 'lb');
  const [distanceUnit, setDistanceUnit] = useState<'km' | 'mi'>(existing?.units.distance ?? 'km');
  const toUnit = (lbs: number | null) => (lbs == null ? '' : String(Math.round((weightUnit === 'kg' ? lbsToKg(lbs) : lbs) * 10) / 10));
  const [targetMin, setTargetMin] = useState(toUnit(existing?.weight_min_lbs ?? null));
  const [targetMax, setTargetMax] = useState(toUnit(existing?.weight_max_lbs ?? null));
  const [bodyFatGoal, setBodyFatGoal] = useState(existing?.body_fat_goal == null ? '' : String(existing.body_fat_goal));
  const [bodyFatDevice, setBodyFatDevice] = useState(existing?.body_fat_device ?? '');
  const [lookFeel, setLookFeel] = useState(existing?.look_feel ?? '');
  const [performance, setPerformance] = useState(existing?.performance_goal ?? '');

  // baseline
  const [weight, setWeight] = useState(s('weight'));
  const [heightCm, setHeightCm] = useState(s('height_cm'));
  const [age, setAge] = useState(s('age'));
  const [sex, setSex] = useState<Sex | ''>((base.sex as Sex) ?? '');
  const [activity, setActivity] = useState<ActivityLevel>((base.activity as ActivityLevel) ?? 'moderate');
  const [recentTraining, setRecentTraining] = useState(s('recent_training'));
  const [intake, setIntake] = useState(s('observed_intake'));
  const [trend, setTrend] = useState(s('weight_trend'));
  const [scale, setScale] = useState(s('scale'));
  const [availableDays, setAvailableDays] = useState(s('available_days'));
  const [equipment, setEquipment] = useState(s('equipment'));
  const [minutes, setMinutes] = useState(s('minutes_per_workout'));
  const [fixedClasses, setFixedClasses] = useState(s('fixed_classes'));
  const [foodPrefs, setFoodPrefs] = useState(s('food_preferences'));
  const [limitations, setLimitations] = useState('');
  const [recoveryNotes, setRecoveryNotes] = useState('');
  const [menopause, setMenopause] = useState('Prefer to skip');
  const [prefillNote, setPrefillNote] = useState('');

  // plan
  const [schedule, setSchedule] = useState<ScheduleDay[]>(current?.schedule ?? []);
  const [habits, setHabits] = useState<string[]>(existing?.habits ?? ['evening_walk']);
  const [drinksMax, setDrinksMax] = useState(existing?.drinks_per_week_max == null ? '' : String(existing.drinks_per_week_max));
  const [calOverride, setCalOverride] = useState('');
  const [proteinOverride, setProteinOverride] = useState(current ? String(current.targets.protein) : '');
  const [fatOverride, setFatOverride] = useState(current ? String(current.targets.fat) : '');
  const [fiberOverride, setFiberOverride] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(editing ? (mondayOf(today) === today ? today : addDays(mondayOf(today), 7)) : today);
  const [reason, setReason] = useState('');

  // ---- load templates + the signed-in person's own history (never a partner's) ----
  useEffect(() => {
    (async () => {
      const { data: t } = await supabase.from('challenge_templates').select('*').order('created_at');
      const list = (t as ChallengeTemplate[]) ?? [];
      setTemplates(list);
      if (!existing && list[0]) {
        setTemplateId(list[0].id);
        setTitle(list[0].title);
        if (list[0].end_date) setEndDate(list[0].end_date);
      }
      if (editing) return;
      const since42 = addDays(today, -42), since28 = addDays(today, -28);
      const [{ data: daily }, { data: sess }, { data: prof }] = await Promise.all([
        supabase.from('fitness_daily').select('date, weight_lbs, calories_consumed').eq('user_id', userId).gte('date', since42).order('date'),
        supabase.from('training_sessions').select('*').eq('user_id', userId).gte('date', since42),
        supabase.from('plan_versions').select('baseline').eq('user_id', userId).order('created_at', { ascending: false }).limit(1),
      ]);
      const notes: string[] = [];
      const rows = (daily ?? []) as { date: string; weight_lbs: number | null; calories_consumed: number | null }[];
      const weights = rows.filter((r) => r.weight_lbs != null).map((r) => ({ date: r.date, weight: Number(r.weight_lbs) }));
      if (weights.length) {
        const latest = weights[weights.length - 1].weight;
        setWeight(String(Math.round((weightUnit === 'kg' ? lbsToKg(latest) : latest) * 10) / 10));
        notes.push('weight');
      }
      const tr = weightTrendPerWeek(weights.filter((w) => w.date >= since28));
      if (tr != null) { setTrend(tr.toFixed(2)); notes.push('weight trend'); }
      const cals = rows.filter((r) => r.date >= since28 && r.calories_consumed != null && Number(r.calories_consumed) > 0).map((r) => Number(r.calories_consumed));
      if (cals.length >= 10) { setIntake(String(Math.round(cals.reduce((a, b) => a + b, 0) / cals.length))); notes.push(`average intake (${cals.length} days)`); }
      const sessions = keepActiveSessions((sess ?? []) as { date: string; type: string; duration_min: number | null; distance_km: number | null; removed_at?: string | null }[]);
      if (sessions.length) {
        const count = (t: string) => sessions.filter((x) => x.type === t).length;
        setRecentTraining(`Last 6 weeks: ${count('crossfit')} CrossFit, ${count('gym')} gym, ${count('run')} runs, ${count('walk')} walks`);
        setSchedule(scheduleFromHistory(sessions.map((x) => ({ ...x, duration_min: x.duration_min == null ? null : Number(x.duration_min), distance_km: x.distance_km == null ? null : Number(x.distance_km) })), distanceUnit));
        notes.push('starter week from your recent sessions');
      }
      const prev = (prof?.[0]?.baseline ?? null) as Record<string, string | number | null> | null;
      if (prev) {
        if (prev.height_cm) setHeightCm(String(prev.height_cm));
        if (prev.age) setAge(String(prev.age));
        if (prev.sex) setSex(prev.sex as Sex);
      }
      setPrefillNote(notes.length ? `Filled from your own log: ${notes.join(', ')}. Check and change anything.` : 'Nothing logged yet — fill these in yourself.');
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // load own private notes when editing
  useEffect(() => {
    if (!existing) return;
    supabase.from('challenge_private').select('*').eq('challenge_id', existing.id).maybeSingle().then(({ data }) => {
      if (!data) return;
      setRecoveryNotes(data.recovery_notes ?? '');
      setLimitations(data.limitations ?? '');
      setMenopause(data.menopause_stage ?? 'Prefer to skip');
    });
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toLbs = (v: string) => { const x = n(v); return x == null ? null : weightUnit === 'kg' ? kgToLbs(x) : x; };
  const weeksAvailable = Math.max(1, weekNumber(editing ? effectiveDate : startDate, endDate) - (editing ? 0 : 0));

  const plan = useMemo(() => calculatePlan({
    focus,
    weightLbs: toLbs(weight),
    heightCm: n(heightCm),
    age: n(age),
    sex: sex || null,
    activity,
    observedIntake: n(intake),
    weightTrendLbsPerWeek: n(trend),
    targetMinLbs: toLbs(targetMin),
    targetMaxLbs: toLbs(targetMax),
    weeksAvailable,
    caloriesOverride: n(calOverride),
    proteinOverride: n(proteinOverride),
    fatOverride: n(fatOverride),
    fiberOverride: n(fiberOverride),
  }), [focus, weight, heightCm, age, sex, activity, intake, trend, targetMin, targetMax, weeksAvailable, calOverride, proteinOverride, fatOverride, fiberOverride, weightUnit]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchUnit = (u: 'lb' | 'kg') => {
    if (u === weightUnit) return;
    const conv = (v: string) => { const x = n(v); if (x == null) return v; return String(Math.round((u === 'kg' ? lbsToKg(x) : kgToLbs(x)) * 10) / 10); };
    setWeight(conv(weight)); setTargetMin(conv(targetMin)); setTargetMax(conv(targetMax));
    setWeightUnit(u);
  };

  const setDay = (dow: number, patch: Partial<ScheduleDay> | null) => {
    setSchedule((cur) => {
      const rest = cur.filter((d) => d.dow !== dow);
      if (patch === null) return rest;
      const prev = cur.find((d) => d.dow === dow);
      const type = (patch.type ?? prev?.type ?? 'run') as PlanType;
      const title = patch.title ?? (patch.type && patch.type !== prev?.type ? (type === 'crossfit' ? 'CrossFit class' : type === 'gym' ? 'Gym — strength' : TYPE_LABELS[type]) : prev?.title ?? TYPE_LABELS[type]);
      const next: ScheduleDay = {
        dow,
        type,
        title,
        duration_min: patch.duration_min !== undefined ? patch.duration_min : prev?.duration_min ?? (type === 'crossfit' ? 60 : 45),
        details: patch.type && patch.type !== prev?.type ? defaultDetails(type, title, null, distanceUnit) : patch.details ?? prev?.details ?? defaultDetails(type, title, null, distanceUnit),
      };
      return [...rest, next].sort((a, b) => a.dow - b.dow);
    });
  };

  const canNext = step === 0 ? !!title && !!startDate && !!endDate && endDate > startDate : true;

  const save = async () => {
    if (!plan.ok || !plan.targets) return;
    setSaving(true);
    setError('');
    try {
      const units = { weight: weightUnit, distance: distanceUnit };
      const goalFields = {
        title, focus, secondary: secondary || null,
        weight_min_lbs: toLbs(targetMin), weight_max_lbs: toLbs(targetMax),
        body_fat_goal: n(bodyFatGoal), body_fat_device: bodyFatDevice || null,
        look_feel: lookFeel || null, performance_goal: performance || null,
        units, habits, drinks_per_week_max: n(drinksMax), end_date: endDate,
        updated_at: new Date().toISOString(),
      };
      let challengeId = existing?.id;
      if (existing) {
        const { error: e } = await supabase.from('challenges').update(goalFields).eq('id', existing.id);
        if (e) throw e;
      } else {
        const { data, error: e } = await supabase.from('challenges')
          .insert({ ...goalFields, user_id: userId, template_id: templateId, start_date: startDate, phase: 'main' })
          .select('id').single();
        if (e) throw e;
        challengeId = data.id;
      }
      await supabase.from('challenge_private').upsert({
        challenge_id: challengeId, user_id: userId,
        recovery_notes: recoveryNotes || null, limitations: limitations || null, menopause_stage: menopause,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'challenge_id' });
      const baseline = {
        weight: n(weight), weight_unit: weightUnit, weight_lbs: toLbs(weight), height_cm: n(heightCm), age: n(age), sex: sex || null,
        activity, recent_training: recentTraining || null, observed_intake: n(intake), weight_trend: n(trend), scale: scale || null,
        available_days: availableDays || null, equipment: equipment || null, minutes_per_workout: n(minutes),
        fixed_classes: fixedClasses || null, food_preferences: foodPrefs || null,
      };
      const version = {
        challenge_id: challengeId, user_id: userId,
        effective_date: editing ? effectiveDate : startDate,
        baseline,
        assumptions: { lines: plan.assumptions, flags: plan.flags, maintenance: plan.maintenance, source: plan.maintenanceSource, raw: plan.raw, planned_rate_lbs: plan.plannedRateLbs },
        targets: plan.targets,
        schedule,
        reason: editing ? (reason || 'Plan edited') : 'Challenge started',
      };
      const { error: ve } = await supabase.from('plan_versions').upsert(version, { onConflict: 'challenge_id,effective_date' });
      if (ve) throw ve;
      // future planned days follow the new schedule from its effective date; history stays
      if (editing && existing) {
        await supabase.from('planned_sessions').delete().eq('challenge_id', existing.id).gte('date', effectiveDate > today ? effectiveDate : today).eq('status', 'planned');
        const back = addDays(effectiveDate > today ? effectiveDate : today, -1);
        await supabase.from('challenges').update({ materialized_through: back }).eq('id', existing.id);
      }
      const { data: fresh } = await supabase.from('challenges').select('*').eq('id', challengeId).single();
      if (fresh && version.effective_date <= today) {
        await syncGoalsFromPlan(supabase, userId, fresh as Challenge, version as unknown as PlanVersion);
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const archiveAndRestart = async () => {
    if (!existing) return;
    if (!window.confirm(`End "${existing.title}" and start a new phase? Everything logged in it stays in your history.`)) return;
    await supabase.from('challenges').update({ status: 'archived', updated_at: new Date().toISOString() }).eq('id', existing.id);
    onDone();
  };

  const help = (
    <HelpButton title="Challenge setup">
      <p><b>Goal:</b> what you are training for and by when. Target weight and body fat are optional.</p>
      <p><b>Baseline:</b> where you are now. Numbers are pre-filled only from your own log — never from your partner&apos;s.</p>
      <p><b>Plan:</b> calories come from what you actually eat and your weight trend when you have 10+ logged days; otherwise from the Mifflin-St Jeor formula. Protein and fat are in grams; carbs fill the remaining calories (4/4/9 kcal per gram). Every number can be overridden.</p>
      <p><b>Editing later:</b> changes take effect from the date you pick. Past weeks keep their old targets and completed sessions.</p>
      <p><b>Private:</b> recovery notes, limitations and menopause stage are visible only to you.</p>
    </HelpButton>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white flex items-center gap-2"><Target className="h-5 w-5 text-blue-400" />{editing ? 'Edit challenge' : 'Start a challenge'}</h2>
        <div className="flex items-center gap-2">{help}<button onClick={onCancel} className="text-sm text-zinc-400 hover:text-white">Cancel</button></div>
      </div>

      <div className="flex gap-1">
        {STEPS.map((label, i) => (
          <button key={label} onClick={() => setStep(i as Step)} className={cn('flex-1 h-9 rounded-lg text-xs font-medium', step === i ? 'bg-blue-600 text-white' : i < step ? 'bg-blue-600/20 text-blue-300' : 'bg-zinc-800 text-zinc-500')}>
            {i + 1}. {label}
          </button>
        ))}
      </div>

      {step === 0 && (
        <Card className="space-y-4">
          {!editing && templates.length > 0 && (
            <div>
              <label className={labelCls}>Template</label>
              <div className="flex flex-wrap gap-2">
                {templates.map((t) => (
                  <button key={t.id} onClick={() => { setTemplateId(t.id); setTitle(t.title); if (t.end_date) setEndDate(t.end_date); }}
                    className={cn('px-3 h-10 rounded-lg text-sm border', templateId === t.id ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-300')}>
                    {t.title}{t.end_date ? ` · ${new Date(t.end_date + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Name</label><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div><label className={labelCls}>Start</label><input type="date" className={inputCls} value={startDate} disabled={editing} onChange={(e) => setStartDate(e.target.value)} /></div>
            <div><label className={labelCls}>End</label><input type="date" className={inputCls} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
          </div>
          <div>
            <label className={labelCls}>Main focus</label>
            <div className="grid grid-cols-2 gap-2">
              {FOCI.map((f) => (
                <button key={f} onClick={() => setFocus(f)} className={cn('h-11 rounded-lg text-sm border', focus === f ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-300')}>{FOCUS_LABELS[f]}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Second priority (optional)</label>
              <select className={inputCls} value={secondary} onChange={(e) => setSecondary(e.target.value)}>
                <option value="">None</option>
                {FOCI.filter((f) => f !== focus).map((f) => <option key={f} value={f}>{FOCUS_LABELS[f]}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Units</label>
              <div className="flex gap-2">
                {(['lb', 'kg'] as const).map((u) => <button key={u} onClick={() => switchUnit(u)} className={cn('flex-1 h-11 rounded-lg text-sm border', weightUnit === u ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>{u}</button>)}
                {(['km', 'mi'] as const).map((u) => <button key={u} onClick={() => setDistanceUnit(u)} className={cn('flex-1 h-11 rounded-lg text-sm border', distanceUnit === u ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>{u}</button>)}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label className={labelCls}>Target weight low ({weightUnit})</label><input inputMode="decimal" className={inputCls} value={targetMin} onChange={(e) => setTargetMin(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Target weight high ({weightUnit})</label><input inputMode="decimal" className={inputCls} value={targetMax} onChange={(e) => setTargetMax(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Body fat goal (%)</label><input inputMode="decimal" className={inputCls} value={bodyFatGoal} onChange={(e) => setBodyFatGoal(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Measured on</label><input className={inputCls} value={bodyFatDevice} onChange={(e) => setBodyFatDevice(e.target.value)} placeholder="e.g. Sydney scale" /></div>
          </div>
          <div><label className={labelCls}>I want to look or feel…</label><input className={inputCls} value={lookFeel} onChange={(e) => setLookFeel(e.target.value)} placeholder="lean and strong on the beach" /></div>
          <div><label className={labelCls}>Performance marker</label><input className={inputCls} value={performance} onChange={(e) => setPerformance(e.target.value)} placeholder="comfortable 15 km weekend run · bench 225 again" /></div>
        </Card>
      )}

      {step === 1 && (
        <Card className="space-y-4">
          {prefillNote && <p className="text-xs text-blue-300 bg-blue-600/10 border border-blue-600/30 rounded-lg px-3 py-2">{prefillNote}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label className={labelCls}>Current weight ({weightUnit})</label><input inputMode="decimal" className={inputCls} value={weight} onChange={(e) => setWeight(e.target.value)} /></div>
            <div><label className={labelCls}>Height (cm)</label><input inputMode="decimal" className={inputCls} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="5′10″ = 178" /></div>
            <div><label className={labelCls}>Age</label><input inputMode="numeric" className={inputCls} value={age} onChange={(e) => setAge(e.target.value)} /></div>
            <div>
              <label className={labelCls}>Formula uses</label>
              <select className={inputCls} value={sex} onChange={(e) => setSex(e.target.value as Sex | '')}>
                <option value="">Skip (set calories myself)</option><option value="male">Male</option><option value="female">Female</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Activity level (used only by the formula)</label>
            <select className={inputCls} value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel)}>
              {(Object.keys(ACTIVITY_FACTORS) as ActivityLevel[]).map((k) => <option key={k} value={k}>{ACTIVITY_FACTORS[k].label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Normal daily calories (if known)</label><input inputMode="numeric" className={inputCls} value={intake} onChange={(e) => setIntake(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Recent weight trend (lb/week, − = losing)</label><input inputMode="decimal" className={inputCls} value={trend} onChange={(e) => setTrend(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Scale used</label><input className={inputCls} value={scale} onChange={(e) => setScale(e.target.value)} placeholder="e.g. Sydney" /></div>
          </div>
          <div><label className={labelCls}>Recent training</label><input className={inputCls} value={recentTraining} onChange={(e) => setRecentTraining(e.target.value)} /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Days available</label><input className={inputCls} value={availableDays} onChange={(e) => setAvailableDays(e.target.value)} placeholder="Mon–Sat" /></div>
            <div><label className={labelCls}>Minutes per workout</label><input inputMode="numeric" className={inputCls} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
            <div><label className={labelCls}>Fixed classes</label><input className={inputCls} value={fixedClasses} onChange={(e) => setFixedClasses(e.target.value)} placeholder="CrossFit Mon 6pm" /></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Equipment</label><input className={inputCls} value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="full gym, home dumbbells" /></div>
            <div><label className={labelCls}>Food preferences</label><input className={inputCls} value={foodPrefs} onChange={(e) => setFoodPrefs(e.target.value)} /></div>
          </div>
          <div className="border-t border-zinc-800 pt-4 space-y-3">
            <p className="text-xs text-zinc-500">Private — only you can see these.</p>
            <div><label className={labelCls}>Limitations or injuries</label><input className={inputCls} value={limitations} onChange={(e) => setLimitations(e.target.value)} placeholder="optional" /></div>
            <div><label className={labelCls}>Recovery notes</label><input className={inputCls} value={recoveryNotes} onChange={(e) => setRecoveryNotes(e.target.value)} placeholder="optional" /></div>
            <div>
              <label className={labelCls}>Menopause stage (optional — never used to change calories)</label>
              <select className={inputCls} value={menopause} onChange={(e) => setMenopause(e.target.value)}>{MENOPAUSE.map((m) => <option key={m}>{m}</option>)}</select>
            </div>
          </div>
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Daily targets {plan.maintenanceSource && plan.maintenanceSource !== 'manual' && <span className="text-xs font-normal text-amber-300 ml-1">provisional</span>}</h3>
            {plan.targets ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {([['Calories', plan.targets.calories, ''], ['Protein', plan.targets.protein, 'g'], ['Carbs', plan.targets.carbs, 'g'], ['Fat', plan.targets.fat, 'g'], ['Fiber', plan.targets.fiber, 'g']] as const).map(([l, v, u]) => (
                  <div key={l} className="bg-zinc-800/60 rounded-xl p-3"><div className="text-[11px] text-zinc-500">{l}</div><div className="text-xl font-semibold text-white tabular-nums">{v.toLocaleString()}{u}</div></div>
                ))}
              </div>
            ) : <p className="text-sm text-zinc-400">Targets appear once the inputs below are complete.</p>}
            {plan.problems.map((p) => <p key={p} className="text-sm text-red-300 flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />{p}</p>)}
            {plan.flags.map((f) => <p key={f} className="text-sm text-amber-300 flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />{f}</p>)}
            <details className="text-xs text-zinc-400">
              <summary className="cursor-pointer text-zinc-300">How these were calculated</summary>
              <ul className="list-disc pl-5 mt-2 space-y-1">
                {plan.maintenance != null && <li>Maintenance ≈ {plan.maintenance.toLocaleString()} kcal/day{plan.dailyDeficit ? `, minus ${plan.dailyDeficit} kcal/day for ${plan.plannedRateLbs.toFixed(1)} lb/week` : ''}.</li>}
                {plan.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </details>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-zinc-800">
              <div><label className={labelCls}>Calories (override)</label><input inputMode="numeric" className={inputCls} value={calOverride} onChange={(e) => setCalOverride(e.target.value)} placeholder="auto" /></div>
              <div><label className={labelCls}>Protein g</label><input inputMode="numeric" className={inputCls} value={proteinOverride} onChange={(e) => setProteinOverride(e.target.value)} placeholder="auto" /></div>
              <div><label className={labelCls}>Fat g</label><input inputMode="numeric" className={inputCls} value={fatOverride} onChange={(e) => setFatOverride(e.target.value)} placeholder="auto" /></div>
              <div><label className={labelCls}>Fiber g</label><input inputMode="numeric" className={inputCls} value={fiberOverride} onChange={(e) => setFiberOverride(e.target.value)} placeholder="auto" /></div>
            </div>
          </Card>

          <Card className="space-y-2">
            <h3 className="text-sm font-semibold text-white">Weekly training</h3>
            <p className="text-xs text-zinc-500">Blank days are rest days — no workout needed. You can move or swap any day later from the Week tab.</p>
            {[1, 2, 3, 4, 5, 6, 7].map((dow) => {
              const d = schedule.find((x) => x.dow === dow);
              return (
                <div key={dow} className="flex items-center gap-2">
                  <span className="w-10 text-sm text-zinc-400">{DOW_LABELS[dow]}</span>
                  {d ? (
                    <>
                      <select value={d.type} onChange={(e) => setDay(dow, { type: e.target.value as PlanType })} className="h-10 bg-zinc-800 border border-zinc-700 rounded-lg px-2 text-sm text-white">
                        {(['crossfit', 'gym', 'run', 'walk', 'other'] as PlanType[]).map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                      </select>
                      <input value={d.title} onChange={(e) => setDay(dow, { title: e.target.value })} className="flex-1 min-w-0 h-10 bg-zinc-800 border border-zinc-700 rounded-lg px-2 text-sm text-white" />
                      <input inputMode="numeric" value={d.duration_min ?? ''} onChange={(e) => setDay(dow, { duration_min: n(e.target.value) })} className="w-16 h-10 bg-zinc-800 border border-zinc-700 rounded-lg px-2 text-sm text-white text-right" placeholder="min" />
                      <button onClick={() => setDay(dow, null)} aria-label="Make rest day" className="h-10 w-10 rounded-lg bg-zinc-800 text-zinc-400 hover:text-red-400 flex items-center justify-center"><Trash2 className="h-4 w-4" /></button>
                    </>
                  ) : (
                    <button onClick={() => setDay(dow, { type: 'run' })} className="flex-1 h-10 rounded-lg border border-dashed border-zinc-700 text-sm text-zinc-500 hover:text-white flex items-center justify-center gap-1"><Plus className="h-4 w-4" />Rest day — add a workout</button>
                  )}
                </div>
              );
            })}
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Daily habits</h3>
            <div className="flex flex-wrap gap-2">
              {HABITS.map((h) => {
                const on = habits.includes(h.key);
                return <button key={h.key} onClick={() => setHabits((cur) => on ? cur.filter((x) => x !== h.key) : [...cur, h.key])} className={cn('h-10 px-3 rounded-lg text-sm border flex items-center gap-1.5', on ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300' : 'bg-zinc-800 border-zinc-700 text-zinc-400')}>{on && <Check className="h-4 w-4" />}{h.label}</button>;
              })}
            </div>
            <div className="w-48"><label className={labelCls}>Alcohol goal (max drinks/week)</label><input inputMode="numeric" className={inputCls} value={drinksMax} onChange={(e) => setDrinksMax(e.target.value)} placeholder="optional" /></div>
          </Card>

          {editing && (
            <Card className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={labelCls}>Changes take effect from</label><input type="date" min={today} className={inputCls} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} /></div>
              <div><label className={labelCls}>Reason (shown in history)</label><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. weekly review" /></div>
            </Card>
          )}
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="flex items-center gap-2">
        {step > 0 && <button onClick={() => setStep((step - 1) as Step)} className="h-11 px-4 rounded-lg bg-zinc-800 text-zinc-200 flex items-center gap-1"><ChevronLeft className="h-4 w-4" />Back</button>}
        <div className="flex-1" />
        {editing && step === 2 && <button onClick={archiveAndRestart} className="h-11 px-3 rounded-lg text-sm text-zinc-400 hover:text-white">End & start new phase</button>}
        {step < 2 ? (
          <button disabled={!canNext} onClick={() => setStep((step + 1) as Step)} className="h-11 px-5 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40 flex items-center gap-1">Next<ChevronRight className="h-4 w-4" /></button>
        ) : (
          <button disabled={!plan.ok || saving} onClick={save} className="h-11 px-5 rounded-lg bg-emerald-600 text-white font-medium disabled:opacity-40">{saving ? 'Saving…' : editing ? 'Save changes' : 'Start challenge'}</button>
        )}
      </div>
    </div>
  );
}
