"use client";

import { motion, useReducedMotion, type Variants } from "motion/react";
import { SignatureMiniPipe } from "@/components/ui/app/SignatureSeparator";
import type { CuratedWeeklyLayout, CuratedWorkoutPlan } from "../engine.ts";
import {
  CURATED_LAYOUT_LABELS,
  getCuratedPlanLayoutLabel,
  getRevealDayCards,
  getRevealReasons,
  getRevealWeekDots,
} from "../reveal.ts";
import { CuratedInfoCard } from "./CuratedOnboardingPrimitives";

const STAGGER_SECONDS = 0.07;

const containerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: STAGGER_SECONDS, delayChildren: 0.04 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } },
};

function CheckIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-ds-muted transition-transform duration-ds-2 group-open:rotate-180">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export type PlanRevealViewProps = {
  plan: CuratedWorkoutPlan;
  foodNotes: string[] | null;
  /** Weekly layouts the planner can build for this day count; empty hides the chips. */
  layoutChoices: CuratedWeeklyLayout[];
  /** The layout the member picked, or null for the planner's own pick. */
  selectedLayout: CuratedWeeklyLayout | null;
  layoutBusy: boolean;
  onChooseLayout: (layout: CuratedWeeklyLayout | null) => void;
};

/** The `!` marks beat the unlayered global `button` rule in globals.css, which otherwise paints every chip the same dark surface. */
function chipClassName(on: boolean) {
  return `inline-flex min-h-ds-target items-center rounded-ds-pill px-4 text-ds-callout font-semibold transition-colors duration-ds-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ds-accent-text/50 disabled:opacity-60 ${on ? "!border-transparent !bg-ds-accent-fill !text-ds-ink" : "!border-transparent !bg-ds-s2 !text-ds-secondary"}`;
}

/**
 * The reveal (version 6, handoff section 3.3). Every value is read from the planner's own plan, the same plan
 * "Start with this plan" creates: the name, the week dots, the day cards and the reasons. The sections build in with
 * a stagger; under reduced motion they appear at once.
 */
