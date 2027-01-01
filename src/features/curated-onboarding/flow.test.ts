import assert from "node:assert/strict";
import test from "node:test";

import { compileCuratedWorkoutGeneration } from "./api-contract.ts";
import {
  applyFlowAnswer,
  applyFlowSafetyAcknowledgment,
  FLOW_QUESTIONS,
  flowEquipmentForLocations,
  flowSpreadDays,
  formatFlowAnswer,
  getFirstUnansweredFlowQuestion,
  getFlowProgress,
  getFlowQuestion,
  getFlowQuestionStepId,
  getFlowReviewRows,
  getNextFlowQuestion,
  getPreviousFlowQuestion,
  getVisibleFlowQuestions,
  isFlowQuestionAnswered,
  toggleFlowMulti,
  type FlowAnswer,
  type FlowContext,
} from "./flow.ts";
import { CURATED_QUESTION_IDS, deriveCuratedEngineData, removeHiddenCuratedResponses } from "./questionnaire.ts";
import { getMissingCoreQuestionIds, isCuratedOnboardingReadyForHandoff } from "./selectors.ts";
import { CURATED_CORE_QUESTION_IDS } from "./step-registry.ts";

function empty(): FlowContext {
  return { responses: {}, weightUnit: null };
}

function answer(ctx: FlowContext, id: string, value: FlowAnswer): FlowContext {
  const question = getFlowQuestion(id);
  assert.ok(question, `unknown flow question ${id}`);
  return applyFlowAnswer(question, ctx, value);
}

const CORE_ANSWERS: Array<[string, FlowAnswer]> = [
  ["goal", "build-muscle"],
  ["units", "lb"],
  ["under18", "no"],
  ["exp", "1-2-years"],
  ["days", "4"],
  ["len", "45-60"],
  ["where", ["planet-fitness"]],
  ["pain", "no"],
  ["symptoms", ["none"]],
];

function coreAnswered() {
  let ctx = empty();
  for (const [id, value] of CORE_ANSWERS) ctx = answer(ctx, id, value);
  return applyFlowSafetyAcknowledgment(ctx, true);
}

test("every flow screen writes only questionnaire ids (or the unit), and every id exists", () => {
  const known = new Set(CURATED_QUESTION_IDS);
  for (const question of FLOW_QUESTIONS) {
    for (const repoId of question.repoIds) assert.ok(known.has(repoId), `${question.id} -> ${repoId}`);
    assert.equal(typeof getFlowQuestionStepId(question), "string");
  }
  assert.equal(new Set(FLOW_QUESTIONS.map((question) => question.id)).size, FLOW_QUESTIONS.length, "flow ids are unique");
});

test("the core screens cover every core questionnaire id, so the short path can never skip a safety question", () => {
  const covered = new Set(FLOW_QUESTIONS.filter((question) => question.phase === "core").flatMap((question) => question.repoIds));
  for (const id of CURATED_CORE_QUESTION_IDS) assert.ok(covered.has(id), `core screen missing for ${id}`);
  for (const id of ["warningSymptoms", "safetyAcknowledgment", "under18", "hasPainOrLimitations"]) {
    assert.ok(covered.has(id), `${id} is on the core path`);
  }
});

test("answering the core screens makes the intake ready for the engine and the server compile step", () => {
  const ctx = coreAnswered();
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core"), null);
  assert.deepEqual(getMissingCoreQuestionIds(ctx.responses), []);

  const derived = deriveCuratedEngineData(ctx.responses);
  const data = { ...derived, intakeResponses: ctx.responses };
  assert.equal(isCuratedOnboardingReadyForHandoff(data), true);
  assert.equal(data.trainingGoal, "build-muscle");
  assert.equal(data.daysPerWeek, 4);
  assert.equal(data.sessionLengthMinutes, 60);

  const outcome = compileCuratedWorkoutGeneration({ onboarding: data, signals: null });
  assert.ok(["ready", "blocked"].includes(outcome.status), `compile outcome ${outcome.status}`);
  assert.notEqual(outcome.status, "failed");
});

