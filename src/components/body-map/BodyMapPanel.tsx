"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import {
  BODY_MAP_MUSCLE_LABELS,
  bodyMapStatesFromMuscles,
  pickBodyMapSide,
  type BodyMapMuscleKey,
  type BodyMapMuscleStates,
  type BodyMapSideKey,
} from "@/lib/body-map-muscles";
import { BodyMap } from "./BodyMap";

export type BodyMapPanelProps = {
  /** The lit muscles, in order: the first one is the main muscle. Drives both the figure and the tags. */
  muscles: readonly BodyMapMuscleKey[];
  /** Overrides the draw states (for example heat levels). The tags still come from `muscles`. */
  states?: BodyMapMuscleStates;
  /** Which figure to start on; by default the side that holds most of `muscles`. */
  defaultView?: BodyMapSideKey;
  /** Controlled figure; pair with `onViewChange`. */
  view?: BodyMapSideKey;
  onViewChange?: (view: BodyMapSideKey) => void;
  /** Makes every muscle tappable; the caller owns the list and updates `muscles` in `onToggle`. */
  selectable?: boolean;
  onToggle?: (muscle: BodyMapMuscleKey) => void;
  /** Hide the tags under the figure. */
  hideTags?: boolean;
  className?: string;
};

function FlipIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" />
    </svg>
  );
}

/**
 * The body figure with its two companions: a "Show back / Show front" button that turns the figure, and the muscle tags
 * under it with the first one marked as the main muscle. Side-effect free; the parent supplies the muscles.
 */
export function BodyMapPanel({
  muscles,
  states,
  defaultView,
  view: controlledView,
  onViewChange,
  selectable = false,
  onToggle,
  hideTags = false,
  className,
}: BodyMapPanelProps) {
  const [ownView, setOwnView] = useState<BodyMapSideKey>(() => defaultView ?? pickBodyMapSide(muscles));
  const view = controlledView ?? ownView;
  const nextView: BodyMapSideKey = view === "front" ? "back" : "front";

  const flip = () => {
    if (controlledView === undefined) setOwnView(nextView);
    onViewChange?.(nextView);
  };

  return (
    <div className={cn("flex flex-col items-center gap-3", className)} data-body-map-panel>
      <div className="flex w-full max-w-[9.5rem] flex-col items-center gap-2 rounded-[1.25rem] bg-[rgb(var(--surface-1-rgb)/0.4)] px-2 pb-2.5 pt-3.5">
        <BodyMap
          view={view}
          muscles={states ?? bodyMapStatesFromMuscles(muscles)}
          selectable={selectable}
          onToggle={onToggle}
          className="h-[14.5rem] w-[6.9rem]"
        />
        <button
          type="button"
          onClick={flip}
          aria-label={`Show the ${nextView} of the body`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[rgb(var(--surface-3-rgb)/0.5)] px-3.5 text-[0.8rem] font-semibold text-[rgb(var(--text-secondary))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[rgb(var(--accent))]"
        >
          <FlipIcon />
          {view === "front" ? "Show back" : "Show front"}
        </button>
      </div>
      {hideTags || muscles.length === 0 ? null : (
        <ul aria-label="Muscles" className="m-0 flex list-none flex-wrap justify-center gap-1.5 p-0">
          {muscles.map((key, index) => (
            <li
              key={key}
              data-main={index === 0 ? "true" : undefined}
              className={cn(
                "rounded-full px-2.5 py-1 text-[0.8rem] font-semibold",
                index === 0
                  ? "bg-[rgb(var(--accent)/0.16)] text-[rgb(var(--accent))]"
                  : "bg-[rgb(var(--surface-3-rgb)/0.5)] text-[rgb(var(--text-secondary))]",
              )}
            >
              {BODY_MAP_MUSCLE_LABELS[key]}
              {index === 0 ? <span className="sr-only"> (main)</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
