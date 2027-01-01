"use client";

import { lazy, Suspense, useState, type ReactNode } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";

/**
 * The small cards around Today's day block (v6 PR 7): missed day, week shifted note, rest day and the first-time tip.
 * Plain words, sentence case, no jargon. Buttons restate background, border and shadow with `!` because the global
 * unlayered `button` rule paints every bare button (the same trap `TodayDayPicker` documents on its Switch day link).
 */

// The stretch library is large and only the rest card opens it, so it loads on demand.
const StretchLibraryPanel = lazy(
  () => import("@/components/stretch/StretchLibraryPanel").then((module) => ({ default: module.StretchLibraryPanel })),
);

const CHIP_CLASS_NAME =
  "inline-flex min-h-ds-target items-center justify-center rounded-ds-pill !border-0 px-4 text-[15px] font-semibold !shadow-none transition-colors duration-ds-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ds-accent-text/60 [-webkit-tap-highlight-color:transparent]";
const CHIP_PRIMARY_CLASS_NAME = "!bg-ds-accent-fill !text-white";
const CHIP_QUIET_CLASS_NAME = "!bg-ds-s3 !text-ds-ink";

function Chip({ children, primary = false, onClick, testId }: { children: ReactNode; primary?: boolean; onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={cn(CHIP_CLASS_NAME, primary ? CHIP_PRIMARY_CLASS_NAME : CHIP_QUIET_CLASS_NAME)}
    >
      {children}
    </button>
  );
}

/**
 * "You missed Monday: Push A" with three plain choices. Do it today previews the missed day (start it from the dock);
 * Shift my week moves the plan later by the days that went by (hidden for a rolling routine, which has no weekdays to
 * shift); Skip it lets the day go. Shift and Skip are undoable from the note or toast the caller shows.
 */
export function TodayMissedDayCard({
  weekdayLong,
  dayName,
  canShift,
  onDoItToday,
  onShiftWeek,
  onSkip,
}: {
  weekdayLong: string;
  dayName: string;
  canShift: boolean;
  onDoItToday: () => void;
  onShiftWeek: () => void;
  onSkip: () => void;
}) {
  return (
    <section
      data-today-missed-card="true"
      aria-label="Missed day"
      className="rounded-[18px] border-l-[3px] border-l-ds-amber bg-ds-s1 p-4"
    >
      <p className="m-0 text-ds-headline text-ds-ink">{`You missed ${weekdayLong}: ${dayName}`}</p>
      <p className="m-0 mt-0.5 text-ds-callout text-ds-secondary">No problem. What should happen to it?</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Chip primary onClick={onDoItToday} testId="today-missed-do-it">Do it today</Chip>
        {canShift ? <Chip onClick={onShiftWeek} testId="today-missed-shift">Shift my week</Chip> : null}
        <Chip onClick={onSkip} testId="today-missed-skip">Skip it</Chip>
      </div>
    </section>
  );
}

/** Stays on screen after Shift my week, with the Undo right there (a toast alone disappears). */
export function TodayShiftNote({ days, onUndo }: { days: number; onUndo: () => void }) {
  return (
    <div data-today-shift-note="true" role="status" className="flex items-center justify-between gap-2 rounded-[18px] bg-ds-s1 px-4 py-2">
      <span className="text-ds-callout text-ds-secondary">{`Week shifted by ${days} ${days === 1 ? "day" : "days"}.`}</span>
      <Chip onClick={onUndo} testId="today-shift-undo">Undo</Chip>
    </div>
  );
}

/**
 * Rest day: "Take it easy". Stretches opens the stretch library in a sheet; Train anyway opens the next training day to
 * preview, so the dock can start it (nothing about the schedule changes).
 */
export function TodayRestCard({ canTrainAnyway, onTrainAnyway }: { canTrainAnyway: boolean; onTrainAnyway: () => void }) {
  const [stretchesOpen, setStretchesOpen] = useState(false);
  return (
    <section data-today-rest-card="true" aria-label="Rest day" className="rounded-ds-card bg-ds-s1 p-4">
      <p className="m-0 text-ds-caption font-semibold text-ds-amber">Rest day</p>
      <h2 className="ds-display m-0 mt-1.5 text-ds-ink">Take it easy</h2>
      <p className="m-0 mt-2 text-ds-callout text-ds-secondary">
        Recovery is where the progress happens. A walk or some stretching is plenty.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Chip onClick={() => setStretchesOpen(true)} testId="today-rest-stretches">Stretches</Chip>
        {canTrainAnyway ? <Chip onClick={onTrainAnyway} testId="today-rest-train-anyway">Train anyway</Chip> : <span aria-hidden="true" />}
      </div>
      <Sheet open={stretchesOpen} title="Stretches" onClose={() => setStretchesOpen(false)}>
        <Suspense fallback={<p className="m-0 text-ds-callout text-ds-secondary">Loading stretches...</p>}>
          <StretchLibraryPanel context="detail" />
        </Suspense>
      </Sheet>
    </section>
  );
}

/** Shown until dismissed, on a training day, before the first finished workout. */
export function TodayFirstTimeTip({ onDismiss }: { onDismiss: () => void }) {
  return (
    <aside
      data-today-first-time-tip="true"
      aria-label="Tip"
      className="flex items-start gap-3 rounded-[18px] bg-ds-accent-fill/10 py-3 pl-4 pr-1"
    >
      <p className="m-0 min-w-0 flex-1 py-1 text-ds-callout text-ds-ink">
        <strong className="font-semibold">Ready when you are.</strong> Tap Start and I&rsquo;ll take you through one exercise at a time.
      </p>
      <button
        type="button"
        data-testid="today-tip-dismiss"
        aria-label="Dismiss tip"
        onClick={onDismiss}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full !border-0 !bg-transparent !text-ds-secondary !shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ds-accent-text/60 [-webkit-tap-highlight-color:transparent]"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5" />
        </svg>
      </button>
    </aside>
  );
}