test("a warning symptom without the acknowledgment keeps the short path closed", () => {
  let ctx = empty();
  for (const [id, value] of CORE_ANSWERS) ctx = answer(ctx, id, value);
  // No acknowledgment yet: the warning-signs screen is not answered and the server would refuse.
  const symptoms = getFlowQuestion("symptoms")!;
  assert.equal(isFlowQuestionAnswered(symptoms, ctx), false);
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core")?.id, "symptoms");
  assert.ok(getMissingCoreQuestionIds(ctx.responses).includes("safetyAcknowledgment"));

  const withSymptom = applyFlowSafetyAcknowledgment(answer(ctx, "symptoms", ["chest-pain"]), true);
  const data = { ...deriveCuratedEngineData(withSymptom.responses), intakeResponses: withSymptom.responses };
  const outcome = compileCuratedWorkoutGeneration({ onboarding: data, signals: null });
  // Any symptom keeps the plan blocked until a professional clears it: the flow never offers a bypass.
  assert.equal(outcome.status, "blocked");
});

test("each missing core safety answer fails the server compile (same-class sweep over the short path)", () => {
  const base = coreAnswered();
  for (const id of ["warningSymptoms", "safetyAcknowledgment", "under18", "hasPainOrLimitations", "trainingDaysPerWeek", "workoutLength"]) {
    const responses = { ...base.responses };
    delete responses[id];
    const outcome = compileCuratedWorkoutGeneration({
      onboarding: { ...deriveCuratedEngineData(responses), intakeResponses: responses },
      signals: null,
    });
    assert.equal(outcome.status, "failed", id);
  }
});

test("pain yes adds the joints screen; the joints are stored as labels and read back", () => {
  let ctx = coreAnswered();
  assert.equal(getVisibleFlowQuestions(ctx, "core").some((question) => question.id === "joints"), false);

  ctx = answer(ctx, "pain", "yes");
  assert.equal(getVisibleFlowQuestions(ctx, "core").some((question) => question.id === "joints"), true);
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core")?.id, "joints");

  ctx = answer(ctx, "joints", ["knee", "lowerback"]);
  assert.equal(ctx.responses.painDetails, "Lower back, Knee");
  assert.deepEqual(getFlowQuestion("joints")!.read(ctx), ["lowerback", "knee"]);
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core"), null);

  // Back to "no": the joints answer does not linger.
  ctx = answer(ctx, "pain", "no");
  assert.equal("painDetails" in ctx.responses, false);
});

test("under 18 adds the guardian screen and switching back removes it", () => {
  let ctx = answer(coreAnswered(), "under18", "yes");
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core")?.id, "guardian");
  ctx = answer(ctx, "guardian", "yes");
  assert.equal(ctx.responses.guardianPermission, "yes");
  ctx = answer(ctx, "under18", "no");
  assert.equal("guardianPermission" in ctx.responses, false);
});

test("the goal screen writes the questionnaire goal pair and keeps 'anything else' picks", () => {
  let ctx = answer(empty(), "goal", "lose-fat");
  assert.deepEqual(ctx.responses.mainGoals, ["lose-fat"]);
  assert.equal(ctx.responses.primaryGoal, "Lose fat");
  ctx = answer(ctx, "goal2", ["get-stronger", "athleticism"]);
  assert.deepEqual(ctx.responses.mainGoals, ["lose-fat", "get-stronger", "athleticism"]);
  ctx = answer(ctx, "goal", "get-stronger");
  assert.deepEqual(ctx.responses.mainGoals, ["get-stronger", "athleticism"]);
  assert.equal(getFlowQuestion("goal")!.read(ctx), "get-stronger");
  // The single pick decides the derived goal even when extra goals point elsewhere.
  assert.equal(deriveCuratedEngineData(ctx.responses).trainingGoal, "get-stronger");
  assert.equal(deriveCuratedEngineData(answer(empty(), "goal", "gain-weight").responses).trainingGoal, "build-muscle");
  assert.equal(deriveCuratedEngineData(answer(empty(), "goal", "get-leaner").responses).trainingGoal, "get-leaner");
  assert.equal(deriveCuratedEngineData(answer(empty(), "goal", "consistency").responses).trainingGoal, "general-fitness");
});

