import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { assertDevPageAvailable } from "@/lib/dev-route-guard-page";
import {
  CURATED_CREATE_FAILED_MESSAGE,
  CURATED_DISABLED_MESSAGE,
  CURATED_PLAN_CHANGED_MESSAGE,
  CURATED_UNAVAILABLE_MESSAGE,
} from "@/features/curated-onboarding/copy";
import {
  CuratedOnboardingShell,
  type CuratedPreviewFlow,
  type CuratedPreviewHandoff,
} from "@/features/curated-onboarding/components/CuratedOnboardingShell";
import { generateCuratedWorkoutPlan, listCuratedWeeklyLayouts, type CuratedWeeklyLayout, type CuratedWorkoutPlan } from "@/features/curated-onboarding/engine";
import { createCuratedParityFixture, deriveCuratedEngineData } from "@/features/curated-onboarding/questionnaire";
import { applyCuratedLayoutChoice } from "@/features/curated-onboarding/reveal";
import type { CuratedIntakeResponses, CuratedOnboardingData } from "@/features/curated-onboarding/types";
import {
  applyFlowAnswer,
  applyFlowSafetyAcknowledgment,
  getFlowQuestion,
  type FlowAnswer,
  type FlowContext,
} from "@/features/curated-onboarding/flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

// The fixtures use the real planner, not hand-written plans: the same answers go through `generateCuratedWorkoutPlan`, and
// each weekly layout chip is the planner run again with the style answer swapped (applyCuratedLayoutChoice), which is
// what the app asks the server for.
const PREVIEW_RESPONSES: CuratedIntakeResponses = {
  ...createCuratedParityFixture("limitations"),
  warningSymptoms: ["none"],
  trainingDaysPerWeek: "3",
  nutritionDirection: "bulk",
  nutritionHelp: ["protein", "meals", "grocery"],
};

function previewPlanFor(layout: CuratedWeeklyLayout | null): CuratedWorkoutPlan {
  const base: CuratedOnboardingData = { ...deriveCuratedEngineData(PREVIEW_RESPONSES), intakeResponses: PREVIEW_RESPONSES };
  return generateCuratedWorkoutPlan(applyCuratedLayoutChoice(base, layout));
}

const PREVIEW_PLAN: CuratedWorkoutPlan = previewPlanFor(null);
const PREVIEW_LAYOUT_PLANS: Partial<Record<CuratedWeeklyLayout, CuratedWorkoutPlan>> = Object.fromEntries(
  listCuratedWeeklyLayouts(PREVIEW_PLAN.daysPerWeek).map((layout) => [layout, previewPlanFor(layout)]),
);
// The same plan with one change the planner reports, to capture the "Why this routine changed" card.
const PREVIEW_ADJUSTED_PLAN: CuratedWorkoutPlan = {
  ...PREVIEW_PLAN,
  adjustments: [
    { kind: "exercise-swapped", dayName: PREVIEW_PLAN.days[0]?.name ?? "Day 1", from: "Barbell Back Squat", to: "Goblet Squat", cause: "avoided-equipment", reason: "Swapped Barbell Back Squat for Goblet Squat because you have dumbbells only." },
  ],
};

