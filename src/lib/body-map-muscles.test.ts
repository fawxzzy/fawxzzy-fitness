import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BODY_MAP_PATHS } from "../components/body-map/bodyMapPaths.ts";
import {
  BODY_MAP_MUSCLE_KEYS,
  BODY_MAP_MUSCLE_LABELS,
  BODY_MAP_MUSCLE_SIDES,
  bodyMapStatesFromHeat,
  bodyMapStatesFromMuscles,
  bucketMuscleLoad,
  computeMuscleHeat,
  computeMuscleSetLoad,
  mapMuscleTagToBodyMapKeys,
  pickBodyMapSide,
  resolveExerciseBodyMapMuscles,
  type BodyMapMuscleKey,
} from "./body-map-muscles.ts";

const DAY = 86_400_000;

test("there are 14 muscle keys, each with a plain label and a side", () => {
  assert.equal(BODY_MAP_MUSCLE_KEYS.length, 14);
  assert.equal(new Set(BODY_MAP_MUSCLE_KEYS).size, 14);
  for (const key of BODY_MAP_MUSCLE_KEYS) {
    assert.ok(BODY_MAP_MUSCLE_LABELS[key].length > 0, key);
    assert.ok(BODY_MAP_MUSCLE_SIDES[key].length > 0, key);
  }
});

test("the declared sides match the generated path data, and every key is drawn at least once", () => {
  for (const side of ["front", "back"] as const) {
    const drawn = new Set(BODY_MAP_PATHS[side].map(([key]) => key));
    for (const key of BODY_MAP_MUSCLE_KEYS) {
      assert.equal(drawn.has(key), BODY_MAP_MUSCLE_SIDES[key].includes(side), `${key} on ${side}`);
    }
  }
  const everywhere = new Set([...BODY_MAP_PATHS.front, ...BODY_MAP_PATHS.back].map(([key]) => key));
  assert.equal(everywhere.size, 14);
});

test("the paths are the preview's data: a viewBox of 200x420 and the left half mirrored onto the right", () => {
  const source = readFileSync(new URL("../components/body-map/bodyMapPaths.ts", import.meta.url), "utf8");
  assert.match(source, /preview/i, "the file says where the paths come from");
  assert.match(source, /BODY_MAP_VIEWBOX = "0 0 200 420"/);
  // Chest is drawn as two halves (left and right), which is what the mirror produced.
  assert.equal(BODY_MAP_PATHS.front.filter(([key]) => key === "chest").length, 2);
});

test("catalog tags map to body-map keys", () => {
  const cases: Array<[string, BodyMapMuscleKey[]]> = [
    ["chest", ["chest"]],
    ["front delts", ["shoulders"]],
    ["Side Delts", ["shoulders"]],
    ["rear delts", ["shoulders"]],
    ["lats", ["back"]],
    ["upper back", ["back"]],
    ["mid back", ["back"]],
    ["upper traps", ["traps"]],
    ["lower back", ["lowerback"]],
    ["lower_back", ["lowerback"]],
    ["core", ["abs"]],
    ["hips", ["glutes"]],
    ["abductors", ["glutes"]],
    ["hip flexors", ["quads"]],
    ["adductors", ["quads"]],
    ["quads", ["quads"]],
    ["hamstrings", ["hamstrings"]],
    ["calves", ["calves"]],
    ["  Forearms ", ["forearms"]],
  ];
  for (const [tag, expected] of cases) assert.deepEqual(mapMuscleTagToBodyMapKeys(tag), expected, tag);
});

test("comma lists split, repeat tags collapse, and tags with no drawable muscle give nothing", () => {
  assert.deepEqual(mapMuscleTagToBodyMapKeys("chest, triceps"), ["chest", "triceps"]);
  assert.deepEqual(mapMuscleTagToBodyMapKeys("front delts, side delts"), ["shoulders"]);
  for (const tag of ["cardio", "recovery", "full body", "", "  ", "banana"]) assert.deepEqual(mapMuscleTagToBodyMapKeys(tag), [], tag);
  assert.deepEqual(mapMuscleTagToBodyMapKeys(null), []);
  assert.deepEqual(mapMuscleTagToBodyMapKeys(undefined), []);
});

