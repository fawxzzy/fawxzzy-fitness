"use client";

import { motion, useReducedMotion } from "motion/react";
import { getBuildPercent, type BuildStage } from "../reveal.ts";

const RING_RADIUS = 54;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function CheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * The building screen (version 6, handoff section 3.3): a progress ring with a percent, the current step as a live
 * line, and a check list whose items pop as they complete. `shown` is how many stages the screen has revealed; the
 * parent only ever moves it toward the number of stages the app really has, so this view never runs ahead of the work.
 * Under reduced motion the ring and the pop are instant.
 */
export function PlanBuildingView({ stages, shown }: { stages: BuildStage[]; shown: number }) {
  const reduceMotion = Boolean(useReducedMotion());
  const total = stages.length;
  const percent = getBuildPercent(shown, total);
  const finished = shown >= total;
  const liveLine = finished ? "Your plan is ready" : stages[Math.max(shown, 0)]?.doing ?? "";

  return (
    <div data-plan-building="true" data-build-percent={percent} className="flex flex-col items-center px-1 pb-2 pt-4 text-center">
      <div className="relative h-[132px] w-[132px]">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={RING_RADIUS} fill="none" strokeWidth="7" className="stroke-ds-s3" />
          <motion.circle
            cx="60"
            cy="60"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            className="stroke-ds-accent-text"
            strokeDasharray={RING_LENGTH}
            initial={reduceMotion ? false : { strokeDashoffset: RING_LENGTH }}
            animate={{ strokeDashoffset: RING_LENGTH * (1 - percent / 100) }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className="text-[2rem] font-extrabold leading-none tabular-nums text-ds-ink" aria-hidden="true">
            {percent}
            <small className="ml-0.5 text-base font-bold text-ds-secondary">%</small>
          </span>
        </div>
        <span className="sr-only" role="progressbar" aria-label="Building your plan" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
      </div>

      <h2 className="mt-4 text-ds-headline text-ds-ink">Building your plan</h2>
      <p className="mt-1 min-h-[20px] text-ds-callout text-ds-secondary" aria-live="polite" data-build-live-line="true">
        {liveLine}
      </p>

      <ul className="mt-5 w-full max-w-[360px] space-y-2 text-left" aria-label="Building steps">
        {stages.map((stage, index) => {
          const done = index < shown;
          const current = index === shown && !finished;
          return (
            <li
              key={stage.id}
              data-build-stage={stage.id}
              data-state={done ? "done" : current ? "current" : "waiting"}
              className={`flex min-h-[28px] items-center gap-3 text-ds-callout ${done ? "text-ds-ink" : current ? "text-ds-secondary" : "text-ds-muted"}`}
            >
              <span
                className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border ${done ? "border-transparent bg-ds-accent-fill text-ds-ink" : current ? "border-ds-accent-text/60" : "border-ds-s4"}`}
              >
                {done ? (
                  <motion.span
                    className="grid place-items-center"
                    initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 22 }}
                  >
                    <CheckIcon />
                  </motion.span>
                ) : null}
              </span>
              <span>{done ? stage.done : stage.doing}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
