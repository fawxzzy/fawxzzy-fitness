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
import type { CuratedWorkoutPlan } from "@/features/curated-onboarding/engine";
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

const PREVIEW_PLAN: CuratedWorkoutPlan = {
  version: 1,
  planId: "dev-preview-plan",
  name: "Upper / Lower",
  rationale: ["3 days a week", "45 minute sessions", "Dumbbells and bodyweight"],
  adjustments: [
    { kind: "exercise-swapped", dayName: "Lower A", from: "Barbell Back Squat", to: "Goblet Squat", cause: "avoided-equipment", reason: "Swapped Barbell Back Squat for Goblet Squat because you have dumbbells only." },
  ],
  daysPerWeek: 3,
  sessionLengthMinutes: 45,
  progressionPlaybookId: "double_progression",
  days: [
    {
      name: "Upper A",
      exercises: [
        { slug: "dumbbell-bench-press", name: "Dumbbell Bench Press", measurementType: "reps", targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, progressionPlaybookId: "double_progression" },
        { slug: "one-arm-dumbbell-row", name: "One-Arm Dumbbell Row", measurementType: "reps", targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, progressionPlaybookId: "double_progression" },
        { slug: "plank", name: "Plank", measurementType: "time", targetSets: 2, targetRepsMin: 1, targetRepsMax: 1, targetDurationSeconds: 60, progressionPlaybookId: "double_progression" },
      ],
    },
    {
      name: "Lower A",
      exercises: [
        { slug: "goblet-squat", name: "Goblet Squat", measurementType: "reps", targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, progressionPlaybookId: "double_progression" },
        { slug: "romanian-deadlift", name: "Dumbbell Romanian Deadlift", measurementType: "reps", targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, progressionPlaybookId: "double_progression" },
      ],
    },
  ],
};

// `?handoff=<state>` opens the shell on the generation hand-off page with a fixed outcome (QA fixture; nothing is
// generated or created). Unknown values are ignored and the normal first page opens.
const PREVIEW_HANDOFFS: Record<string, CuratedPreviewHandoff> = {
  ready: { status: "ready", plan: PREVIEW_PLAN, failure: null, notice: null },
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
