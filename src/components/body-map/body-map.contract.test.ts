import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const bodyMapFiles = readdirSync(new URL(".", import.meta.url))
  .filter((name) => /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name))
  .map((name) => ({ name, source: read(`./${name}`) }));

test("the exercise sheet shows the body map first, built from the one muscle mapping", () => {
  const sheet = read("../ExerciseInfoSheet.tsx");
  assert.match(sheet, /import \{ BodyMapPanel \} from "@\/components\/body-map"/);
  assert.match(sheet, /import \{ resolveExerciseBodyMapMuscles \} from "@\/lib\/body-map-muscles"/);
  assert.match(sheet, /resolveExerciseBodyMapMuscles\(exercise\)\.ordered/);
  const bodyMap = sheet.indexOf("data-exercise-info-body-map");
  assert.ok(bodyMap > 0, "the sheet renders the body map panel");
  assert.ok(sheet.indexOf("<BodyMapPanel", bodyMap) > bodyMap);
  // The panel sits before the Overview panel in the non-stretch branch (the first thing under the sheet header).
  const firstAppPanelAfterHeader = sheet.indexOf("<AppPanel", sheet.indexOf("<>", sheet.indexOf("isStretchHub ? (")));
  assert.ok(firstAppPanelAfterHeader > 0 && firstAppPanelAfterHeader <= bodyMap, "the body map is the first panel in the sheet body");
});

test("muscle tags map to the 14 keys in ONE place, next to exercise-metadata.ts", () => {
  const mapping = read("../../lib/body-map-muscles.ts");
  assert.match(mapping, /const TAG_TO_KEYS/);
  for (const file of bodyMapFiles) {
    assert.equal(/TAG_TO_KEYS|front delts|hip flexors|upper traps/i.test(file.source), false, `${file.name} must not carry its own tag table`);
  }
  // The muscle-name list is declared once.
  const declarations = [mapping, ...bodyMapFiles.map((f) => f.source)].filter((source) => /BODY_MAP_MUSCLE_KEYS = \[/.test(source));
  assert.equal(declarations.length, 1);
  assert.ok(readdirSync(new URL("../../lib/", import.meta.url)).includes("exercise-metadata.ts"), "exercise-metadata.ts is the neighbour");
});

test("the path data says it comes from the preview and has no hard-coded colours", () => {
  const paths = read("./bodyMapPaths.ts");
  assert.match(paths, /preview/i);
  for (const file of bodyMapFiles) {
    assert.equal(/#[0-9a-f]{3,8}\b|rgba?\(\s*\d/i.test(file.source), false, `${file.name} takes colour from the theme tokens, not from hex or rgb literals`);
  }
});

test("the body map copy keeps to plain words and sentence case", () => {
  const banned = [/\b1\s?rm\b/i, /\bvolume\b/i, /back-?off/i, /to failure/i, /\bsplit\b/i, /calibration/i, /cycle review/i];
  for (const file of bodyMapFiles) {
    for (const re of banned) assert.equal(re.test(file.source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), false, `${file.name} shows ${re}`);
    assert.equal(/\buppercase\b|\btracking-/.test(file.source), false, `${file.name} has an uppercase tracked label`);
  }
});

test("the figure is side-effect free: no fetching, no storage, no clock", () => {
  for (const file of bodyMapFiles) {
    assert.equal(/\bfetch\(|localStorage|sessionStorage|Date\.now\(|new Date\(|supabase/i.test(file.source), false, file.name);
  }
});