test("every tag the exercise catalog uses is either mapped or deliberately not drawable", () => {
  const catalog = JSON.parse(readFileSync(new URL("../../supabase/data/global_exercises_canonical.json", import.meta.url), "utf8")) as unknown;
  const rows: Array<Record<string, unknown>> = Array.isArray(catalog)
    ? (catalog as Array<Record<string, unknown>>)
    : (Object.values(catalog as Record<string, unknown>).find(Array.isArray) as Array<Record<string, unknown>> | undefined) ?? [];
  assert.ok(rows.length > 0, "the catalog has rows");
  const notDrawable = new Set(["cardio", "recovery", "full body", "mobility", "stretch"]);
  const unmapped = new Set<string>();
  for (const row of rows) {
    const tags = [row.primary_muscle, ...(Array.isArray(row.primary_muscles) ? row.primary_muscles : []), ...(Array.isArray(row.secondary_muscles) ? row.secondary_muscles : [])];
    for (const tag of tags) {
      if (typeof tag !== "string") continue;
      for (const piece of tag.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean)) {
        if (mapMuscleTagToBodyMapKeys(piece).length === 0 && !notDrawable.has(piece)) unmapped.add(piece);
      }
    }
  }
  assert.deepEqual([...unmapped].sort(), [], "add the new tag to TAG_TO_KEYS in body-map-muscles.ts (the one mapping place)");
});

test("an exercise resolves primary tags first, then secondary, without repeats; the first is the main muscle", () => {
  const resolved = resolveExerciseBodyMapMuscles({
    primary_muscle: "chest, triceps",
    primary_muscles: ["chest"],
    secondary_muscles: ["front delts", "triceps", "core"],
  });
  assert.equal(resolved.main, "chest");
  assert.deepEqual(resolved.others, ["triceps", "shoulders", "abs"]);
  assert.deepEqual(resolved.ordered, ["chest", "triceps", "shoulders", "abs"]);
});

test("an exercise with only the text tag, only secondary tags, or nothing mappable still resolves", () => {
  assert.deepEqual(resolveExerciseBodyMapMuscles({ primary_muscle: "Quads" }).ordered, ["quads"]);
  assert.equal(resolveExerciseBodyMapMuscles({ secondary_muscles: ["calves"] }).main, "calves");
  const cardio = resolveExerciseBodyMapMuscles({ primary_muscle: "cardio", secondary_muscles: [] });
  assert.equal(cardio.main, null);
  assert.deepEqual(cardio.ordered, []);
  assert.equal(resolveExerciseBodyMapMuscles(null).main, null);
});

test("the figure to start on is the side that holds most of the muscles", () => {
  assert.equal(pickBodyMapSide(["chest", "biceps"]), "front");
  assert.equal(pickBodyMapSide(["back", "triceps", "lowerback"]), "back");
  assert.equal(pickBodyMapSide(["hamstrings", "glutes", "quads"]), "back");
  assert.equal(pickBodyMapSide([]), "front");
  // A tie goes to the side of the main (first) muscle.
  assert.equal(pickBodyMapSide(["glutes", "chest"]), "back");
  assert.equal(pickBodyMapSide(["chest", "glutes"]), "front");
  // Muscles on both sides count on both.
  assert.equal(pickBodyMapSide(["shoulders"]), "front");
});

test("heat: the main muscle counts 1 per set and the others 1/2", () => {
  const load = computeMuscleSetLoad([{ muscles: ["chest", "triceps", "shoulders"], sets: 4 }]);
  assert.deepEqual(load, { chest: 4, triceps: 2, shoulders: 2 });
  const two = computeMuscleSetLoad([
    { muscles: ["chest", "triceps"], sets: 3 },
    { muscles: ["triceps", "chest"], sets: 2 },
  ]);
  assert.deepEqual(two, { chest: 3 + 1, triceps: 1.5 + 2 });
});

