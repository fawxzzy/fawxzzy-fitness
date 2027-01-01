// Done screen (v6 PR 10, handoff 3.6): every number, line and list the screen shows, built as plain functions so the
// words can be tested without rendering. The screen reads only what the session screen already holds (the live sets and
// the plan for each exercise) plus three things the server sends once: last time's weight lifted on this day, the
// best estimated max per exercise before today, and the saved note.
//
// Plain words: never "volume", "1RM", "back-off" or "to failure". Weight lifted, best estimated max, vs last time.
import {
  BODY_MAP_MUSCLE_KEYS,
  BODY_MAP_MUSCLE_LABELS,
  computeMuscleSetLoad,
  pickBodyMapSide,
  resolveExerciseBodyMapMuscles,
  type BodyMapMuscleKey,
  type BodyMapSideKey,
  type ExerciseMuscleTagInput,
} from "@/lib/body-map-muscles";
import { buildNextTimeLine, formatRuleWeight, type NextTimeLine, type RuleWeightUnit } from "@/lib/progression-rule-words";
import type { ProgressionStepPolicy } from "@/lib/progression-step-policy";
import type { StretchReferenceSummary } from "@/lib/stretch-library-types";

export type DoneSet = { weight: number | null; reps: number | null; isWarmup?: boolean };

/** One exercise of the finished workout: what was logged and what the plan said. */
export type DoneExercise = {
  sessionExerciseId: string;
  exerciseId: string;
  routineDayExerciseId: string | null;
  name: string;
  isSkipped: boolean;
  muscle: ExerciseMuscleTagInput;
  sets: DoneSet[];
  planWeight: number | null;
  plannedSets: number | null;
  goalReps: number | null;
  step: ProgressionStepPolicy | null;
};

/** What the server sends once for the done screen. Every field can be missing (offline, first workout). */
export type DoneScreenContext = {
  /** Weight lifted in the last finished workout of the same day of the same routine, in the workout's unit. */
  previousVolume: number | null;
  /** Best estimated max per exercise before today. An exercise with no entry has no history to beat. */
  priorBests: Record<string, number>;
  note: string | null;
};

export const EMPTY_DONE_CONTEXT: DoneScreenContext = { previousVolume: null, priorBests: {}, note: null };

export function unitWord(unit: "lbs" | "kg" | string | null | undefined) {
  return unit === "kg" ? "kg" : "lb";
}

function isPositive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function workingSets(sets: readonly DoneSet[]) {
  return sets.filter((set) => !set.isWarmup);
}

/** Estimated max for one set (weight x (1 + reps / 30)), rounded. Sets past 15 reps say too little, so they are ignored. */
export function estimateMax(weight: number | null | undefined, reps: number | null | undefined): number | null {
  if (!isPositive(weight) || !isPositive(reps) || reps > 15) return null;
  return Math.round(weight * (1 + reps / 30));
}

export function bestEstimatedMax(sets: readonly DoneSet[]): number | null {
  let best: number | null = null;
  for (const set of workingSets(sets)) {
    const value = estimateMax(set.weight, set.reps);
    if (value !== null && (best === null || value > best)) best = value;
  }
  return best;
}

export function sumWeightLifted(exercises: readonly Pick<DoneExercise, "sets">[]): number {
  let total = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (isPositive(set.weight) && isPositive(set.reps)) total += set.weight * set.reps;
    }
  }
  return Math.round(total);
}

export function countLoggedSets(exercises: readonly Pick<DoneExercise, "sets" | "isSkipped">[]): number {
  return exercises.reduce((total, exercise) => total + (exercise.isSkipped ? 0 : exercise.sets.length), 0);
}

export function formatDoneDuration(seconds: number): string {
  const minutes = Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0) / 60);
  if (minutes < 1) return "Under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "Push, done." The day name as the person sees it; a bare number reads as "Day 3". */
export function buildDoneHeadline(dayName: string | null | undefined): string {
  const name = (dayName ?? "").trim();
  if (!name) return "Workout, done.";
  const label = /^\d+$/.test(name) ? `Day ${name}` : name;
  return `${label}, done.`;
}

export type DoneNumber = { id: "time" | "sets" | "weight" | "change"; value: string; label: string };