test("the weight unit lives in the flow state, not in the questionnaire answers", () => {
  const ctx = answer(empty(), "units", "kg");
  assert.equal(ctx.weightUnit, "kg");
  assert.deepEqual(ctx.responses, {});
  const body = answer(ctx, "bodyw", { height: "178", weight: "78" });
  assert.equal(body.responses.height, "178 cm");
  assert.equal(body.responses.currentWeight, "78 kg");
  assert.deepEqual(getFlowQuestion("bodyw")!.read(body), { height: "178", weight: "78" });
  const lifts = answer(body, "lifts", { bench: "100", squat: "", dead: "140" });
  assert.equal(lifts.responses.mainLiftNumbers, "Bench press 100 kg, Deadlift 140 kg");
  assert.deepEqual(getFlowQuestion("lifts")!.read(lifts), { bench: "100", squat: "", dead: "140" });
  // Junk is dropped, never stored.
  assert.equal(answer(ctx, "bodyw", { height: "tall", weight: "" }).responses.height, undefined);
});

test("where you train fills equipment only while the member has not edited it", () => {
  let ctx = answer(empty(), "where", ["planet-fitness"]);
  assert.deepEqual(ctx.responses.availableEquipment, flowEquipmentForLocations(["planet-fitness"]));

  // Still the untouched fill: a new place replaces it.
  ctx = answer(ctx, "where", ["home-gym"]);
  assert.deepEqual(ctx.responses.availableEquipment, flowEquipmentForLocations(["home-gym"]));

  // The member edits equipment: a later place change never overwrites it.
  ctx = answer(ctx, "equip", ["dumbbells", "kettlebells"]);
  ctx = answer(ctx, "where", ["home-gym", "outside"]);
  assert.deepEqual(ctx.responses.availableEquipment, ["dumbbells", "kettlebells"]);

  assert.deepEqual(flowEquipmentForLocations(["outside"]), ["bodyweight"]);
});

test("multi toggles honour 'none' and the two-goal limit", () => {
  const symptoms = getFlowQuestion("symptoms")!;
  assert.deepEqual(toggleFlowMulti(symptoms, ["dizziness"], "none"), ["none"]);
  assert.deepEqual(toggleFlowMulti(symptoms, ["none"], "dizziness"), ["dizziness"]);
  assert.deepEqual(toggleFlowMulti(symptoms, ["dizziness", "palpitations"], "dizziness"), ["palpitations"]);

  const equip = getFlowQuestion("equip")!;
  assert.deepEqual(toggleFlowMulti(equip, ["dumbbells", "bench"], "bodyweight"), ["bodyweight"]);

  const goal2 = getFlowQuestion("goal2")!;
  assert.deepEqual(toggleFlowMulti(goal2, ["a", "b"], "c"), ["b", "c"]);
});

test("days per week keeps 1 to 7 reachable and trims earlier weekday picks", () => {
  const days = getFlowQuestion("days")!;
  assert.deepEqual(days.options!(empty()).map((entry) => entry.value), ["1", "2", "3", "4", "5", "6", "7"]);
  let ctx = answer(empty(), "wdays", ["mon", "wed", "fri", "sat"]);
  ctx = answer(ctx, "days", "2");
  assert.deepEqual(ctx.responses.preferredTrainingDays, ["mon", "wed"]);
  assert.equal(answer(ctx, "days", "9").responses.trainingDaysPerWeek, undefined);
});

test("spread-out weekdays give the requested number of distinct days", () => {
  for (let count = 1; count <= 7; count += 1) {
    const picked = flowSpreadDays(count);
    assert.equal(picked.length, count);
    assert.equal(new Set(picked).size, count);
  }
  assert.deepEqual(flowSpreadDays(3), [0, 2, 4]);
});

test("week picker answers are stored in week order", () => {
  const ctx = answer(empty(), "wdays", ["fri", "mon", "wed"]);
  assert.deepEqual(ctx.responses.preferredTrainingDays, ["mon", "wed", "fri"]);
  assert.equal(formatFlowAnswer(getFlowQuestion("wdays")!, ctx), "Mon, Wed, Fri");
});

