import assert from "node:assert/strict";
import test from "node:test";
import { compileCuratedWorkoutGeneration } from "./api-contract.ts";
import {
  buildCuratedRoutineSchedule,
  describeCuratedWeeklyLayout,
  generateCuratedWorkoutPlan,
  listCuratedWeeklyLayouts,
  type CuratedWeeklyLayout,
  type CuratedWorkoutPlan,
} from "./engine.ts";
import { createCuratedParityFixture, deriveCuratedEngineData } from "./questionnaire.ts";
import {
  applyCuratedLayoutChoice,
  countCompleteStages,
  getBuildPercent,
  getBuildStages,
  getCuratedPlanLayoutLabel,
  getRevealDayCards,
  getRevealFoodNotes,
  getRevealLayoutChoices,
  getRevealReasons,
  getRevealWeekDots,
  nextShownStageCount,
} from "./reveal.ts";
import { clearSafetyResponses } from "./test-fixtures.ts";
import type { CuratedIntakeResponses, CuratedOnboardingData } from "./types.ts";

function intake(overrides: Partial<CuratedOnboardingData> = {}): CuratedOnboardingData {
  return {
    intakeResponses: clearSafetyResponses(),
    trainingGoal: "build-muscle",
    experience: "intermediate",
    daysPerWeek: 4,
    sessionLengthMinutes: 45,
    equipment: ["full-gym"],
    preferredStyle: null,
    cardioPreference: "balanced",
    limitations: "",
    exerciseLikes: [],
    exerciseDislikes: [],
    targetAreas: [],
    ...overrides,
  };
}

function planFor(daysPerWeek: number): CuratedWorkoutPlan {
  return generateCuratedWorkoutPlan(intake({ daysPerWeek }));
}

/** A complete, valid questionnaire as the server sees it (answers only), for a given day count. */
function answersFor(daysPerWeek: number, extra: CuratedIntakeResponses = {}): CuratedIntakeResponses {
  return {
    ...createCuratedParityFixture("limitations"),
    warningSymptoms: ["none"],
    trainingDaysPerWeek: String(daysPerWeek),
    ...extra,
  };
}

// -- Building: the ring is driven by real state ----------------------------------------------------------------

test("before the planner answers only the saved-answers stage is complete, so the ring cannot run ahead", () => {
  const stages = getBuildStages({ status: "queued", plan: null });
  assert.equal(stages.length, 6);
  assert.deepEqual(stages.map((stage) => stage.complete), [true, false, false, false, false, false]);
  assert.equal(countCompleteStages(stages), 1);
  assert.equal(getBuildPercent(countCompleteStages(stages), stages.length), 17);
});

test("once the planner's plan is in hand the stages complete, and the last one waits for the ready status", () => {
  const plan = planFor(4);
  const working = getBuildStages({ status: "queued", plan });
  assert.equal(countCompleteStages(working), 5);
  const ready = getBuildStages({ status: "ready", plan });
  assert.equal(countCompleteStages(ready), 6);
  assert.equal(getBuildPercent(6, 6), 100);
  // Completed labels carry the planner's real numbers, not made-up ones.
  assert.equal(ready[2]!.done, "Chose a 4-day weekly layout");
  const distinct = new Set(plan.days.flatMap((day) => day.exercises.map((exercise) => exercise.slug))).size;
  assert.equal(ready[3]!.done, `Matched ${distinct} exercises to your equipment`);
});

test("stages only count in order, even if a later flag were true", () => {
  const stages = getBuildStages({ status: "ready", plan: planFor(3) });
  stages[1]!.complete = false;
  assert.equal(countCompleteStages(stages), 1);
});

test("the shown stage count steps one at a time toward the real count and never past it", () => {
  let shown = 0;
  const seen: number[] = [];
  while (shown < 6) {
    shown = nextShownStageCount(shown, 6, false);
    seen.push(shown);
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6]);
  assert.equal(nextShownStageCount(5, 3, false), 3, "never shows more than is really done");
  assert.equal(nextShownStageCount(1, 1, false), 1);
});

