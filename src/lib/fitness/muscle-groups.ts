/**
 * Maps common strength exercise names (and aliases) onto muscle groups.
 * Matching is case-insensitive. Unknown names resolve to `other`.
 *
 * Weekly volume counts a primary group fully and a secondary group at 0.5
 * for sets, reps, and tonnage (reps × weight_lb).
 */

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
  'other',
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export type MuscleRole = 'primary' | 'secondary';

export type ResolvedMuscleGroup = {
  group: MuscleGroup;
  role: MuscleRole;
};

export type MuscleMapHit = {
  known: boolean;
  groups: ResolvedMuscleGroup[];
};

export type StrengthSet = {
  reps: number;
  weight_lb: number;
  notes?: string;
};

export type StrengthExercise = {
  name: string;
  sets: StrengthSet[];
  notes?: string;
  muscle_groups: ResolvedMuscleGroup[];
};

export type MuscleVolume = {
  sets: number;
  reps: number;
  tonnage: number;
};

export type WeeklyMuscleVolume = Record<MuscleGroup, MuscleVolume>;

const GROUP_SET = new Set<string>(MUSCLE_GROUPS);

type MapEntry = {
  aliases: string[];
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
};

const ENTRIES: MapEntry[] = [
  {
    aliases: [
      'deadlift', 'deadlifts', 'conventional deadlift', 'sumo deadlift',
      'trap bar deadlift', 'hex bar deadlift', 'deficit deadlift',
    ],
    primary: ['hamstrings', 'glutes', 'back'],
    secondary: ['quads', 'core'],
  },
  {
    aliases: [
      'rdl', 'rdls', 'romanian deadlift', 'romanian deadlifts',
      'stiff leg deadlift', 'stiff-leg deadlift', 'stiff legged deadlift',
    ],
    primary: ['hamstrings', 'glutes'],
    secondary: ['back'],
  },
  {
    aliases: [
      'bench press', 'bench', 'barbell bench press', 'bb bench',
      'dumbbell bench press', 'db bench', 'incline bench', 'incline bench press',
      'decline bench', 'decline bench press', 'close grip bench', 'close-grip bench press',
      'floor press',
    ],
    primary: ['chest'],
    secondary: ['shoulders', 'triceps'],
  },
  {
    aliases: [
      'back squat', 'squat', 'squats', 'barbell back squat', 'bb squat',
      'high bar squat', 'low bar squat', 'box squat',
    ],
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'core'],
  },
  {
    aliases: ['front squat', 'front squats', 'goblet squat', 'goblet squats'],
    primary: ['quads'],
    secondary: ['glutes', 'core'],
  },
  {
    aliases: [
      'shoulder press', 'overhead press', 'ohp', 'military press', 'strict press',
      'push press', 'db shoulder press', 'dumbbell shoulder press',
      'barbell shoulder press', 'seated shoulder press', 'arnold press',
      'overhead db press', 'db overhead press',
    ],
    primary: ['shoulders'],
    secondary: ['triceps', 'core'],
  },
  {
    aliases: [
      'row', 'rows', 'barbell row', 'bent over row', 'bent-over row',
      'pendlay row', 'dumbbell row', 'db row', 'seated row', 'cable row',
      't bar row', 't-bar row', 'chest supported row', 'inverted row',
      'single arm row', 'one arm row',
    ],
    primary: ['back'],
    secondary: ['biceps'],
  },
  {
    aliases: [
      'pull-up', 'pull-ups', 'pull up', 'pull ups', 'pullup', 'pullups',
      'chin-up', 'chin-ups', 'chin up', 'chin ups', 'chinup', 'chinups',
      'lat pulldown', 'lat pull-down', 'lat pulldowns', 'pulldown', 'pull-down',
    ],
    primary: ['back'],
    secondary: ['biceps'],
  },
  {
    aliases: [
      'lunge', 'lunges', 'walking lunge', 'walking lunges', 'reverse lunge',
      'reverse lunges', 'forward lunge', 'split squat', 'bulgarian split squat',
      'step up', 'step-up', 'step ups',
    ],
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings'],
  },
  {
    aliases: ['hip thrust', 'hip thrusts', 'barbell hip thrust', 'glute bridge', 'glute bridges'],
    primary: ['glutes'],
    secondary: ['hamstrings'],
  },
  {
    aliases: [
      'curl', 'curls', 'bicep curl', 'bicep curls', 'biceps curl', 'biceps curls',
      'barbell curl', 'dumbbell curl', 'db curl', 'hammer curl', 'hammer curls',
      'preacher curl', 'cable curl', 'incline curl', 'db bicep curl',
    ],
    primary: ['biceps'],
    secondary: [],
  },
  {
    aliases: [
      'tricep', 'triceps', 'tricep extension', 'triceps extension',
      'tricep pushdown', 'triceps pushdown', 'pushdown', 'pushdowns',
      'skull crusher', 'skull crushers', 'overhead tricep extension',
      'close grip push-up', 'dip', 'dips', 'tricep dip', 'triceps dip',
    ],
    primary: ['triceps'],
    secondary: ['chest', 'shoulders'],
  },
  {
    aliases: [
      'ghd sit-up', 'ghd sit-ups', 'ghd sit up', 'ghd sit ups', 'ghd situp',
      'ghd situps', 'ghd', 'glute ham sit-up', 'glute ham sit up',
    ],
    primary: ['core'],
    secondary: ['hamstrings'],
  },
  {
    aliases: [
      'sit-up', 'sit-ups', 'sit up', 'sit ups', 'crunch', 'crunches',
      'cable rope crunch', 'hanging knee raise', 'hanging leg raise',
      'plank', 'planks', 'ab wheel', 'russian twist',
    ],
    primary: ['core'],
    secondary: [],
  },
  {
    aliases: [
      'calf raise', 'calf raises', 'standing calf raise', 'seated calf raise',
      'donkey calf raise',
    ],
    primary: ['calves'],
    secondary: [],
  },
  {
    aliases: [
      'kettlebell swing', 'kettlebell swings', 'kb swing', 'kb swings',
      'russian swing', 'american swing',
    ],
    primary: ['glutes', 'hamstrings'],
    secondary: ['back', 'core', 'shoulders'],
  },
  {
    aliases: ['thruster', 'thrusters', 'barbell thruster', 'db thruster', 'dumbbell thruster'],
    primary: ['quads', 'shoulders'],
    secondary: ['glutes', 'triceps', 'core'],
  },
  {
    aliases: ['wall ball', 'wall balls', 'wallball', 'wallballs', 'wall-ball', 'wall-balls'],
    primary: ['quads', 'shoulders'],
    secondary: ['glutes', 'core'],
  },
  {
    aliases: [
      'push-up', 'push-ups', 'push up', 'push ups', 'pushup', 'pushups',
      'chest fly', 'pec deck', 'cable fly', 'dumbbell fly',
    ],
    primary: ['chest'],
    secondary: ['shoulders', 'triceps'],
  },
  {
    aliases: ['face pull', 'face pulls', 'rear delt fly', 'reverse fly'],
    primary: ['shoulders', 'back'],
    secondary: [],
  },
  {
    aliases: ['good morning', 'good mornings'],
    primary: ['hamstrings', 'back'],
    secondary: ['glutes'],
  },
  {
    aliases: ['leg press'],
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings'],
  },
  {
    aliases: ['leg curl', 'leg curls', 'hamstring curl', 'lying leg curl'],
    primary: ['hamstrings'],
    secondary: [],
  },
  {
    aliases: ['leg extension', 'leg extensions'],
    primary: ['quads'],
    secondary: [],
  },
  {
    aliases: ['farmer carry', 'farmer carries', 'farmers carry', 'farmers walk', 'farmer walk'],
    primary: ['core'],
    secondary: ['back', 'shoulders'],
  },
];

