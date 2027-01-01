import {
  buildCuratedRoutineSchedule,
  describeCuratedWeeklyLayout,
  formatCuratedExerciseTarget,
  listCuratedWeeklyLayouts,
  type CuratedPlanDay,
  type CuratedWeeklyLayout,
  type CuratedWorkoutPlan,
} from "./engine.ts";
import { deriveCuratedEngineData } from "./questionnaire.ts";
import type { CuratedGenerationStatus, CuratedIntakeResponses, CuratedOnboardingData } from "./types.ts";

/**
 * Pure model behind the building and reveal screens (version 6, handoff section 3.3). Everything here is derived from
 * the planner's own output (`CuratedWorkoutPlan`) and the saved answers; nothing is invented for display, so what the
 * member sees is what "Start with this plan" creates.
 */

// ---------------------------------------------------------------------------------------------------------------
// Building: the stage list behind the ring.
// ---------------------------------------------------------------------------------------------------------------

export type BuildStageId = "saved" | "checked" | "layout" | "exercises" | "targets" | "week";

export type BuildStage = {
  id: BuildStageId;
  /** Present tense, shown as the live line while this stage is the current one. */
  doing: string;
  /** Past tense, shown in the check list once the stage is complete. */
  done: string;
  /** True only when the app really has what the stage stands for. */
  complete: boolean;
};

function countDistinctExercises(plan: CuratedWorkoutPlan) {
  return new Set(plan.days.flatMap((day) => day.exercises.map((exercise) => exercise.slug))).size;
}

export const CURATED_LAYOUT_LABELS: Record<CuratedWeeklyLayout, string> = {
  "full-body": "Full body",
  "upper-lower": "Upper/lower",
  "push-pull-legs": "Push/pull/legs",
};

export function getCuratedPlanLayoutLabel(plan: CuratedWorkoutPlan) {
  const layout = describeCuratedWeeklyLayout(plan.days);
  return layout ? CURATED_LAYOUT_LABELS[layout] : "Mixed";
}

/**
 * The check list for the building screen. `complete` comes from state the app really holds: the setup is saved when
 * this page opens, the answers are checked once the planner has answered, and the rest is done when the planner's
 * plan is in hand. Until the plan arrives only the first stage is complete, so the ring never runs ahead of the work.
 */
export function getBuildStages(args: { status: CuratedGenerationStatus; plan: CuratedWorkoutPlan | null }): BuildStage[] {
  const { status, plan } = args;
  const hasPlan = plan !== null;
  return [
    { id: "saved", doing: "Saving your answers", done: "Answers saved", complete: true },
    { id: "checked", doing: "Checking your answers", done: "Answers checked", complete: hasPlan },
    {
      id: "layout",
      doing: "Choosing your weekly layout",
      done: hasPlan ? `Chose a ${plan.daysPerWeek}-day weekly layout` : "Chose your weekly layout",
      complete: hasPlan,
    },
    {
      id: "exercises",
      doing: "Matching exercises to your equipment",
      done: hasPlan ? `Matched ${countDistinctExercises(plan)} exercises to your equipment` : "Matched exercises to your equipment",
      complete: hasPlan,
    },
    { id: "targets", doing: "Setting your sets and reps", done: "Set your sets and reps", complete: hasPlan },
    { id: "week", doing: "Laying out your week", done: "Laid out your week", complete: hasPlan && status === "ready" },
  ];
}

/** How many stages are really complete, counted in order (a later stage never counts before an earlier one). */
export function countCompleteStages(stages: readonly BuildStage[]) {
  let count = 0;
  for (const stage of stages) {
    if (!stage.complete) break;
    count += 1;
  }
  return count;
}

/**
 * The stage count the screen shows. It moves one stage per tick toward the real count and never past it, so the
 * check list pops item by item even when the planner answers at once. With reduced motion it jumps straight there.
 */
export function nextShownStageCount(shown: number, real: number, reducedMotion: boolean) {
  if (reducedMotion) return real;
  if (shown >= real) return real;
  return shown + 1;
}

export function getBuildPercent(shown: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((Math.min(Math.max(shown, 0), total) / total) * 100);
}

// ---------------------------------------------------------------------------------------------------------------
// Reveal: week dots, day cards, reasons, food notes, layout choices.
// ---------------------------------------------------------------------------------------------------------------

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type RevealWeekDot = {
  /** Single letter under the dot. */
  letter: string;
  weekday: (typeof WEEKDAY_NAMES)[number];
  /** Null on a rest day. */
  dayName: string | null;
  /** Two-letter mark inside a training-day dot; "–" on a rest day. */
  mark: string;
};

function dayMark(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase())
    .join("")
    .slice(0, 2);
}

/** The seven dots come from the same schedule "Start with this plan" saves (Monday first), not a parallel layout. */
export function getRevealWeekDots(plan: CuratedWorkoutPlan): RevealWeekDot[] {
  return buildCuratedRoutineSchedule(plan).map((entry, index) => {
    const weekday = WEEKDAY_NAMES[index]!;
    return {
      letter: weekday[0]!,
      weekday,
      dayName: entry.planDay?.name ?? null,
      mark: entry.planDay ? dayMark(entry.planDay.name) : "–",
    };
  });
}

