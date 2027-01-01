"use client";

// Done screen (v6 PR 10, handoff 3.6). The screen a finished workout turns into: a check, "Push, done.", four numbers,
// the muscles you worked, new bests, what changes next time, a cooldown, a note, and a recap you can share.
// It is a pure view over what the session screen already holds plus one server read (DoneScreenContext). The builders
// live in src/lib/session-done-screen.ts; this file only lays them out. Two modes:
//   review: the workout is still open. The dock offers "Back to it" and "Save workout"; the note and the plan switch are live.
//   saved:  the workout is saved. The same facts, read-only, with the note that was saved.
import { useEffect, useMemo, useState } from "react";
import { haptic } from "@/lib/haptics";
import { motion, useReducedMotion } from "motion/react";
import { BodyMapPanel } from "@/components/body-map/BodyMapPanel";
import { AppButton } from "@/components/ui/AppButton";
import { CountUpNumber } from "@/components/ui/CountUpNumber";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/cn";
import { bodyMapStatesFromMuscles } from "@/lib/body-map-muscles";
import type { StretchReferenceSummary } from "@/lib/stretch-library-types";
import {
  DONE_SHARE_NOTE,
  applicableNextTimeRows,
  buildDoneHeadline,
  buildDoneNumbers,
  buildNewBests,
  buildNextTimeRows,
  buildRecapText,
  buildWorkedMuscles,
  countLoggedSets,
  type DoneNumber,
  pickCooldownStretches,
  sumWeightLifted,
  type DoneExercise,
  type DoneScreenContext,
} from "@/lib/session-done-screen";

export type SessionDoneScreenProps = {
  mode: "review" | "saved";
  dayName: string;
  durationSeconds: number;
  unit: "lbs" | "kg" | string;
  exercises: DoneExercise[];
  context: DoneScreenContext;
  /** False when the server actions are missing: the plan switch is hidden and nothing is written. */
  canUpdatePlan: boolean;
  updatePlan: boolean;
  onUpdatePlanChange: (next: boolean) => void;
  note: string;
  onNoteChange: (next: string) => void;
  /** Saved mode: how many weights "Update my plan with these" moved, and the Undo for them (null after Undo or when none moved). */
  planUpdatedCount?: number;
  onUndoPlanUpdate?: (() => void) | null;
};

function formatThousands(value: number) {
  return value.toLocaleString("en-US");
}

/** The sets and weight-lifted numbers count up when the screen opens; time and the change text stay as written. */
function renderDoneNumberValue(item: DoneNumber) {
  if (item.id !== "sets" && item.id !== "weight") {
    return item.value;
  }
  const count = Number(item.value.replace(/,/g, ""));
  if (!Number.isInteger(count) || count < 0) {
    return item.value;
  }
  return <CountUpNumber value={count} format={formatThousands} data-testid={`done-number-${item.id}`} />;
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className="m-0 text-base font-semibold text-text">{children}</h3>;
}

