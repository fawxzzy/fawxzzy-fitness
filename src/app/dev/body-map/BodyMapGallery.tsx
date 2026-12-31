"use client";

import { useState, type ReactNode } from "react";
import { BodyMap, BodyMapPanel } from "@/components/body-map";
import {
  bodyMapStatesFromHeat,
  computeMuscleHeat,
  type BodyMapMuscleKey,
  type BodyMapMuscleStates,
  type MuscleHeatEntry,
} from "@/lib/body-map-muscles";

// Sets per muscle for the "from sets" figure: main muscle 1 per set, the others 1/2, four levels by share of the busiest.
const HEAT_SAMPLE: MuscleHeatEntry[] = [
  { muscles: ["chest", "shoulders", "triceps"], sets: 8 },
  { muscles: ["quads", "glutes"], sets: 5 },
  { muscles: ["abs"], sets: 1 },
];

const LIT: BodyMapMuscleStates = { chest: "on", shoulders: "on", biceps: "on", quads: "on", traps: "on", back: "on", glutes: "on" };

const HEAT_LEVELS: BodyMapMuscleStates = {
  chest: "heat4",
  shoulders: "heat3",
  abs: "heat2",
  quads: "heat1",
  biceps: "heat2",
  forearms: "heat1",
  calves: "heat3",
  obliques: "heat1",
};

function Figure({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="m-0 flex flex-col items-center gap-1.5 rounded-[1.25rem] bg-[rgb(var(--surface-1-rgb)/0.4)] px-2 py-3">
      <div className="w-[5.75rem]">{children}</div>
      <figcaption className="text-center text-[0.75rem] font-semibold text-[rgb(var(--text-muted))]">{caption}</figcaption>
    </figure>
  );
}

export function BodyMapGallery() {
  const [selected, setSelected] = useState<BodyMapMuscleKey[]>(["chest"]);
  const toggle = (key: BodyMapMuscleKey) =>
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  const computedHeat = bodyMapStatesFromHeat(computeMuscleHeat(HEAT_SAMPLE));

  return (
    <div data-body-map-gallery className="flex flex-col gap-4 px-1 text-[rgb(var(--text))]">
      <h1 className="m-0 text-xl font-bold">Body map</h1>

      <section aria-labelledby="bm-states" className="flex flex-col gap-2">
        <h2 id="bm-states" className="m-0 text-base font-semibold">States</h2>
        <div className="grid grid-cols-3 gap-2">
          <Figure caption="Front, idle"><BodyMap view="front" /></Figure>
          <Figure caption="Front, lit"><BodyMap view="front" muscles={LIT} /></Figure>
          <Figure caption="Back, lit"><BodyMap view="back" muscles={LIT} /></Figure>
        </div>
      </section>

      <section aria-labelledby="bm-heat" className="flex flex-col gap-2">
        <h2 id="bm-heat" className="m-0 text-base font-semibold">Heat, 1 to 4</h2>
        <div className="grid grid-cols-3 gap-2">
          <Figure caption="Front, levels 1-4"><BodyMap view="front" muscles={HEAT_LEVELS} /></Figure>
          <Figure caption="Back, levels 1-4"><BodyMap view="back" muscles={{ back: "heat4", traps: "heat3", glutes: "heat2", hamstrings: "heat1", triceps: "heat3", lowerback: "heat2" }} /></Figure>
          <Figure caption="From sets"><BodyMap view="front" muscles={computedHeat} /></Figure>
        </div>
      </section>

      <section aria-labelledby="bm-pick" className="flex flex-col gap-2">
        <h2 id="bm-pick" className="m-0 text-base font-semibold">Tap a muscle</h2>
        <p className="m-0 text-sm text-[rgb(var(--text-secondary))]">The first one you pick is the main muscle.</p>
        <BodyMapPanel muscles={selected} selectable onToggle={toggle} defaultView="front" />
      </section>
    </div>
  );
}