// `?handoff=<state>` opens the shell on the generation hand-off page with a fixed outcome (QA fixture; nothing is
// generated or created). Unknown values are ignored and the normal first page opens.
const PREVIEW_HANDOFFS: Record<string, CuratedPreviewHandoff> = {
  ready: { status: "ready", plan: PREVIEW_PLAN, failure: null, notice: null, responses: PREVIEW_RESPONSES, layoutPlans: PREVIEW_LAYOUT_PLANS },
  // The mock server answers after 2.4 s, so the building screen runs against real arrival of the plan, not a timer.
  building: { status: "queued", plan: PREVIEW_PLAN, failure: null, notice: null, responses: PREVIEW_RESPONSES, layoutPlans: PREVIEW_LAYOUT_PLANS, resolveAfterMs: 2400 },
  adjusted: { status: "ready", plan: PREVIEW_ADJUSTED_PLAN, failure: null, notice: null },
  notice: { status: "ready", plan: PREVIEW_PLAN, failure: null, notice: CURATED_PLAN_CHANGED_MESSAGE },
  "create-failed": { status: "ready", plan: PREVIEW_PLAN, failure: null, notice: CURATED_CREATE_FAILED_MESSAGE },
  working: { status: "queued", plan: null, failure: null, notice: null },
  retry: { status: "failed", plan: null, failure: { code: "unavailable", message: CURATED_UNAVAILABLE_MESSAGE }, notice: null },
  failed: { status: "failed", plan: null, failure: { code: "no-safe-plan", message: "We could not build a safe routine from these answers. Edit your setup, or build a routine manually." }, notice: null },
  blocked: { status: "failed", plan: null, failure: { code: "safety-clearance-required", message: "" }, notice: null },
  disabled: { status: "failed", plan: null, failure: { code: "feature-disabled", message: CURATED_DISABLED_MESSAGE }, notice: null },
};

// `?screen=` opens the setup on a chosen screen with chosen answers (QA fixture; nothing is saved or generated):
// `start`, `checkpoint` (short path, everything answered), `checkpoint-full`, or `q:<id>` for any question.
// The answers a finished short path holds, built with the real flow model so the fixture cannot drift from it.
const CORE_SAMPLE_ANSWERS: Array<[string, FlowAnswer]> = [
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

/** `unanswered` leaves that one screen blank (so its capture shows the empty state); `pain` opens the joints screen. */
function coreSampleResponses(options: { unanswered?: string; pain?: boolean } = {}) {
  let ctx: FlowContext = { responses: {}, weightUnit: null };
  for (const [id, rawValue] of CORE_SAMPLE_ANSWERS) {
    if (id === options.unanswered) continue;
    const value = id === "pain" && options.pain ? "yes" : rawValue;
    const question = getFlowQuestion(id);
    if (question) ctx = applyFlowAnswer(question, ctx, value);
  }
  if (options.unanswered !== "symptoms") ctx = applyFlowSafetyAcknowledgment(ctx, true);
  return ctx.responses as CuratedPreviewFlow["responses"];
}

function resolvePreviewFlow(screen: string | undefined): CuratedPreviewFlow | undefined {
  if (!screen) return undefined;
  if (screen === "start") return { flow: null };
  if (screen === "checkpoint") return { flow: { depth: "core", questionId: null, weightUnit: "lb" }, responses: coreSampleResponses() };
  if (screen === "checkpoint-full") return { flow: { depth: "full", questionId: null, weightUnit: "lb" }, responses: coreSampleResponses() };
  if (screen.startsWith("q:")) {
    const question = getFlowQuestion(screen.slice(2));
    if (!question) return undefined;
    return { flow: { depth: question.phase === "core" ? "core" : "full", questionId: question.id, weightUnit: "lb" }, responses: coreSampleResponses({ unanswered: question.id, pain: question.id === "joints" }) };
  }
  return undefined;
}

// Props are read only after the dev guard (src/lib/dev-page-guard-runtime.test.ts passes props that throw on access).
export default async function DevCuratedOnboardingPage(props: { searchParams?: Promise<{ handoff?: string; screen?: string }> } = {}) {
  await assertDevPageAvailable();
  const query = await props.searchParams;
  const handoffKey = query?.handoff;
  const previewFlow = resolvePreviewFlow(query?.screen);
  const previewHandoff = handoffKey ? PREVIEW_HANDOFFS[handoffKey] : undefined;

  const isReviewPreviewEnabled = process.env.HISTORY_QA_PREVIEW_ENABLED === "1";
  if (process.env.NODE_ENV === "production" && !isReviewPreviewEnabled) {
    notFound();
  }

  return (
    <CuratedOnboardingShell
      userId="mobile-regression-curated-onboarding"
      userEmail="curated.qa@example.invalid"
      userName="Curated QA"
      requestedDraftId={null}
      previewOnly
      previewHandoff={previewHandoff}
      previewFlow={previewFlow}
      sampleHref="/dev/curated-onboarding?screen=checkpoint"
    />
  );
}