test("reduced motion shows the real count at once, with no stepping", () => {
  assert.equal(nextShownStageCount(0, 6, true), 6);
  assert.equal(nextShownStageCount(2, 5, true), 5);
});

test("percent is clamped to 0-100", () => {
  assert.equal(getBuildPercent(-2, 6), 0);
  assert.equal(getBuildPercent(9, 6), 100);
  assert.equal(getBuildPercent(3, 6), 50);
  assert.equal(getBuildPercent(1, 0), 0);
});

// -- Reveal: everything comes from the planner's plan ---------------------------------------------------------

test("week dots are the same seven-day schedule the created routine uses, Monday first", () => {
  for (const days of [1, 2, 3, 4, 5, 6, 7]) {
    const plan = planFor(days);
    const dots = getRevealWeekDots(plan);
    const schedule = buildCuratedRoutineSchedule(plan);
    assert.equal(dots.length, 7);
    assert.equal(dots[0]!.weekday, "Monday");
    assert.equal(dots[6]!.weekday, "Sunday");
    assert.deepEqual(dots.map((dot) => dot.dayName), schedule.map((entry) => entry.planDay?.name ?? null));
    assert.equal(dots.filter((dot) => dot.dayName).length, plan.days.length, `${days} days`);
    for (const dot of dots) assert.equal(dot.mark === "–", dot.dayName === null);
  }
});

test("one day card per training day, in plan order, with the planner's own targets", () => {
  const plan = planFor(4);
  const cards = getRevealDayCards(plan);
  assert.equal(cards.length, plan.days.length);
  assert.deepEqual(cards.map((card) => card.name), plan.days.map((day) => day.name));
  cards.forEach((card, index) => {
    const day = plan.days[index]!;
    assert.equal(card.exerciseCount, day.exercises.length);
    assert.deepEqual(card.exercises.map((exercise) => exercise.name), day.exercises.map((exercise) => exercise.name));
    assert.match(card.summary, /^\d+ exercises?$/);
    for (const exercise of card.exercises) assert.match(exercise.target, /^\d+x(\d+-\d+| ?\d+ min)$/);
  });
  assert.equal(cards[0]!.weekday, "Monday");
});

test("why this plan is the planner's rationale, unchanged", () => {
  const plan = planFor(3);
  assert.deepEqual(getRevealReasons(plan), plan.rationale);
  assert.ok(getRevealReasons(plan).length >= 3);
});

test("planner rationale never says split (plain words, handoff section 4.6)", () => {
  for (const style of ["push-pull-legs", "upper-lower", "full-body"] as const) {
    for (const days of [2, 3, 4]) {
      const plan = generateCuratedWorkoutPlan(intake({ daysPerWeek: days, preferredStyle: style }));
      for (const line of getRevealReasons(plan)) assert.doesNotMatch(line, /\bsplit\b|1RM|back-off|to failure|calibration/i, line);
    }
  }
});

// -- Food notes -------------------------------------------------------------------------------------------------

test("food notes appear only when food answers were given and nutrition help was not declined", () => {
  assert.equal(getRevealFoodNotes({}), null);
  assert.equal(getRevealFoodNotes({ nutritionDirection: "bulk", nutritionHelp: ["none"] }), null);
  const notes = getRevealFoodNotes({ nutritionDirection: "cut", nutritionHelp: ["protein", "meals", "grocery"] });
  assert.ok(notes);
  assert.equal(notes.length, 3);
  assert.match(notes[1]!, /vegetables/i);
});

test("a direction with no specific help still gets one general line", () => {
  const notes = getRevealFoodNotes({ nutritionDirection: "habits", nutritionHelp: [] });
  assert.deepEqual(notes, ["Regular meals and enough water beat any perfect plan."]);
  assert.equal(getRevealFoodNotes({ nutritionDirection: "made-up", nutritionHelp: [] }), null);
});