/** The four numbers: time, sets, weight lifted, and how today compares with last time on this day. */
export function buildDoneNumbers(args: {
  durationSeconds: number;
  setCount: number;
  weightLifted: number;
  unit: "lbs" | "kg" | string;
  previousVolume: number | null;
}): DoneNumber[] {
  const unit = unitWord(args.unit);
  const { weightLifted, previousVolume } = args;
  let change: DoneNumber;
  if (!isPositive(weightLifted)) {
    change = { id: "change", value: "--", label: "vs last time" };
  } else if (!isPositive(previousVolume)) {
    change = { id: "change", value: "New", label: "first time on this day" };
  } else {
    const percent = Math.round(((weightLifted - previousVolume) / previousVolume) * 100);
    change = {
      id: "change",
      value: percent === 0 ? "Same" : `${percent > 0 ? "+" : "-"}${Math.abs(percent)}%`,
      label: "vs last time",
    };
  }
  return [
    { id: "time", value: formatDoneDuration(args.durationSeconds), label: "time" },
    { id: "sets", value: String(args.setCount), label: args.setCount === 1 ? "set" : "sets" },
    { id: "weight", value: weightLifted > 0 ? weightLifted.toLocaleString("en-US") : "--", label: `${unit} lifted` },
    change,
  ];
}

export type DoneMuscles = { muscles: BodyMapMuscleKey[]; side: BodyMapSideKey; labels: string[] };

/** Muscles worked today, busiest first (main muscle 1 per set, the others 1/2). */
export function buildWorkedMuscles(exercises: readonly DoneExercise[]): DoneMuscles {
  const load = computeMuscleSetLoad(
    exercises
      .filter((exercise) => !exercise.isSkipped && exercise.sets.length > 0)
      .map((exercise) => ({ muscles: resolveExerciseBodyMapMuscles(exercise.muscle).ordered, sets: exercise.sets.length })),
  );
  const muscles = BODY_MAP_MUSCLE_KEYS
    .filter((key) => (load[key] ?? 0) > 0)
    .sort((left, right) => (load[right] ?? 0) - (load[left] ?? 0));
  return { muscles, side: pickBodyMapSide(muscles), labels: muscles.map((key) => BODY_MAP_MUSCLE_LABELS[key]) };
}

export type NewBest = { exerciseId: string; name: string; estMax: number; previous: number; gain: number; text: string };

/** Exercises where today's best estimated max beat the best before today. With no history there is nothing to beat. */
export function buildNewBests(args: {
  exercises: readonly DoneExercise[];
  priorBests: Record<string, number>;
  unit: "lbs" | "kg" | string;
}): NewBest[] {
  const unit = unitWord(args.unit);
  const bests: NewBest[] = [];
  for (const exercise of args.exercises) {
    if (exercise.isSkipped) continue;
    const previous = args.priorBests[exercise.exerciseId];
    const today = bestEstimatedMax(exercise.sets);
    if (!isPositive(previous) || today === null || today <= previous) continue;
    const gain = today - previous;
    bests.push({
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      estMax: today,
      previous,
      gain,
      text: `Best estimated max ${today} ${unit}, up ${gain} ${unit}`,
    });
  }
  return bests.sort((left, right) => right.gain - left.gain);
}

export type NextTimeRow = NextTimeLine & {
  sessionExerciseId: string;
  exerciseId: string;
  routineDayExerciseId: string | null;
  name: string;
  /** "Bench Press  175 lb" style target, null when the weight does not change. */
  targetText: string | null;
};

/** The "Next time" list: each exercise that has a weight, its new target (or "stay") and the reason, in the engine's words. */
export function buildNextTimeRows(exercises: readonly DoneExercise[], unit: "lbs" | "kg" | string): NextTimeRow[] {
  const weightUnit: RuleWeightUnit = unit === "kg" ? "kg" : "lbs";
  const rows: NextTimeRow[] = [];
  for (const exercise of exercises) {
    if (exercise.isSkipped) continue;
    const line = buildNextTimeLine({
      name: exercise.name,
      planWeight: exercise.planWeight,
      weightUnit,
      plannedSets: exercise.plannedSets,
      goalReps: exercise.goalReps,
      loggedSets: workingSets(exercise.sets).map((set) => ({ weight: set.weight, reps: set.reps })),
      step: exercise.step,
    });
    if (line.kind === "none") continue;
    rows.push({
      ...line,
      sessionExerciseId: exercise.sessionExerciseId,
      exerciseId: exercise.exerciseId,
      routineDayExerciseId: exercise.routineDayExerciseId,
      name: exercise.name,
      targetText: line.nextWeight !== null ? formatRuleWeight(line.nextWeight, weightUnit) : null,
    });
  }
  return rows;
}

/** Rows the "Update my plan with these" switch can apply: the weight goes up and the exercise is part of the plan. */
export function applicableNextTimeRows(rows: readonly NextTimeRow[]) {
  return rows.filter((row) => row.kind === "up" && row.nextWeight !== null && row.routineDayExerciseId !== null);
}