const ALIAS_INDEX: { alias: string; entry: MapEntry }[] = ENTRIES
  .flatMap((entry) => entry.aliases.map((alias) => ({ alias: normalizeExerciseName(alias), entry })))
  .sort((a, b) => b.alias.length - a.alias.length);

export function isMuscleGroup(value: string): value is MuscleGroup {
  return GROUP_SET.has(value);
}

export function normalizeExerciseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/[^a-z0-9+\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function groupsFromEntry(entry: MapEntry): ResolvedMuscleGroup[] {
  return [
    ...entry.primary.map((group) => ({ group, role: 'primary' as const })),
    ...entry.secondary.map((group) => ({ group, role: 'secondary' as const })),
  ];
}

const EQUIPMENT_PREFIX = /^(barbell|dumbbell|db|bb|kb|kettlebell|cable|machine|smith|ez bar|ez-bar)\s+/;

function lookupEntry(name: string): MapEntry | null {
  const normalized = normalizeExerciseName(name);
  if (!normalized) return null;
  const exact = ALIAS_INDEX.find((row) => row.alias === normalized);
  if (exact) return exact.entry;
  const stripped = normalized.replace(EQUIPMENT_PREFIX, '').trim();
  if (stripped && stripped !== normalized) {
    const strippedHit = ALIAS_INDEX.find((row) => row.alias === stripped);
    if (strippedHit) return strippedHit.entry;
  }
  return null;
}

export function parseMuscleGroupOverride(value: unknown): { ok: true; groups: MuscleGroup[] } | { ok: false; error: string } {
  if (value == null) return { ok: true, groups: [] };
  if (!Array.isArray(value)) return { ok: false, error: 'muscle_groups must be an array of muscle group names.' };
  const groups: MuscleGroup[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      return { ok: false, error: 'muscle_groups must be an array of muscle group names.' };
    }
    const group = item.trim().toLowerCase();
    if (!isMuscleGroup(group)) {
      return { ok: false, error: `Unknown muscle group "${item}". Use chest, back, shoulders, biceps, triceps, core, glutes, quads, hamstrings, calves, or other.` };
    }
    if (!groups.includes(group)) groups.push(group);
  }
  return { ok: true, groups };
}