test("food notes give no calorie or protein numbers and no medical advice", () => {
  for (const direction of ["bulk", "cut", "recomp", "habits"]) {
    const notes = getRevealFoodNotes({
      nutritionDirection: direction,
      nutritionHelp: ["protein", "meals", "lean-bulk", "fat-loss", "grocery", "habits"],
    });
    assert.ok(notes);
    for (const line of notes) {
      assert.doesNotMatch(line, /\d/, line);
      assert.doesNotMatch(line, /diagnos|treat|cure|medical|disease/i, line);
    }
  }
});

// -- Weekly layout choices ---------------------------------------------------------------------------------------

test("the planner can build a different weekly layout only at 2 and 3 days", () => {
  assert.deepEqual(listCuratedWeeklyLayouts(2), ["full-body", "upper-lower"]);
  assert.deepEqual(listCuratedWeeklyLayouts(3), ["full-body", "push-pull-legs"]);
  for (const days of [1, 4, 5, 6, 7]) {
    assert.equal(getRevealLayoutChoices(planFor(days)).length, 0, `${days} days has nothing to choose between`);
  }
  assert.deepEqual(getRevealLayoutChoices(planFor(3)), ["full-body", "push-pull-legs"]);
});

test("the layout label describes the routine that is shown", () => {
  assert.equal(getCuratedPlanLayoutLabel(generateCuratedWorkoutPlan(intake({ daysPerWeek: 3, preferredStyle: "push-pull-legs" }))), "Push/pull/legs");
  assert.equal(getCuratedPlanLayoutLabel(generateCuratedWorkoutPlan(intake({ daysPerWeek: 2, preferredStyle: "upper-lower" }))), "Upper/lower");
  assert.equal(getCuratedPlanLayoutLabel(planFor(3)), "Full body");
  assert.equal(getCuratedPlanLayoutLabel(planFor(4)), "Upper/lower");
  assert.equal(getCuratedPlanLayoutLabel(planFor(5)), "Mixed");
  assert.equal(describeCuratedWeeklyLayout([]), null);
});

test("every layout chip the screen offers really produces that layout through the server path", () => {
  // The server rebuilds the engine input from the answers alone (api-contract parseCuratedOnboardingPayload), so a chip
  // must work by changing an answer. This fails if the questionnaire stops feeding `planStyle` into the planner.
  for (const days of [2, 3]) {
    const responses = answersFor(days);
    const base: CuratedOnboardingData = { ...deriveCuratedEngineData(responses), intakeResponses: responses };
    for (const layout of listCuratedWeeklyLayouts(days)) {
      const chosen = applyCuratedLayoutChoice(base, layout);
      const outcome = compileCuratedWorkoutGeneration({ onboarding: chosen, signals: null });
      assert.equal(outcome.status, "ready", `${days} days, ${layout}`);
      if (outcome.status !== "ready") continue;
      assert.equal(describeCuratedWeeklyLayout(outcome.plan.days), layout, `${days} days, ${layout}`);
      assert.equal(outcome.plan.daysPerWeek, days);
    }
  }
});

test("choosing my best pick leaves the answers untouched, and a chip changes only the style answer", () => {
  const responses = answersFor(3);
  const base: CuratedOnboardingData = { ...deriveCuratedEngineData(responses), intakeResponses: responses };
  assert.equal(applyCuratedLayoutChoice(base, null), base);
  const chosen = applyCuratedLayoutChoice(base, "push-pull-legs" satisfies CuratedWeeklyLayout);
  const { planStyle: _before, ...restBefore } = base.intakeResponses;
  const { planStyle, ...restAfter } = chosen.intakeResponses;
  assert.equal(planStyle, "muscle-focused");
  assert.deepEqual(restAfter, restBefore);
  assert.equal(base.intakeResponses.planStyle, responses.planStyle, "the saved answers are not mutated");
});
