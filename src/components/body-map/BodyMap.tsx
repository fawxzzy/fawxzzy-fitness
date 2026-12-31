"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import {
  BODY_MAP_MUSCLE_LABELS,
  BODY_MAP_MUSCLE_KEYS,
  type BodyMapMuscleKey,
  type BodyMapMuscleState,
  type BodyMapMuscleStates,
  type BodyMapSideKey,
} from "@/lib/body-map-muscles";
import {
  BODY_MAP_PATHS,
  BODY_MAP_SILHOUETTE_BODY,
  BODY_MAP_SILHOUETTE_HEAD,
  BODY_MAP_SILHOUETTE_NECK,
  BODY_MAP_VIEWBOX,
} from "./bodyMapPaths";

/** The flip turns the figure around its vertical axis; the brief and the preview both use 460 ms. */
export const BODY_MAP_FLIP_MS = 460;

/**
 * Colour comes from the theme tokens, so it re-themes for free: idle is currentColor at 17%, "on" and the heat levels
 * use the accent, the gap between muscles is the page background.
 */
const MUSCLE_BASE_CLASS =
  "[stroke:rgb(var(--bg))] [stroke-width:1.5] [stroke-linejoin:round] transition-[fill,fill-opacity,filter,stroke] duration-200 motion-reduce:transition-none";

const STATE_CLASS: Record<BodyMapMuscleState, string> = {
  idle: "fill-current [fill-opacity:0.17]",
  on: "fill-[rgb(var(--accent))] [fill-opacity:1] [filter:drop-shadow(0_0_5px_rgb(var(--accent)/0.45))]",
  heat1: "fill-[rgb(var(--accent))] [fill-opacity:0.32]",
  heat2: "fill-[rgb(var(--accent))] [fill-opacity:0.55]",
  heat3: "fill-[rgb(var(--accent))] [fill-opacity:0.8]",
  heat4: "fill-[rgb(var(--accent))] [fill-opacity:1]",
};

/** Hover and focus outlines only exist on a selectable figure. Hover also lifts an idle muscle to 32%. */
const SELECTABLE_CLASS =
  "group-hover/mu:[stroke:rgb(var(--accent)/0.65)] group-focus-visible/mu:[stroke:rgb(var(--accent))] group-focus-visible/mu:[stroke-width:2.5]";
const SELECTABLE_IDLE_HOVER_CLASS = "group-hover/mu:[fill-opacity:0.32]";

export type BodyMapProps = {
  /** Which figure to draw. */
  view: BodyMapSideKey;
  /** Draw state per muscle; a muscle that is not listed is idle. */
  muscles?: BodyMapMuscleStates;
  /** Makes every muscle on this figure a button (role=button, aria-pressed, Enter or Space). */
  selectable?: boolean;
  /** Called with the muscle key when a selectable muscle is tapped or activated from the keyboard. */
  onToggle?: (muscle: BodyMapMuscleKey) => void;
  /** Spoken description; a default one is built from the lit muscles. */
  label?: string;
  className?: string;
  /** Turn the figure when `view` changes (skipped under reduced motion). Default true. */
  animateFlip?: boolean;
};

function describeFigure(view: BodyMapSideKey, states: BodyMapMuscleStates) {
  const lit = BODY_MAP_MUSCLE_KEYS.filter((key) => states[key] && states[key] !== "idle").map((key) => BODY_MAP_MUSCLE_LABELS[key].toLowerCase());
  const side = view === "front" ? "Front of body" : "Back of body";
  return lit.length > 0 ? `${side}, highlighting ${lit.join(", ")}` : side;
}

/**
 * The shared body figure (viewBox 200x420). Side-effect free: it never fetches, and a muscle is only a button when the
 * caller asks for `selectable`. Both halves of a muscle are ONE button, so a screen reader and the Tab key meet each muscle once.
 */
export function BodyMap({ view, muscles, selectable = false, onToggle, label, className, animateFlip = true }: BodyMapProps) {
  const states = muscles ?? {};
  const svgRef = useRef<SVGSVGElement | null>(null);
  const previousView = useRef(view);

  // Muscles in the order the generated data first draws them, each with every one of its halves.
  const groups = useMemo(() => {
    const byKey = new Map<BodyMapMuscleKey, string[]>();
    for (const [key, d] of BODY_MAP_PATHS[view]) {
      byKey.set(key, [...(byKey.get(key) ?? []), d]);
    }
    return Array.from(byKey.entries());
  }, [view]);

  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    const svg = svgRef.current;
    if (!animateFlip || !svg || typeof svg.animate !== "function") return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    svg.animate(
      [
        { transform: "perspective(700px) rotateY(-90deg)", opacity: 0.2 },
        { transform: "none", opacity: 1 },
      ],
      { duration: BODY_MAP_FLIP_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
    );
  }, [animateFlip, view]);

  const onKeyDown = (key: BodyMapMuscleKey) => (event: KeyboardEvent<SVGGElement>) => {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
    event.preventDefault();
    onToggle?.(key);
  };

  const figureLabel = label ?? describeFigure(view, states);

  return (
    <svg
      ref={svgRef}
      viewBox={BODY_MAP_VIEWBOX}
      data-body-map-view={view}
      role={selectable ? "group" : "img"}
      aria-label={selectable ? `${figureLabel}. Tap a muscle.` : figureLabel}
      className={cn("block h-auto w-full overflow-visible text-[rgb(var(--text-secondary))]", className)}
    >
      <g aria-hidden="true" className="fill-current [fill-opacity:0.075]">
        <ellipse {...BODY_MAP_SILHOUETTE_HEAD} />
        <path d={BODY_MAP_SILHOUETTE_NECK} />
        <path d={BODY_MAP_SILHOUETTE_BODY} />
      </g>
      {groups.map(([key, paths]) => {
        const state = states[key] ?? "idle";
        const paint = cn(
          MUSCLE_BASE_CLASS,
          STATE_CLASS[state],
          selectable ? SELECTABLE_CLASS : undefined,
          selectable && state === "idle" ? SELECTABLE_IDLE_HOVER_CLASS : undefined,
        );
        return selectable ? (
          <g
            key={key}
            data-muscle={key}
            data-state={state}
            role="button"
            tabIndex={0}
            aria-pressed={state === "on"}
            aria-label={BODY_MAP_MUSCLE_LABELS[key]}
            onClick={() => onToggle?.(key)}
            onKeyDown={onKeyDown(key)}
            className="group/mu cursor-pointer outline-none [-webkit-tap-highlight-color:transparent]"
          >
            {paths.map((d, index) => (
              <path key={index} d={d} className={paint} />
            ))}
          </g>
        ) : (
          <g key={key} data-muscle={key} data-state={state}>
            {paths.map((d, index) => (
              <path key={index} d={d} className={paint} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