const COOLDOWN_KEYWORDS: Record<BodyMapMuscleKey, readonly string[]> = {
  chest: ["chest", "front shoulder"],
  shoulders: ["shoulders", "rear shoulder", "rotator cuff"],
  biceps: ["biceps", "forearm flexors", "chest"],
  triceps: ["triceps"],
  forearms: ["forearm flexors", "forearm extensors", "wrists"],
  abs: ["front body", "obliques"],
  obliques: ["obliques", "side body"],
  back: ["lats", "upper back"],
  traps: ["upper traps", "neck"],
  lowerback: ["low back", "quadratus lumborum"],
  glutes: ["glutes", "piriformis", "hip rotators"],
  quads: ["quads", "front thigh", "hip flexors"],
  hamstrings: ["hamstrings"],
  calves: ["calves", "soleus", "achilles"],
};

export type CooldownStretch = { id: string; name: string; hold: string; muscleLabel: string };

/** Up to three stretches for the muscles worked, busiest muscle first, no stretch twice. */
export function pickCooldownStretches(
  muscles: readonly BodyMapMuscleKey[],
  stretches: readonly StretchReferenceSummary[],
  max = 3,
): CooldownStretch[] {
  const picked: CooldownStretch[] = [];
  const used = new Set<string>();
  for (const muscle of muscles) {
    if (picked.length >= max) break;
    const keywords = COOLDOWN_KEYWORDS[muscle];
    const match = stretches.find(
      (stretch) =>
        !used.has(stretch.id) &&
        stretch.targetAreas.some((area) => keywords.some((keyword) => area.toLowerCase().includes(keyword))),
    );
    if (match) {
      used.add(match.id);
      picked.push({ id: match.id, name: match.name, hold: match.durationGuidance, muscleLabel: BODY_MAP_MUSCLE_LABELS[muscle] });
    }
  }
  return picked;
}

/** The text "Copy recap" puts on the clipboard. Summary only: no names, no account. */
export function buildRecapText(args: {
  headline: string;
  numbers: readonly DoneNumber[];
  muscleLabels: readonly string[];
  newBests: readonly NewBest[];
}): string {
  const lines = [args.headline, args.numbers.map((item) => `${item.value} ${item.label}`).join(" | ")];
  if (args.muscleLabels.length > 0) lines.push(`Worked: ${args.muscleLabels.join(", ")}`);
  for (const best of args.newBests) lines.push(`${best.name}: ${best.text}`);
  return lines.join("\n");
}

export const DONE_SHARE_NOTE = "Shares the summary only. No feeds, no followers.";

/** What the session screen holds for each exercise (a structural subset of SessionExerciseFocusItem). */
export type DoneSourceExercise = {
  id: string;
  exerciseId: string;
  name: string;
  isSkipped: boolean;
  routineDayExerciseId: string | null;
  primary_muscle?: string | null;
  quickLogTarget?: { repsMin?: number; repsMax?: number; weightMin?: number; weightMax?: number } | null;
  targetSetsMin?: number | null;
  targetSetsMax?: number | null;
  progressionStepPolicy?: ProgressionStepPolicy | null;
  initialSets: ReadonlyArray<{ weight: number | null; reps: number | null; is_warmup?: boolean | null }>;
};

/** The live list the logger keeps (queued sets included), matched to the exercises by id. */
export type DoneLiveExercise = { id?: string; isSkipped: boolean; sets?: ReadonlyArray<{ weight: number | null; reps: number | null; isWarmup?: boolean }> };

/** Joins the plan for each exercise with what was logged (live list first, the server's sets when there is no live list). */
export function toDoneExercises(items: readonly DoneSourceExercise[], live: readonly DoneLiveExercise[] | null): DoneExercise[] {
  const liveById = new Map<string, DoneLiveExercise>();
  for (const entry of live ?? []) if (entry.id) liveById.set(entry.id, entry);
  return items.map((item) => {
    const entry = liveById.get(item.id);
    const sets: DoneSet[] = entry?.sets
      ? entry.sets.map((set) => ({ weight: set.weight, reps: set.reps, isWarmup: set.isWarmup === true }))
      : item.initialSets.map((set) => ({ weight: set.weight, reps: set.reps, isWarmup: set.is_warmup === true }));
    const target = item.quickLogTarget ?? null;
    const planWeight = target ? (target.weightMax ?? target.weightMin ?? null) : null;
    return {
      sessionExerciseId: item.id,
      exerciseId: item.exerciseId,
      routineDayExerciseId: item.routineDayExerciseId,
      name: item.name,
      isSkipped: entry?.isSkipped ?? item.isSkipped,
      muscle: { primary_muscle: item.primary_muscle ?? null },
      sets,
      planWeight: isPositive(planWeight) ? planWeight : null,
      plannedSets: item.targetSetsMax ?? item.targetSetsMin ?? null,
      goalReps: target ? (target.repsMin ?? target.repsMax ?? null) : null,
      step: item.progressionStepPolicy ?? null,
    };
  });
}