function CheckBurst() {
  const reduceMotion = useReducedMotion();
  const spring = reduceMotion ? { duration: 0 } : { type: "spring" as const, stiffness: 260, damping: 16 };
  return (
    <motion.div
      data-done-check="true"
      aria-hidden="true"
      initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={spring}
      className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[rgb(var(--accent)/0.16)]"
    >
      {reduceMotion ? null : (
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-[rgb(var(--accent)/0.55)]"
          initial={{ scale: 0.7, opacity: 0.9 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      )}
      <svg viewBox="0 0 24 24" width="34" height="34" fill="none" style={{ stroke: "rgb(var(--accent))" }} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" data-done-check-path="true" />
      </svg>
    </motion.div>
  );
}

export function SessionDoneScreen({
  mode,
  dayName,
  durationSeconds,
  unit,
  exercises,
  context,
  canUpdatePlan,
  updatePlan,
  onUpdatePlanChange,
  note,
  onNoteChange,
  planUpdatedCount = 0,
  onUndoPlanUpdate = null,
}: SessionDoneScreenProps) {
  const toast = useToast();
  const [shareOpen, setShareOpen] = useState(false);
  const [stretches, setStretches] = useState<StretchReferenceSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    void import("@/lib/stretch-library-summaries").then((module) => {
      if (!cancelled) setStretches(module.STRETCH_LIBRARY_SUMMARIES);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const headline = buildDoneHeadline(dayName);
  const numbers = useMemo(
    () => buildDoneNumbers({
      durationSeconds,
      setCount: countLoggedSets(exercises),
      weightLifted: sumWeightLifted(exercises.filter((exercise) => !exercise.isSkipped)),
      unit,
      previousVolume: context.previousVolume,
    }),
    [context.previousVolume, durationSeconds, exercises, unit],
  );
  const worked = useMemo(() => buildWorkedMuscles(exercises), [exercises]);
  const newBests = useMemo(() => buildNewBests({ exercises, priorBests: context.priorBests, unit }), [context.priorBests, exercises, unit]);
  // v6 PR 11: the done screen buzzes once when it opens with a new best.
  const hasNewBests = newBests.length > 0;
  useEffect(() => {
    if (hasNewBests) haptic("pr");
  }, [hasNewBests]);
  const nextRows = useMemo(() => buildNextTimeRows(exercises, unit), [exercises, unit]);
  const applicable = useMemo(() => applicableNextTimeRows(nextRows), [nextRows]);
  const cooldown = useMemo(() => pickCooldownStretches(worked.muscles, stretches, 3), [stretches, worked.muscles]);
  const recap = useMemo(
    () => buildRecapText({ headline, numbers, muscleLabels: worked.labels, newBests }),
    [headline, numbers, newBests, worked.labels],
  );
  const isReview = mode === "review";
  const savedNote = (isReview ? note : (note || context.note || "")).trim();

  const copyRecap = async () => {
    try {
      await navigator.clipboard.writeText(recap);
      toast.success("Recap copied.");
    } catch {
      toast.error("Could not copy. Select the text and copy it.");
    }
  };
  const shareRecap = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ text: recap });
        return;
      } catch {
        // Cancelled or blocked: fall through to Copy.
      }
    }
    await copyRecap();
  };

  return (
    <div data-session-done-screen={mode} className="grid gap-5 px-1 pb-6 pt-3" role="status">
      <div className="grid justify-items-center gap-2 text-center">
        <CheckBurst />
        <p className="m-0 text-sm text-muted">{isReview ? "Workout complete" : "Workout saved"}</p>
        <h2 data-done-headline="true" className="m-0 text-[1.75rem] font-bold leading-tight text-text">{headline}</h2>
      </div>

      <dl data-done-numbers="true" className="m-0 grid grid-cols-2 gap-2">
        {numbers.map((item) => (
          <div key={item.id} data-done-number={item.id} className="grid gap-0.5 rounded-2xl border border-border px-4 py-3">
            <dd className="m-0 text-2xl font-bold leading-none text-text">{renderDoneNumberValue(item)}</dd>
            <dt className="text-sm text-muted">{item.label}</dt>
          </div>
        ))}
      </dl>

      {worked.muscles.length > 0 ? (
        <section data-done-section="muscles" className="grid gap-2">
          <SectionTitle>Muscles you worked</SectionTitle>
          <BodyMapPanel muscles={worked.muscles} states={bodyMapStatesFromMuscles(worked.muscles)} defaultView={worked.side} />
        </section>
      ) : null}

      {newBests.length > 0 ? (
        <section data-done-section="new-bests" className="grid gap-2">
          <SectionTitle>New bests</SectionTitle>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {newBests.map((best) => (
              <li key={best.exerciseId} data-done-new-best={best.exerciseId} className="grid gap-0.5 rounded-2xl border border-border px-4 py-2.5">
                <span className="text-base font-semibold text-text">{best.name}</span>
                <span className="text-sm text-muted">{best.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {nextRows.length > 0 ? (
        <section data-done-section="next-time" className="grid gap-2">
          <SectionTitle>Next time</SectionTitle>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {nextRows.map((row) => (
              <li key={row.sessionExerciseId} data-done-next-row={row.kind} className="grid gap-0.5 rounded-2xl border border-border px-4 py-2.5">
                <span className="flex min-w-0 items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-base font-semibold text-text">{row.name}</span>
                  <span className={cn("shrink-0 text-base font-semibold", row.kind === "up" ? "text-[rgb(var(--accent))]" : "text-muted")}>
                    {row.targetText ?? "Stay"}
                  </span>
                </span>
                <span className="text-sm text-muted">{row.reason}</span>
              </li>
            ))}
          </ul>
          {isReview && canUpdatePlan && applicable.length > 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3">
              <span id="done-update-plan-label" className="min-w-0 text-base font-semibold text-text">Update my plan with these</span>
              <button
                type="button"
                role="switch"
                aria-checked={updatePlan}
                aria-labelledby="done-update-plan-label"
                data-done-update-plan="true"
                onClick={() => onUpdatePlanChange(!updatePlan)}
                className={cn(
                  "relative h-8 w-14 shrink-0 rounded-full border border-border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.6)]",
                  updatePlan ? "bg-[rgb(var(--accent)/0.85)]" : "bg-[rgb(var(--surface-1-rgb)/0.6)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-0.5 h-6 w-6 rounded-full bg-white transition-[left] motion-reduce:transition-none",
                    updatePlan ? "left-[1.6rem]" : "left-0.5",
                  )}
                />
              </button>
            </div>
          ) : null}
          {isReview && canUpdatePlan && applicable.length > 0 ? (
            <p className="m-0 text-sm text-muted">Changes the weight on each day of your plan with that exercise. Your saved workouts stay as they are.</p>
          ) : null}
          {!isReview && planUpdatedCount > 0 ? (
            <div data-done-plan-updated="true" className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3">
              <span className="text-base text-text">{planUpdatedCount === 1 ? "Plan updated." : `Plan updated for ${planUpdatedCount} exercises.`}</span>
              {onUndoPlanUpdate ? (
                <AppButton size="md" variant="secondary" onClick={onUndoPlanUpdate} data-done-plan-undo="true">Undo</AppButton>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {cooldown.length > 0 ? (
        <section data-done-section="cooldown" className="grid gap-2">
          <SectionTitle>Cooldown</SectionTitle>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {cooldown.map((stretch) => (
              <li key={stretch.id} data-done-stretch={stretch.id} className="flex min-w-0 items-baseline justify-between gap-3 rounded-2xl border border-border px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold text-text">{stretch.name}</span>
                  <span className="block text-sm text-muted">{stretch.muscleLabel}</span>
                </span>
                <span className="shrink-0 text-sm text-muted">{stretch.hold}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section data-done-section="note" className="grid gap-2">
        <SectionTitle>Note</SectionTitle>
        {isReview ? (
          <textarea
            data-done-note="true"
            aria-label="Workout note"
            value={note}
            maxLength={1000}
            rows={3}
            placeholder="How did it go?"
            onChange={(event) => onNoteChange(event.target.value)}
            className="w-full resize-none rounded-2xl border border-border bg-transparent px-4 py-3 text-base text-text placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.6)]"
          />
        ) : (
          <p data-done-note-saved="true" className="m-0 text-base text-muted">{savedNote || "No note."}</p>
        )}
      </section>

      <AppButton variant="secondary" size="lg" fullWidth onClick={() => setShareOpen(true)} data-done-share="true">
        Share recap
      </AppButton>

      <Sheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Share recap"
        titleTone="plain"
        description={DONE_SHARE_NOTE}
        dialogProps={{ "data-testid": "done-share-sheet" }}
        footer={(
          <div className="grid gap-2">
            <AppButton fullWidth size="lg" onClick={() => void shareRecap()} data-done-share-send="true">Share</AppButton>
            <AppButton fullWidth size="md" variant="secondary" onClick={() => void copyRecap()} data-done-share-copy="true">Copy recap</AppButton>
          </div>
        )}
      >
        <pre data-done-recap="true" className="m-0 whitespace-pre-wrap rounded-2xl border border-border px-4 py-3 font-sans text-base text-text">{recap}</pre>
      </Sheet>
    </div>
  );
}