/**
 * Resolve primary and secondary groups for an exercise name.
 * An override list replaces the map: the first group is primary, the rest secondary.
 */
export function resolveMuscleGroups(name: string, override?: string[] | null): MuscleMapHit {
  if (override && override.length) {
    const parsed = parseMuscleGroupOverride(override);
    if (!parsed.ok || !parsed.groups.length) {
      return { known: false, groups: [{ group: 'other', role: 'primary' }] };
    }
    return {
      known: true,
      groups: parsed.groups.map((group, index) => ({
        group,
        role: index === 0 ? 'primary' : 'secondary',
      })),
    };
  }
  const entry = lookupEntry(name);
  if (!entry) return { known: false, groups: [{ group: 'other', role: 'primary' }] };
  return { known: true, groups: groupsFromEntry(entry) };
}

export function unknownExerciseNames(exercises: { name: string; muscle_groups?: unknown }[]): string[] {
  const unknown: string[] = [];
  for (const exercise of exercises) {
    const override = Array.isArray(exercise.muscle_groups)
      ? exercise.muscle_groups.filter((item): item is string => typeof item === 'string')
      : [];
    const resolved = resolveMuscleGroups(exercise.name, override.length ? override : null);
    if (!resolved.known && !unknown.includes(exercise.name)) unknown.push(exercise.name);
  }
  return unknown;
}

function emptyVolume(): WeeklyMuscleVolume {
  return Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, { sets: 0, reps: 0, tonnage: 0 }])) as WeeklyMuscleVolume;
}

function addVolume(target: MuscleVolume, setCount: number, reps: number, tonnage: number, factor: number) {
  target.sets += setCount * factor;
  target.reps += reps * factor;
  target.tonnage += tonnage * factor;
}

function asResolvedGroups(exercise: Record<string, unknown>): ResolvedMuscleGroup[] {
  const stored = exercise.muscle_groups;
  if (Array.isArray(stored) && stored.length) {
    const resolved: ResolvedMuscleGroup[] = [];
    for (const item of stored) {
      if (item && typeof item === 'object' && 'group' in item) {
        const group = String((item as { group: unknown }).group).toLowerCase();
        const role = (item as { role?: unknown }).role === 'secondary' ? 'secondary' : 'primary';
        if (isMuscleGroup(group)) resolved.push({ group, role });
      } else if (typeof item === 'string' && isMuscleGroup(item.trim().toLowerCase())) {
        resolved.push({
          group: item.trim().toLowerCase() as MuscleGroup,
          role: resolved.length === 0 ? 'primary' : 'secondary',
        });
      }
    }
    if (resolved.length) return resolved;
  }
  const name = typeof exercise.name === 'string' ? exercise.name : '';
  return resolveMuscleGroups(name).groups;
}

function setsFromExercise(exercise: Record<string, unknown>): StrengthSet[] {
  if (Array.isArray(exercise.sets) && exercise.sets.length && typeof exercise.sets[0] === 'object') {
    return (exercise.sets as Record<string, unknown>[]).flatMap((set) => {
      const reps = Number(set.reps);
      const weight = Number(set.weight_lb ?? set.weight ?? 0);
      if (!Number.isFinite(reps) || reps <= 0) return [];
      return [{ reps, weight_lb: Number.isFinite(weight) ? weight : 0, notes: typeof set.notes === 'string' ? set.notes : undefined }];
    });
  }
  const targetSets = Number(exercise.target_sets);
  const targetReps = Number(exercise.target_reps);
  const weight = Number(exercise.weight ?? 0);
  const done = Array.isArray(exercise.done) ? exercise.done.filter(Boolean).length : targetSets;
  if (Number.isFinite(targetSets) && targetSets > 0 && Number.isFinite(targetReps) && targetReps > 0) {
    const count = Number.isFinite(done) && done > 0 ? done : 0;
    return Array.from({ length: count }, () => ({
      reps: targetReps,
      weight_lb: Number.isFinite(weight) ? weight : 0,
    }));
  }
  return [];
}

/**
 * Weekly volume per muscle group. Primary groups count fully; secondary groups
 * count at 0.5 sets, reps, and tonnage. Tonnage is reps × weight_lb.
 */
export function weeklyMuscleVolume(
  sessions: { exercises?: unknown }[],
): WeeklyMuscleVolume {
  const volume = emptyVolume();
  for (const session of sessions) {
    if (!Array.isArray(session.exercises)) continue;
    for (const raw of session.exercises) {
      if (!raw || typeof raw !== 'object') continue;
      const exercise = raw as Record<string, unknown>;
      const sets = setsFromExercise(exercise);
      if (!sets.length) continue;
      const groups = asResolvedGroups(exercise);
      const setCount = sets.length;
      const reps = sets.reduce((sum, set) => sum + set.reps, 0);
      const tonnage = sets.reduce((sum, set) => sum + set.reps * set.weight_lb, 0);
      for (const { group, role } of groups) {
        addVolume(volume[group], setCount, reps, tonnage, role === 'primary' ? 1 : 0.5);
      }
    }
  }
  return volume;
}