export function PlanRevealView({ plan, foodNotes, layoutChoices, selectedLayout, layoutBusy, onChooseLayout }: PlanRevealViewProps) {
  const reduceMotion = Boolean(useReducedMotion());
  const dots = getRevealWeekDots(plan);
  const dayCards = getRevealDayCards(plan);
  const reasons = getRevealReasons(plan);
  const Item = motion.div;

  return (
    <motion.div
      data-plan-reveal="true"
      data-plan-id={plan.planId}
      className="space-y-5"
      variants={containerVariants}
      initial={reduceMotion ? false : "hidden"}
      animate="show"
    >
      <Item variants={itemVariants} className="flex flex-col items-center px-1 pt-2 text-center">
        <motion.span
          className="grid h-12 w-12 place-items-center rounded-full bg-ds-accent-fill text-ds-ink"
          initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 20 }}
        >
          <CheckIcon />
        </motion.span>
        <p className="mt-3 text-ds-callout font-semibold text-ds-accent-text">Your plan is ready</p>
        <h2 className="mt-1 text-ds-title tracking-[var(--ds-tracking-tight)] text-ds-ink" data-plan-name="true">
          {plan.name}
        </h2>
        <div className="mt-3 flex flex-wrap justify-center gap-2" aria-label="Plan summary">
          <span className="rounded-ds-pill bg-ds-accent-fill px-3 py-1 text-ds-caption font-semibold text-ds-ink">{plan.daysPerWeek} days a week</span>
          <span className="rounded-ds-pill bg-ds-s2 px-3 py-1 text-ds-caption font-semibold text-ds-secondary" data-plan-layout="true">{getCuratedPlanLayoutLabel(plan)}</span>
          <span className="rounded-ds-pill bg-ds-s2 px-3 py-1 text-ds-caption font-semibold text-ds-secondary">About {plan.sessionLengthMinutes} min</span>
        </div>
      </Item>

      <Item variants={itemVariants}>
        <ol className="grid grid-cols-7 gap-1" aria-label="Your week" data-plan-week="true">
          {dots.map((dot) => (
            <li key={dot.weekday} className="text-center" aria-label={dot.dayName ? `${dot.weekday}: ${dot.dayName}` : `${dot.weekday}: rest`}>
              <span className="block text-ds-caption font-semibold text-ds-muted" aria-hidden="true">{dot.letter}</span>
              <span
                aria-hidden="true"
                className={`mx-auto mt-1 grid h-[38px] w-[38px] place-items-center rounded-full text-ds-caption font-bold tabular-nums ${dot.dayName ? "bg-ds-accent-fill text-ds-ink" : "bg-ds-s1 text-ds-muted"}`}
              >
                {dot.mark}
              </span>
            </li>
          ))}
        </ol>
      </Item>

      <Item variants={itemVariants} className="space-y-2" data-plan-days="true">
        {dayCards.map((day, index) => (
          <details key={`${day.weekday}-${day.name}`} open={index === 0} className="group rounded-ds-card bg-ds-s1" data-plan-day={day.name}>
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
              <span className="w-9 shrink-0 text-ds-caption font-bold text-ds-accent-text">{day.weekday.slice(0, 3)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ds-body font-semibold leading-tight text-ds-ink">{day.name}</span>
                <span className="block text-ds-caption text-ds-muted">{day.summary}</span>
              </span>
              <ChevronIcon />
            </summary>
            <ul className="space-y-2 border-t border-ds-hairline px-4 py-3">
              {day.exercises.map((exercise) => (
                <li key={exercise.slug} className="flex min-w-0 items-center gap-2 text-ds-callout">
                  <span className="min-w-0 flex-1 text-ds-ink">{exercise.name}</span>
                  <SignatureMiniPipe />
                  <span className="shrink-0 font-semibold tabular-nums text-ds-secondary">{exercise.target}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </Item>

      <Item variants={itemVariants} className="space-y-2" data-plan-why="true">
        <h3 className="px-1 text-ds-headline text-ds-ink">Why this plan</h3>
        <ol className="space-y-2">
          {reasons.map((reason, index) => (
            <li key={`${index}-${reason}`} className="flex gap-3 rounded-ds-card bg-ds-s1 px-4 py-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ds-s3 text-ds-caption font-bold tabular-nums text-ds-accent-text" aria-hidden="true">
                {index + 1}
              </span>
              <span className="text-ds-callout text-ds-secondary">{reason}</span>
            </li>
          ))}
        </ol>
      </Item>

      {plan.adjustments.length > 0 ? (
        <Item variants={itemVariants}>
          <CuratedInfoCard compact tone="accent" data-curated-adjustments="true">
            <h3 className="text-ds-callout font-semibold text-ds-accent-text">Why this routine changed</h3>
            <ul className="mt-1.5 space-y-1.5">
              {plan.adjustments.map((adjustment, index) => (
                <li key={`${adjustment.kind}-${index}`} className="text-ds-callout text-ds-secondary">
                  {adjustment.reason}
                </li>
              ))}
            </ul>
          </CuratedInfoCard>
        </Item>
      ) : null}

      {foodNotes ? (
        <Item variants={itemVariants} className="space-y-2" data-plan-food="true">
          <h3 className="px-1 text-ds-headline text-ds-ink">
            Food notes <small className="block text-ds-caption font-normal text-ds-muted">general guidance, not medical advice</small>
          </h3>
          <div className="space-y-2 rounded-ds-card bg-ds-s1 px-4 py-3">
            {foodNotes.map((line) => (
              <p key={line} className="text-ds-callout text-ds-secondary">{line}</p>
            ))}
          </div>
        </Item>
      ) : null}

      {layoutChoices.length > 0 ? (
        <Item variants={itemVariants} className="space-y-2" data-plan-layouts="true">
          <h3 className="px-1 text-ds-headline text-ds-ink">Try a different weekly layout</h3>
          <div className="flex flex-wrap gap-2">
            {layoutChoices.map((layout) => (
              <button
                key={layout}
                type="button"
                aria-pressed={selectedLayout === layout}
                disabled={layoutBusy}
                data-layout-choice={layout}
                className={chipClassName(selectedLayout === layout)}
                onClick={() => onChooseLayout(layout)}
              >
                {CURATED_LAYOUT_LABELS[layout]}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={selectedLayout === null}
              disabled={layoutBusy}
              data-layout-choice="best"
              className={chipClassName(selectedLayout === null)}
              onClick={() => onChooseLayout(null)}
            >
              My best pick
            </button>
          </div>
          <p className="px-1 text-ds-caption text-ds-muted" role="status">
            {layoutBusy ? "Rebuilding your plan" : "Each layout is built again from your answers."}
          </p>
        </Item>
      ) : null}
    </motion.div>
  );
}
