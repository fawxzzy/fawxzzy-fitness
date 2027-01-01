"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { ScreenTransition } from "@/components/ui/ScreenTransition";
import type { CuratedGenerationStatus, CuratedIntakeResponses } from "../types.ts";
import type { CuratedWeeklyLayout, CuratedWorkoutPlan } from "../engine.ts";
import { getCuratedHandoffPresentation, type CuratedHandoffFailure } from "../handoff.ts";
import { countCompleteStages, getBuildStages, getRevealFoodNotes, getRevealLayoutChoices, nextShownStageCount } from "../reveal.ts";
import { CuratedInfoCard } from "./CuratedOnboardingPrimitives";
import { PlanBuildingView } from "./PlanBuildingView";
import { PlanRevealView } from "./PlanRevealView";

const BADGE_TONES: Record<"Working" | "Ready" | "Failed" | "Blocked", ChipTone> = {
  Working: "neutral",
  Ready: "success",
  // Failed stays neutral: the red rail on the card carries the signal, so no red text.
  Failed: "neutral",
  Blocked: "attention",
};

/** One check-list item pops per tick, so the list reads as work finishing even when the planner answers at once. */
const STAGE_TICK_MS = 320;
/** A short beat on the finished ring before the plan builds in. */
const REVEAL_HOLD_MS = 420;

export function GenerationHandoffStep({
  generationStatus,
  plan,
  failure,
  notice,
  responses,
  selectedLayout = null,
  layoutBusy = false,
  onChooseLayout,
}: {
  generationStatus: CuratedGenerationStatus;
  plan: CuratedWorkoutPlan | null;
  /** Why generation did not produce a routine. A plan is never rendered while this is set. */
  failure: CuratedHandoffFailure | null;
  /** Recoverable problem from the last create attempt; the reviewed routine stays visible. */
  notice: string | null;
  /** The saved answers, for the food notes. */
  responses: CuratedIntakeResponses;
  selectedLayout?: CuratedWeeklyLayout | null;
  layoutBusy?: boolean;
  onChooseLayout?: (layout: CuratedWeeklyLayout | null) => void;
}) {
  const copy = getCuratedHandoffPresentation({ status: generationStatus, failure });
  const visiblePlan = failure ? null : plan;
  const reduceMotion = Boolean(useReducedMotion());

  // The check list is driven by what the app really has (the planner's plan and the ready status). The shown count
  // only steps toward that real count, one item per tick, and never past it.
  const stages = getBuildStages({ status: generationStatus, plan: visiblePlan });
  const realCount = countCompleteStages(stages);
  const allDone = realCount >= stages.length;
  // Opening on a finished plan (for example the plan changed after a create attempt) skips the building screen.
  const [shown, setShown] = useState(() => (allDone ? stages.length : 0));
  const [revealed, setRevealed] = useState(allDone);

  useEffect(() => {
    if (shown === realCount) return undefined;
    const timer = setTimeout(() => setShown((current) => nextShownStageCount(current, realCount, reduceMotion)), reduceMotion ? 0 : STAGE_TICK_MS);
    return () => clearTimeout(timer);
  }, [reduceMotion, realCount, shown]);

  useEffect(() => {
    if (revealed || !allDone || shown < stages.length) return undefined;
    const timer = setTimeout(() => setRevealed(true), reduceMotion ? 0 : REVEAL_HOLD_MS);
    return () => clearTimeout(timer);
  }, [allDone, reduceMotion, revealed, shown, stages.length]);

  const showReveal = Boolean(visiblePlan) && revealed;
  const showBuilding = !failure && !showReveal;

  return (
    <div className="space-y-3">
      {/* Building is depth 2 and the reveal depth 3, so each slides in from the right (src/lib/screen-depth.ts). */}
      {showBuilding ? (
        <ScreenTransition key="building" kind="forward">
          <PlanBuildingView stages={stages} shown={shown} />
        </ScreenTransition>
      ) : null}

      {showReveal && visiblePlan ? (
        <ScreenTransition key="reveal" kind="forward">
        <PlanRevealView
          plan={visiblePlan}
          foodNotes={getRevealFoodNotes(responses)}
          layoutChoices={getRevealLayoutChoices(visiblePlan)}
          selectedLayout={selectedLayout}
          layoutBusy={layoutBusy}
          onChooseLayout={onChooseLayout ?? (() => undefined)}
        />
        </ScreenTransition>
      ) : null}

      {failure ? (
        <CuratedInfoCard tone={copy.tone} compact>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[rgb(var(--text-primary))]">{copy.title}</p>
            <Chip tone={BADGE_TONES[copy.badge]} className="shrink-0">
              {copy.badge}
            </Chip>
          </div>
          <p className="mt-1 text-xs leading-5 text-[rgb(var(--text-muted)/0.92)]">{copy.body}</p>
        </CuratedInfoCard>
      ) : null}

      {failure && failure.code !== "safety-clearance-required" ? (
        <CuratedInfoCard compact tone="danger">
          <p role="alert" className="text-xs leading-5 text-[rgb(var(--text-secondary)/0.96)]">{failure.message}</p>
        </CuratedInfoCard>
      ) : null}

      {notice ? (
        <CuratedInfoCard compact tone="warning">
          <p role="status" className="text-xs leading-5 text-[rgb(var(--text-secondary)/0.94)]">{notice}</p>
        </CuratedInfoCard>
      ) : null}
    </div>
  );
}
