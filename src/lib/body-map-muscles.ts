/**
 * The ONE place that maps the repo's exercise muscle tags to the 14 body-map muscle keys, and that turns sets per
 * muscle into the four heat levels the <BodyMap> draws.
 *
 * Why a separate file next to exercise-metadata.ts: exercise rows carry free-form tags (`primary_muscle`,
 * `primary_muscles`, `secondary_muscles`; the catalog uses values like "front delts", "mid back", "hip flexors" and
 * comma lists such as "chest, triceps"). Several screens list muscle names from their own string tables (picker filter,
 * custom exercise, stretch info). Those tables are labels; THIS file is the only mapping to the drawable keys, so a new
 * tag is added once and every body-map surface agrees. Pure and deterministic: no clock, no I/O.
 */

export const BODY_MAP_MUSCLE_KEYS = [
  "chest",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "back",
  "traps",
  "lowerback",
  "glutes",
  "quads",
  "hamstrings",
  "calves",
] as const;

export type BodyMapMuscleKey = (typeof BODY_MAP_MUSCLE_KEYS)[number];

/** Plain-words labels shown on tags and read by screen readers. */
export const BODY_MAP_MUSCLE_LABELS: Readonly<Record<BodyMapMuscleKey, string>> = {
  chest: "Chest",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  back: "Back",
  traps: "Traps",
  lowerback: "Lower back",
  glutes: "Glutes",
  quads: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
};

export type BodyMapSideKey = "front" | "back";

/** Which figure each muscle is drawn on (matches the generated path data; a unit test pins the two together). */
export const BODY_MAP_MUSCLE_SIDES: Readonly<Record<BodyMapMuscleKey, readonly BodyMapSideKey[]>> = {
  chest: ["front"],
  shoulders: ["front", "back"],
  biceps: ["front"],
  triceps: ["back"],
  forearms: ["front", "back"],
  abs: ["front"],
  obliques: ["front"],
  back: ["back"],
  traps: ["front", "back"],
  lowerback: ["back"],
  glutes: ["back"],
  quads: ["front"],
  hamstrings: ["back"],
  calves: ["front", "back"],
};

/**
 * Normalized tag -> body-map keys. Tags with no drawable muscle ("cardio", "recovery", "full body") map to nothing, so
 * they are simply absent from the figure instead of lighting a wrong region.
 *
 * Judgment calls (no region of their own on the model): "hips" and "abductors" read as glutes, "hip flexors" and
 * "adductors" as quads (the upper and inner thigh sit in the quads region), "core" as abs.
 */