test("optional screens read back what the questionnaire holds, so a legacy answer shows as answered", () => {
  const legacy = { ...empty(), responses: { planStyle: "strength-focused", exerciseEnjoy: "Squats, Rows", exerciseHate: "Lunges" } };
  assert.equal(formatFlowAnswer(getFlowQuestion("style")!, legacy), "Strength first");
  assert.deepEqual(getFlowQuestion("likes")!.read(legacy), ["squats", "rows"]);
  // The dislike list never offers what was just picked as a like.
  assert.equal(getFlowQuestion("hates")!.options!(legacy).some((entry) => entry.value === "squats"), false);
  assert.equal(formatFlowAnswer(getFlowQuestion("dir")!, legacy), "Skipped");
});

test("food: 'No thanks' is stored as the none marker and the help screen hides", () => {
  let ctx = answer(empty(), "food", "skip");
  assert.deepEqual(ctx.responses.nutritionHelp, ["none"]);
  assert.equal(getFlowQuestion("food")!.read(ctx), "skip");
  assert.equal(getVisibleFlowQuestions(ctx, "optional").some((question) => question.id === "foodhelp"), false);
  ctx = answer(ctx, "food", "bulk");
  assert.equal(ctx.responses.nutritionDirection, "bulk");
  assert.equal("nutritionHelp" in ctx.responses, false);
  assert.equal(getVisibleFlowQuestions(ctx, "optional").some((question) => question.id === "foodhelp"), true);
});

test("navigation: next and previous follow the visible order and end at the checkpoint", () => {
  const ctx = coreAnswered();
  const ids = getVisibleFlowQuestions(ctx, "core").map((question) => question.id);
  assert.deepEqual(ids, ["goal", "units", "under18", "exp", "days", "len", "where", "equip", "pain", "symptoms"]);
  assert.equal(getNextFlowQuestion(ctx, "core", "goal")?.id, "units");
  assert.equal(getNextFlowQuestion(ctx, "core", "symptoms"), null);
  assert.equal(getPreviousFlowQuestion(ctx, "core", "goal"), null);
  assert.equal(getPreviousFlowQuestion(ctx, "core", "len")?.id, "days");
});

test("the start button lands on the first unanswered core screen and keeps legacy answers", () => {
  assert.equal(getFirstUnansweredFlowQuestion(empty(), "core")?.id, "goal");
  const ctx = answer(answer(empty(), "goal", "build-muscle"), "under18", "no");
  assert.equal(getFirstUnansweredFlowQuestion(ctx, "core")?.id, "units");
});

test("progress: one segment per section, full before the current one, filling inside it", () => {
  const ctx = coreAnswered();
  const progress = getFlowProgress(ctx, "core", "len");
  assert.deepEqual(progress.sections.map((section) => section.name), ["Goals", "You", "Schedule", "Equipment", "Your body"]);
  assert.deepEqual(progress.sections.map((section) => section.fill), [1, 1, 1, 0, 0]);
  assert.equal(progress.label, "Schedule · 2 of 2");
  assert.equal(getFlowProgress(ctx, "core", "days").label, "Schedule · 1 of 2");
  assert.equal(getFlowProgress(ctx, "core", "days").sections[2].fill, 0.5);
  // The optional phase has its own bar.
  assert.deepEqual(
    getFlowProgress(ctx, "optional", "goal2").sections.map((section) => section.name).slice(0, 2),
    ["Goals", "You"],
  );
});

test("the answers list gives every visible core row and only the answered optional rows", () => {
  let ctx = coreAnswered();
  ctx = answer(ctx, "style", "muscle-focused");
  const rows = getFlowReviewRows(ctx);
  assert.equal(rows.filter((row) => getFlowQuestion(row.id)!.phase === "core").length, 10);
  assert.deepEqual(rows.filter((row) => getFlowQuestion(row.id)!.phase === "optional").map((row) => row.id), ["style"]);
  assert.equal(rows.find((row) => row.id === "days")!.answer, "4 days a week");
  assert.equal(rows.find((row) => row.id === "symptoms")!.answer, "None of these");
});

test("hidden follow-ups are pruned by the same rule the questionnaire uses", () => {
  const ctx = answer(coreAnswered(), "pain", "yes");
  const pruned = removeHiddenCuratedResponses({ ...ctx.responses, hasPainOrLimitations: "no" });
  assert.equal("painDetails" in pruned, false);
});
