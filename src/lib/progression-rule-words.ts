// Plain words for "how weights go up" (v6 PR 9). Every sentence here is BUILT FROM the repo progression engine
// (progression-promotion.ts for the rep goal, progression-step-policy.ts for the step sizes,
// progression-qualification-window.ts for how many workouts it takes), never from the design preview's own rule, so what the
// screen says is what the app does. The engine has no per-set "Hard" or "Easy" input and never changes a weight by itself:
// a weight moves only when the person taps Promote, so these words do not claim either.
import {
  getRepPromotionTarget,
  normalizePromotionBasis,
  usesRepsForPromotion,
  usesWeightForPromotion,
} from "@/lib/progression-promotion";
import { inferProgressionStepPolicy, type ProgressionStepPolicy } from "@/lib/progression-step-policy";
import type { QualificationWindowMode } from "@/lib/progression-qualification-window";

export type RuleWeightUnit = "lbs" | "kg";

/** "lbs" shows as "lb" in sentences; "kg" stays "kg". */
export function formatRuleUnit(unit: RuleWeightUnit | null | undefined) {
  return unit === "kg" ? "kg" : "lb";
}

/** 165 -> "165", 62.5 -> "62.5", never "165.0". */
export function formatRuleNumber(value: number) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

export function formatRuleWeight(value: number, unit: RuleWeightUnit | null | undefined) {
  return `${formatRuleNumber(value)} ${formatRuleUnit(unit)}`;
}

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export type UpLineInput = {
  measurementType?: "reps" | "time" | "distance" | "time_distance" | "none" | null;
  sets?: number | null;
  repsMin?: number | null;
  repsMax?: number | null;
  weight?: number | null;
  weightUnit?: RuleWeightUnit | null;
  promotionBasis?: unknown;
  repPromotionThreshold?: unknown;
  customRepPromotionTarget?: unknown;
  /** The step the page already worked out for this exercise; when absent it is inferred from the exercise below. */
  step?: ProgressionStepPolicy | null;
  equipment?: string | null;
  movementPattern?: string | null;
  requiredQualifiedSessions?: number | null;
  qualificationMode?: QualificationWindowMode | null;
};

export type UpLine = {
  text: string;
  /** The weight the engine would move to, null when the rule is about reps. */
  nextWeight: number | null;
  /** The reps added, null when the rule is about weight. */
  nextRepsAdded: number | null;
  goalReps: number | null;
};

function resolveStep(input: UpLineInput): ProgressionStepPolicy {
  return input.step ?? inferProgressionStepPolicy({
    measurementType: input.measurementType ?? "reps",
    equipment: input.equipment ?? null,
    movementPattern: input.movementPattern ?? null,
    weightUnit: input.weightUnit ?? "lbs",
    targetWeight: input.weight ?? null,
  });
}

function describeWorkoutCount(input: UpLineInput) {
  const required = isPositive(input.requiredQualifiedSessions) ? Math.floor(input.requiredQualifiedSessions) : 1;
  if (required <= 1) {
    return "";
  }

  return input.qualificationMode === "consecutive" ? ` in ${required} workouts in a row` : ` in ${required} workouts`;
}

function resolveGoalReps(input: UpLineInput) {
  return getRepPromotionTarget({
    minReps: input.repsMin ?? input.repsMax,
    maxReps: input.repsMax ?? input.repsMin,
    thresholdType: input.repPromotionThreshold,
    customTarget: input.customRepPromotionTarget,
  });
}

/**
 * The one line shown before the first set of an exercise, e.g. "Hit 3 x 10 at 165 lb and next time is 175 lb."
 * Null when the exercise has no rule to show (time, distance, or a weight/rep target that is not set yet).
 */
