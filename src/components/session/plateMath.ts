/**
 * Plate math for barbell lifts (v6 PR 8, handoff 3.5): the plates to load on each side of the bar for a total weight.
 * Greedy from the heaviest plate, which is how a bar is actually loaded. Pure.
 */

const BAR_LB = 45;
const BAR_KG = 20;
const PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;
const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export type PlateBreakdown = {
  /** Plates per side, heaviest first. Empty for the empty bar. */
  plates: number[];
  /** Weight left over that no plate covers (per side), 0 when the total loads exactly. */
  leftoverPerSide: number;
};

export function isBarbellEquipment(equipment: string | null | undefined): boolean {
  return (equipment ?? "").trim().toLowerCase() === "barbell";
}

/** Null when the weight is below the bar (nothing sensible to show). */
export function computePlates(totalWeight: number, unit: "lbs" | "kg"): PlateBreakdown | null {
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
    return null;
  }
  const bar = unit === "kg" ? BAR_KG : BAR_LB;
  const catalog = unit === "kg" ? PLATES_KG : PLATES_LB;
  let side = (totalWeight - bar) / 2;
  if (side < 0) {
    return null;
  }
  const plates: number[] = [];
  for (const plate of catalog) {
    while (side >= plate - 1e-9) {
      plates.push(plate);
      side -= plate;
    }
  }
  return { plates, leftoverPerSide: side > 0.01 ? Math.round(side * 100) / 100 : 0 };
}

/** "Each side: 45 + 25 lbs", "Empty bar", or null when the weight is not on a bar. */
export function describePlates(totalWeight: number, unit: "lbs" | "kg"): string | null {
  const breakdown = computePlates(totalWeight, unit);
  if (!breakdown) {
    return null;
  }
  if (breakdown.plates.length === 0 && breakdown.leftoverPerSide === 0) {
    return "Empty bar";
  }
  const list = breakdown.plates.join(" + ");
  const tail = breakdown.leftoverPerSide > 0 ? " (round to the nearest plate)" : "";
  return `Each side: ${list || "no plates"} ${unit}${tail}`;
}
