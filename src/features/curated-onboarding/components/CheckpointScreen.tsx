"use client";

import { BottomActionSplit } from "@/components/layout/CanonicalBottomActions";
import { BottomDockButton } from "@/components/layout/BottomDockButton";
import type { FlowReviewRow } from "../flow.ts";
import { cn } from "@/lib/cn";
import { FLOW_FOCUS_RING, FlowFrame } from "./FlowFrame";

export type CheckpointScreenProps = {
  rows: readonly FlowReviewRow[];
  canBuild: boolean;
  /** False once every optional question has been answered or skipped: there is nothing more to offer. */
  hasMoreQuestions: boolean;
  onBuild: () => void;
  onMore: () => void;
  onBack: () => void;
  onJump: (questionId: string) => void;
  onStartOver: () => void;
};

/** "That's enough for a solid plan": build now, answer more, or check and fix any answer. */
export function CheckpointScreen({ rows, canBuild, hasMoreQuestions, onBuild, onMore, onBack, onJump, onStartOver }: CheckpointScreenProps) {
  const build = (
    <BottomDockButton type="button" intent="positive" disabled={!canBuild} onClick={onBuild}>
      Build my plan now
    </BottomDockButton>
  );
  const more = hasMoreQuestions ? (
    <BottomDockButton type="button" intent="toggleInactive" className="whitespace-nowrap px-5" onClick={onMore}>
      Answer more questions
    </BottomDockButton>
  ) : (
    <BottomDockButton type="button" intent="toggleInactive" onClick={onBack}>
      Back
    </BottomDockButton>
  );

  return (
    <FlowFrame dock={<BottomActionSplit className="!grid-cols-[auto_minmax(0,1fr)]" secondary={more} primary={build} />}>
      <div data-flow-screen="checkpoint" className="px-1 pt-6">
        <h1 className="ds-title text-[rgb(var(--ds-ink-rgb))]">That’s enough for a solid plan</h1>
        <p className="mt-2 text-[length:var(--ds-type-body-size)] leading-6 text-[rgb(var(--ds-secondary-rgb))]">
          {hasMoreQuestions
            ? "Build it now, or answer about twenty more questions about your style, schedule, lifts and food to fine tune it."
            : "You have answered everything. Build your plan when you are ready."}
        </p>
        {!canBuild ? (
          <p className="mt-3 text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-secondary-rgb))]" data-flow-not-ready="true">
            A few required answers are missing. Open “Check your answers” to finish them.
          </p>
        ) : null}
        <details className="mt-5 rounded-2xl bg-[rgb(var(--ds-s1-rgb))]" data-flow-review="true" open={!canBuild}>
          <summary className={cn("flex min-h-[52px] cursor-pointer list-none items-center justify-between rounded-2xl px-4 text-[length:var(--ds-type-body-size)] font-semibold text-[rgb(var(--ds-ink-rgb))]", FLOW_FOCUS_RING)}>
            Check your answers
            <span aria-hidden="true" className="text-[rgb(var(--ds-muted-rgb))]">{rows.length}</span>
          </summary>
          <ul className="grid gap-px pb-2">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => onJump(row.id)}
                  data-flow-review-row={row.id}
                  className={cn("flex min-h-[56px] w-full flex-col items-start justify-center gap-0.5 !border-0 !bg-transparent px-4 py-2 text-left active:!bg-[rgb(var(--ds-s2-rgb))]", FLOW_FOCUS_RING, "focus-visible:outline-offset-[-2px]")}
                >
                  <span className="text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-muted-rgb))]">{row.prompt}</span>
                  <span className="text-[length:var(--ds-type-body-size)] text-[rgb(var(--ds-ink-rgb))]">{row.answer}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
        <p className="mt-4 text-center">
          <button
            type="button"
            onClick={onStartOver}
            className={cn("min-h-[44px] !border-0 !bg-transparent px-3 text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-muted-rgb))] underline underline-offset-4", FLOW_FOCUS_RING)}
          >
            Start over
          </button>
        </p>
      </div>
    </FlowFrame>
  );
}