export function buildUpLine(input: UpLineInput): UpLine | null {
  if ((input.measurementType ?? "reps") !== "reps") {
    return null;
  }

  const step = resolveStep(input);
  const basis = normalizePromotionBasis(input.promotionBasis);
  const goal = resolveGoalReps(input);
  const sets = isPositive(input.sets) ? Math.floor(input.sets) : null;
  const where = describeWorkoutCount(input);

  if (step.kind === "reps" && isPositive(step.defaultValue)) {
    const added = step.defaultValue;
    const hit = goal !== null ? (sets !== null ? `Hit ${sets} x ${goal}` : `Hit ${goal} reps on every set`) : "Finish every set";
    return {
      text: `${hit}${where} and next time adds ${added} ${added === 1 ? "rep" : "reps"}.`,
      nextWeight: null,
      nextRepsAdded: added,
      goalReps: goal,
    };
  }

  if (step.kind !== "load" || !isPositive(step.defaultValue) || !isPositive(input.weight)) {
    return null;
  }

  const unit = input.weightUnit ?? "lbs";
  const next = Number((input.weight + step.defaultValue).toFixed(3));
  const repsCount = usesRepsForPromotion(basis) && goal !== null;
  const hit = repsCount
    ? (sets !== null ? `Hit ${sets} x ${goal} at ${formatRuleWeight(input.weight, unit)}` : `Hit ${goal} reps on every set at ${formatRuleWeight(input.weight, unit)}`)
    : `Finish every set at ${formatRuleWeight(input.weight, unit)}`;
  if (!usesWeightForPromotion(basis)) {
    // reps_only: the engine adds reps (one rep by default) and leaves the weight alone.
    return {
      text: `${sets !== null && goal !== null ? `Hit ${sets} x ${goal}` : "Hit your reps on every set"}${where} and next time adds 1 rep.`,
      nextWeight: null,
      nextRepsAdded: 1,
      goalReps: goal,
    };
  }

  return {
    text: `${hit}${where} and next time is ${formatRuleWeight(next, unit)}.`,
    nextWeight: next,
    nextRepsAdded: null,
    goalReps: goal,
  };
}

export type RulesSheetRow = { label: string; value: string };
export type RulesSheetSection = { id: string; title: string; body: string; rows?: RulesSheetRow[] };
export type RulesSheetCopy = { title: string; intro: string; sections: RulesSheetSection[] };

const RULE_SAMPLE_EXERCISES = [
  { label: "Barbell lifts", equipment: "Barbell", movementPattern: "Squat" },
  { label: "Dumbbell lifts", equipment: "Dumbbell", movementPattern: "Press" },
  { label: "Machines", equipment: "Machine", movementPattern: "Press" },
  { label: "Cables", equipment: "Cable", movementPattern: "Pull" },
] as const;

/** The step for each kind of lift, read from the same function the app uses when it moves a weight. */
export function buildStepRows(unit: RuleWeightUnit = "lbs"): RulesSheetRow[] {
  const rows: RulesSheetRow[] = RULE_SAMPLE_EXERCISES.map((sample) => {
    const policy = inferProgressionStepPolicy({
      measurementType: "reps",
      equipment: sample.equipment,
      movementPattern: sample.movementPattern,
      weightUnit: unit,
      targetWeight: 100,
    });
    return {
      label: sample.label,
      value: isPositive(policy.defaultValue) ? `+${formatRuleNumber(policy.defaultValue)} ${formatRuleUnit(unit)}` : "Set by you",
    };
  });
  const bodyweight = inferProgressionStepPolicy({
    measurementType: "reps",
    equipment: "Bodyweight",
    movementPattern: "Push",
    weightUnit: unit,
    targetWeight: null,
  });
  rows.push({
    label: "Bodyweight moves",
    value: isPositive(bodyweight.defaultValue) ? `+${formatRuleNumber(bodyweight.defaultValue)} reps` : "Set by you",
  });
  return rows;
}

export const NEW_WORKING_WEIGHT_PERCENT = 10;