test("heat: a muscle listed twice in one entry counts once, and zero or bad set counts are ignored", () => {
  assert.deepEqual(computeMuscleSetLoad([{ muscles: ["chest", "chest"], sets: 2 }]), { chest: 2 });
  assert.deepEqual(computeMuscleSetLoad([{ muscles: ["chest"], sets: 0 }, { muscles: ["abs"], sets: -3 }, { muscles: ["abs"], sets: Number.NaN }]), {});
});

test("heat buckets: four levels by share of the busiest muscle", () => {
  const heat = bucketMuscleLoad({ chest: 100, shoulders: 75, biceps: 74.9, triceps: 50, forearms: 49.9, abs: 25, obliques: 24.9, back: 1 });
  assert.equal(heat.chest, 4);
  assert.equal(heat.shoulders, 3, "share 0.75 is the top of level 3");
  assert.equal(heat.biceps, 3);
  assert.equal(heat.triceps, 2, "share 0.5 is the top of level 2");
  assert.equal(heat.forearms, 2);
  assert.equal(heat.abs, 1, "share 0.25 is the top of level 1");
  assert.equal(heat.obliques, 1);
  assert.equal(heat.back, 1, "anything above zero is at least level 1");
  assert.equal(heat.traps, undefined, "an untouched muscle has no heat");
});

test("heat buckets: nothing to bucket gives no heat, and a lone muscle is level 4", () => {
  assert.deepEqual(bucketMuscleLoad({}), {});
  assert.deepEqual(bucketMuscleLoad({ chest: 0 }), {});
  assert.deepEqual(bucketMuscleLoad({ glutes: 3 }), { glutes: 4 });
});

test("heat over a window leaves out sets outside it and sets with no date; the window is passed in, not read from the clock", () => {
  const now = Date.UTC(2026, 11, 31, 12);
  const entries = [
    { muscles: ["chest"] as BodyMapMuscleKey[], sets: 8, at: new Date(now - 1 * DAY) },
    { muscles: ["quads"] as BodyMapMuscleKey[], sets: 8, at: now - 7 * DAY },
    { muscles: ["abs"] as BodyMapMuscleKey[], sets: 8, at: new Date(now - 8 * DAY).toISOString() },
    { muscles: ["calves"] as BodyMapMuscleKey[], sets: 8 },
    { muscles: ["back"] as BodyMapMuscleKey[], sets: 8, at: new Date(now + DAY) },
  ];
  assert.deepEqual(computeMuscleSetLoad(entries, { now, days: 7 }), { chest: 8 }, "7 days back is outside the window, the future and undated are out");
  assert.deepEqual(computeMuscleSetLoad(entries, { now, days: 9 }), { chest: 8, quads: 8, abs: 8 });
  assert.deepEqual(computeMuscleHeat(entries, { now, days: 9 }), { chest: 4, quads: 4, abs: 4 });
  assert.equal(Object.keys(computeMuscleSetLoad(entries)).length, 5, "no window means every entry counts");
});

test("draw states: lit muscles are on; heat levels become heat1 to heat4", () => {
  assert.deepEqual(bodyMapStatesFromMuscles(["chest", "triceps"]), { chest: "on", triceps: "on" });
  assert.deepEqual(bodyMapStatesFromHeat({ chest: 4, quads: 1, abs: 2, back: 3 }), { chest: "heat4", abs: "heat2", back: "heat3", quads: "heat1" });
});

test("the result is repeatable: same input, same output", () => {
  const entries = [{ muscles: ["chest", "triceps"] as BodyMapMuscleKey[], sets: 5 }];
  assert.deepEqual(computeMuscleHeat(entries), computeMuscleHeat(entries));
});