export type RevealDayCard = {
  name: string;
  weekday: (typeof WEEKDAY_NAMES)[number];
  exerciseCount: number;
  summary: string;
  exercises: Array<{ slug: string; name: string; target: string }>;
};

function summarizeDay(day: CuratedPlanDay) {
  const count = day.exercises.length;
  return `${count} ${count === 1 ? "exercise" : "exercises"}`;
}

export function getRevealDayCards(plan: CuratedWorkoutPlan): RevealDayCard[] {
  return buildCuratedRoutineSchedule(plan).flatMap((entry, index) =>
    entry.planDay
      ? [
          {
            name: entry.planDay.name,
            weekday: WEEKDAY_NAMES[index]!,
            exerciseCount: entry.planDay.exercises.length,
            summary: summarizeDay(entry.planDay),
            exercises: entry.planDay.exercises.map((exercise) => ({
              slug: exercise.slug,
              name: exercise.name,
              target: formatCuratedExerciseTarget(exercise),
            })),
          },
        ]
      : [],
  );
}

/** "Why this plan": the planner's own rationale lines, untouched. */
export function getRevealReasons(plan: CuratedWorkoutPlan): string[] {
  return plan.rationale.filter((line) => line.trim().length > 0);
}

// -- Food notes -------------------------------------------------------------------------------------------------

function stringAnswer(responses: CuratedIntakeResponses, key: string) {
  const value = responses[key];
  return typeof value === "string" ? value.trim() : "";
}

function listAnswer(responses: CuratedIntakeResponses, key: string) {
  const value = responses[key];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

const DIRECTION_LINES: Record<string, string> = {
  bulk: "Eat a little more than you burn, most days, and let your weights climb.",
  cut: "Eat a little less than you burn, and keep protein at every meal.",
  recomp: "Eat about what you burn and keep protein high while your strength builds.",
  habits: "Regular meals and enough water beat any perfect plan.",
};

const MEAL_LINES: Record<string, string> = {
  bulk: "Easy adds: a shake with milk and oats, rice bowls, a bigger breakfast.",
  cut: "Fill half your plate with vegetables and keep protein at every meal.",
};

/**
 * Short, general food notes from the nutrition answers, or null when no food answers were given or the member asked
 * for no nutrition help. Guidance only: no calorie or protein numbers, and nothing that reads as medical advice.
 */
export function getRevealFoodNotes(responses: CuratedIntakeResponses): string[] | null {
  const direction = stringAnswer(responses, "nutritionDirection");
  const help = listAnswer(responses, "nutritionHelp");
  if (!direction && help.length === 0) return null;
  if (help.includes("none")) return null;

  const lines: string[] = [];
  if (help.includes("protein")) lines.push("Protein: a palm-sized portion at every meal is a simple start.");
  if (help.includes("meals")) lines.push(MEAL_LINES[direction] ?? "Build meals around a protein, a carb and something green.");
  if (help.includes("lean-bulk")) lines.push("Small, steady additions beat big jumps: add a little food, and watch your weights.");
  if (help.includes("fat-loss")) lines.push("Keep protein up, fill up on vegetables, and keep your portions steady.");
  if (help.includes("grocery")) lines.push("Grocery tip: pick two or three proteins, a few vegetables and one or two carbs for the week.");
  if (help.includes("habits")) lines.push("Regular meals and enough water beat any perfect plan.");
  if (lines.length === 0 && DIRECTION_LINES[direction]) lines.push(DIRECTION_LINES[direction]!);
  return lines.length > 0 ? lines : null;
}

// -- Weekly layout choices --------------------------------------------------------------------------------------

/**
 * The planner picks its weekly layout from the "what style of plan" answer (`planStyle`), and the server rebuilds the
 * engine input from the answers alone. So a layout chip works by swapping that one answer, which is the only input
 * the planner reads; it does not invent a layout on the screen.
 */
export const CURATED_LAYOUT_PLAN_STYLE: Record<CuratedWeeklyLayout, string> = {
  "full-body": "simple-repeatable",
  "upper-lower": "strength-focused",
  "push-pull-legs": "muscle-focused",
};

export function applyCuratedLayoutChoice(
  data: CuratedOnboardingData,
  layout: CuratedWeeklyLayout | null,
): CuratedOnboardingData {
  if (layout === null) return data;
  const intakeResponses: CuratedIntakeResponses = { ...data.intakeResponses, planStyle: CURATED_LAYOUT_PLAN_STYLE[layout] };
  return { ...data, ...deriveCuratedEngineData(intakeResponses, data), intakeResponses };
}

/** Layouts the planner can build for this plan's day count; empty when there is nothing to choose between. */
export function getRevealLayoutChoices(plan: CuratedWorkoutPlan): CuratedWeeklyLayout[] {
  const layouts = listCuratedWeeklyLayouts(plan.daysPerWeek);
  return layouts.length > 1 ? layouts : [];
}