/** The copy behind "How weights go up" (Settings, the exercise sheet and the up-line all open it). */
export function buildRulesSheetCopy(options: { unit?: RuleWeightUnit } = {}): RulesSheetCopy {
  const unit = options.unit ?? "lbs";
  return {
    title: "How weights go up",
    intro: "Your weights never change on their own. You are always the one who says yes.",
    sections: [
      {
        id: "go-up",
        title: "Go up",
        body: "Hit the top of your rep range on every set at your working weight. The bar on Today fills up, and when it is full you tap Promote to move up.",
      },
      {
        id: "how-much",
        title: "How much",
        body: "Each kind of lift has its own step. Anything that is not listed goes up by the basic step. You can set your own step on any exercise in the day editor.",
        rows: buildStepRows(unit),
      },
      {
        id: "stay",
        title: "Stay",
        body: "Miss reps or skip sets and the weight stays where it is. Aim for more reps next time.",
      },
      {
        id: "more-than-planned",
        title: "Lift more than planned",
        body: `Lift ${NEW_WORKING_WEIGHT_PERCENT}% or more over your plan for a full set of reps and we ask if it should be your new working weight. Your sets and reps stay the same, and your history is never changed.`,
      },
      {
        id: "yourself",
        title: "Set it yourself",
        body: "Open an exercise and tap Change to choose any weight. You pick whether it is for today only or for every day with that exercise.",
      },
    ],
  };
}

// ---- "Next time" (data and copy for the done screen; PR 10 owns the layout) ----------------------------------------

export type NextTimeInput = {
  name: string;
  planWeight: number | null;
  weightUnit: RuleWeightUnit | null;
  plannedSets: number | null;
  goalReps: number | null;
  /** The working sets logged today (warm-ups already removed). */
  loggedSets: Array<{ weight: number | null; reps: number | null }>;
  step: ProgressionStepPolicy | null;
  /** Set when the person made today's weight their new working weight. */
  newWorkingWeight?: number | null;
  requiredQualifiedSessions?: number | null;
};

export type NextTimeLine = {
  kind: "up" | "stay" | "new-weight" | "none";
  /** The weight that will be planned next time, null when it does not change or there is no weight. */
  nextWeight: number | null;
  reason: string;
};

/** One row of the done screen's "Next time" list: the new target and why. */
export function buildNextTimeLine(input: NextTimeInput): NextTimeLine {
  const unit = input.weightUnit ?? "lbs";
  if (isPositive(input.newWorkingWeight)) {
    return {
      kind: "new-weight",
      nextWeight: input.newWorkingWeight,
      reason: `You made ${formatRuleWeight(input.newWorkingWeight, unit)} your working weight.`,
    };
  }

  if (!isPositive(input.planWeight) || input.loggedSets.length === 0) {
    return { kind: "none", nextWeight: null, reason: input.loggedSets.length === 0 ? "No sets logged." : "No weight to change." };
  }

  const stepValue = input.step?.kind === "load" && isPositive(input.step.defaultValue) ? input.step.defaultValue : null;
  const atWeight = input.loggedSets.filter((set) => isPositive(set.weight) && set.weight >= (input.planWeight as number));
  const enoughSets = input.plannedSets === null || atWeight.length >= input.plannedSets;
  const enoughReps = input.goalReps === null || atWeight.every((set) => (set.reps ?? 0) >= (input.goalReps as number));
  const required = isPositive(input.requiredQualifiedSessions) ? Math.floor(input.requiredQualifiedSessions) : 1;

  if (stepValue !== null && atWeight.length > 0 && enoughSets && enoughReps) {
    const next = Number((input.planWeight + stepValue).toFixed(3));
    if (required > 1) {
      return {
        kind: "stay",
        nextWeight: null,
        reason: `Good work at ${formatRuleWeight(input.planWeight, unit)}. It takes ${required} workouts like this to move up.`,
      };
    }
    return { kind: "up", nextWeight: next, reason: `You hit ${input.plannedSets !== null && input.goalReps !== null ? `${input.plannedSets} x ${input.goalReps}` : "your goal"}, so next time is ${formatRuleWeight(next, unit)}.` };
  }

  const best = atWeight.reduce((top, set) => Math.max(top, set.reps ?? 0), 0);
  const aim = input.goalReps !== null ? `aim for ${input.goalReps} reps on every set` : "aim for more reps";
  return {
    kind: "stay",
    nextWeight: null,
    reason: best > 0 ? `Stay at ${formatRuleWeight(input.planWeight, unit)} and ${aim}.` : `Stay at ${formatRuleWeight(input.planWeight, unit)}.`,
  };
}
