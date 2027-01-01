import { BodyMap } from "@/components/body-map/BodyMap";
import { bodyMapStatesFromHeat, type BodyMapHeat } from "@/lib/body-map-muscles";

export const MUSCLE_HEAT_LEGEND = [
  { level: 1, label: "Light" },
  { level: 2, label: "Some" },
  { level: 3, label: "Lots" },
  { level: 4, label: "Most" },
] as const;

const LEGEND_OPACITY: Record<number, string> = { 1: "0.32", 2: "0.55", 3: "0.8", 4: "1" };

/** "This week, by muscle": the front and the back figure side by side, four heat levels, and the three most worked. */
export function MuscleHeatCard({ heat, mostWorkedText }: { heat: BodyMapHeat; mostWorkedText: string }) {
  const states = bodyMapStatesFromHeat(heat);
  return (
    <section data-history-section="muscle-heat" aria-label="This week, by muscle" className="grid gap-3 rounded-2xl border border-border px-4 py-3">
      <h2 className="m-0 text-base font-semibold text-text">This week, by muscle</h2>
      <div className="flex items-start justify-center gap-5">
        <div className="grid justify-items-center gap-1">
          <BodyMap view="front" muscles={states} animateFlip={false} className="h-[14rem] w-[6.7rem]" />
          <span className="text-xs text-muted">Front</span>
        </div>
        <div className="grid justify-items-center gap-1">
          <BodyMap view="back" muscles={states} animateFlip={false} className="h-[14rem] w-[6.7rem]" />
          <span className="text-xs text-muted">Back</span>
        </div>
      </div>
      <ul aria-label="Heat levels" className="m-0 flex list-none items-center justify-center gap-3 p-0 text-xs text-muted">
        {MUSCLE_HEAT_LEGEND.map((item) => (
          <li key={item.level} data-heat-legend={item.level} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-[rgb(var(--accent))]" style={{ opacity: LEGEND_OPACITY[item.level] }} />
            {item.label}
          </li>
        ))}
      </ul>
      <p data-history-most-worked className="m-0 text-center text-sm font-semibold text-text">{mostWorkedText}</p>
    </section>
  );
}