const TAG_TO_KEYS: Readonly<Record<string, readonly BodyMapMuscleKey[]>> = {
  chest: ["chest"],
  pecs: ["chest"],
  pectorals: ["chest"],
  shoulders: ["shoulders"],
  shoulder: ["shoulders"],
  delts: ["shoulders"],
  deltoids: ["shoulders"],
  "front delts": ["shoulders"],
  "side delts": ["shoulders"],
  "rear delts": ["shoulders"],
  "front delt": ["shoulders"],
  "side delt": ["shoulders"],
  "rear delt": ["shoulders"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearms"],
  forearm: ["forearms"],
  grip: ["forearms"],
  abs: ["abs"],
  abdominals: ["abs"],
  core: ["abs"],
  obliques: ["obliques"],
  back: ["back"],
  lats: ["back"],
  "upper back": ["back"],
  "mid back": ["back"],
  "middle back": ["back"],
  rhomboids: ["back"],
  traps: ["traps"],
  trapezius: ["traps"],
  "upper traps": ["traps"],
  "lower traps": ["traps"],
  "lower back": ["lowerback"],
  lowerback: ["lowerback"],
  "erector spinae": ["lowerback"],
  glutes: ["glutes"],
  hips: ["glutes"],
  abductors: ["glutes"],
  quads: ["quads"],
  quadriceps: ["quads"],
  "hip flexors": ["quads"],
  adductors: ["quads"],
  hamstrings: ["hamstrings"],
  calves: ["calves"],
  calf: ["calves"],
  soleus: ["calves"],
  gastrocnemius: ["calves"],
};

function normalizeTag(value: string) {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function splitTags(value: string[] | string | null | undefined): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return items.flatMap((item) => (typeof item === "string" ? item.split(",") : [])).map(normalizeTag).filter(Boolean);
}

/** Body-map keys for ONE tag or a comma list ("chest, triceps"). Unknown and non-muscle tags give []. */
export function mapMuscleTagToBodyMapKeys(tag: string | null | undefined): BodyMapMuscleKey[] {
  return dedupe(splitTags(tag).flatMap((item) => TAG_TO_KEYS[item] ?? []));
}

function dedupe<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

export type ExerciseMuscleTagInput = {
  primary_muscle?: string | null;
  primary_muscles?: string[] | null;
  secondary_muscles?: string[] | null;
};

export type ExerciseBodyMapMuscles = {
  /** The first muscle: the one the exercise is mostly about. Null when no tag maps to a drawable muscle. */
  main: BodyMapMuscleKey | null;
  /** Every other muscle, in tag order, without repeats. */
  others: BodyMapMuscleKey[];
  /** main first, then others. */
  ordered: BodyMapMuscleKey[];
};

/**
 * Resolves an exercise row's tags to ordered body-map keys. Primary tags come first (the `primary_muscles` list, then the
 * `primary_muscle` text), then `secondary_muscles`; a muscle listed twice keeps its first place.
 */
export function resolveExerciseBodyMapMuscles(exercise: ExerciseMuscleTagInput | null | undefined): ExerciseBodyMapMuscles {
  const ordered = dedupe([
    ...splitTags(exercise?.primary_muscles).flatMap((tag) => TAG_TO_KEYS[tag] ?? []),
    ...splitTags(exercise?.primary_muscle).flatMap((tag) => TAG_TO_KEYS[tag] ?? []),
    ...splitTags(exercise?.secondary_muscles).flatMap((tag) => TAG_TO_KEYS[tag] ?? []),
  ]);
  return { main: ordered[0] ?? null, others: ordered.slice(1), ordered };
}

/** The figure to show first: the side holding most of the muscles; a tie goes to the side that holds the first muscle, then front. */
export function pickBodyMapSide(muscles: readonly BodyMapMuscleKey[]): BodyMapSideKey {
  let front = 0;
  let back = 0;
  for (const key of muscles) {
    if (BODY_MAP_MUSCLE_SIDES[key].includes("front")) front += 1;
    if (BODY_MAP_MUSCLE_SIDES[key].includes("back")) back += 1;
  }
  if (front !== back) return back > front ? "back" : "front";
  const first = muscles[0];
  if (first && !BODY_MAP_MUSCLE_SIDES[first].includes("front")) return "back";
  return "front";
}

// ---------------------------------------------------------------------------------------------------------------------
// Heat: sets per muscle in a window, bucketed into four levels by share of the busiest muscle.
// ---------------------------------------------------------------------------------------------------------------------

export type BodyMapHeatLevel = 1 | 2 | 3 | 4;
export type BodyMapHeat = Partial<Record<BodyMapMuscleKey, BodyMapHeatLevel>>;

export type MuscleHeatEntry = {
  /** Ordered keys; the first is the main muscle (1 per set), every other counts 1/2 per set. */
  muscles: readonly BodyMapMuscleKey[];
  /** Work sets done on that exercise. Zero, negative and non-finite counts are ignored. */
  sets: number;
  /** When the sets were done. Only read when a window is given. */
  at?: string | number | Date | null;
};

export type MuscleHeatWindow = {
  /** The end of the window (inclusive). Passed in, never read from the clock, so results are repeatable. */
  now: string | number | Date;
  /** The window length in days; sets older than this are left out. */
  days: number;
};

export const MAIN_MUSCLE_SET_WEIGHT = 1;
export const OTHER_MUSCLE_SET_WEIGHT = 0.5;

function toTime(value: string | number | Date | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const time = value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** Weighted sets per muscle: main 1 per set, others 1/2. With a window, an entry with no usable `at` is left out. */
export function computeMuscleSetLoad(
  entries: readonly MuscleHeatEntry[],
  window?: MuscleHeatWindow,
): Partial<Record<BodyMapMuscleKey, number>> {
  const end = window ? toTime(window.now) : null;
  const start = end !== null && window ? end - window.days * 86_400_000 : null;
  const load: Partial<Record<BodyMapMuscleKey, number>> = {};

  for (const entry of entries) {
    if (!Number.isFinite(entry.sets) || entry.sets <= 0) continue;
    if (window) {
      const at = toTime(entry.at);
      if (at === null || end === null || start === null || at > end || at <= start) continue;
    }
    dedupe(entry.muscles).forEach((key, index) => {
      load[key] = (load[key] ?? 0) + entry.sets * (index === 0 ? MAIN_MUSCLE_SET_WEIGHT : OTHER_MUSCLE_SET_WEIGHT);
    });
  }
  return load;
}

/** Four levels by share of the busiest muscle: up to 25% is 1, up to 50% is 2, up to 75% is 3, above is 4. Zero load is absent. */
export function bucketMuscleLoad(load: Partial<Record<BodyMapMuscleKey, number>>): BodyMapHeat {
  const values = Object.values(load).filter((value): value is number => typeof value === "number" && value > 0);
  const max = Math.max(0, ...values);
  const heat: BodyMapHeat = {};
  if (max <= 0) return heat;
  for (const key of BODY_MAP_MUSCLE_KEYS) {
    const value = load[key];
    if (typeof value !== "number" || value <= 0) continue;
    // The small epsilon keeps an exact boundary (share 0.5 -> level 2) from slipping up on float noise.
    heat[key] = Math.min(4, Math.max(1, Math.ceil((value / max) * 4 - 1e-9))) as BodyMapHeatLevel;
  }
  return heat;
}

/** Sets per muscle in a window to heat levels, in one call. */
export function computeMuscleHeat(entries: readonly MuscleHeatEntry[], window?: MuscleHeatWindow): BodyMapHeat {
  return bucketMuscleLoad(computeMuscleSetLoad(entries, window));
}

// ---------------------------------------------------------------------------------------------------------------------
// Draw states, shared by every <BodyMap> surface.
// ---------------------------------------------------------------------------------------------------------------------

export type BodyMapMuscleState = "idle" | "on" | `heat${BodyMapHeatLevel}`;
export type BodyMapMuscleStates = Partial<Record<BodyMapMuscleKey, BodyMapMuscleState>>;

/** Lights the given muscles (`on`); everything else stays idle. */
export function bodyMapStatesFromMuscles(muscles: readonly BodyMapMuscleKey[]): BodyMapMuscleStates {
  const states: BodyMapMuscleStates = {};
  for (const key of muscles) states[key] = "on";
  return states;
}

/** Heat levels as draw states (`heat1` to `heat4`). */
export function bodyMapStatesFromHeat(heat: BodyMapHeat): BodyMapMuscleStates {
  const states: BodyMapMuscleStates = {};
  for (const key of BODY_MAP_MUSCLE_KEYS) {
    const level = heat[key];
    if (level) states[key] = `heat${level}`;
  }
  return states;
}
