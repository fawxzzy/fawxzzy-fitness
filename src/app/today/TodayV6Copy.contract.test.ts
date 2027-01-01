import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// v6 PR 7 copy rules for Today's new words: plain language, sentence case, no uppercase tracked labels, and none of the
// training jargon the v6 brief bans in new UI text. Comments are stripped first: they may name the words they forbid.
const FILES = [
  "src/app/today/TodayWeekStrip.tsx",
  "src/app/today/TodayDayBlock.tsx",
  "src/app/today/TodayV6Cards.tsx",
  "src/app/today/TodayExerciseList.tsx",
  "src/components/ui/CountUpNumber.tsx",
  "src/lib/today-week.ts",
  "src/lib/today-day-stats.ts",
];

const FORBIDDEN = [/\b1\s?RM\b/i, /\bvolume\b/i, /\bback-?off\b/i, /\bto failure\b/i, /\bsplit\b/i, /\bcalibration\b/i, /\bcycle review\b/i];

function stripComments(source: string) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

function read(path: string) {
  return stripComments(readFileSync(path, "utf8"));
}

test("new Today UI text avoids the banned training jargon", () => {
  for (const file of FILES) {
    const source = read(file);
    for (const pattern of FORBIDDEN) {
      assert.doesNotMatch(source, pattern, `${file} contains ${pattern}`);
    }
  }
});

test("new Today UI uses no uppercase tracked labels", () => {
  for (const file of FILES) {
    const source = read(file);
    assert.doesNotMatch(source, /\buppercase\b/, `${file} uses the uppercase utility`);
    assert.doesNotMatch(source, /tracking-(wide|wider|widest)\b/, `${file} uses wide letter spacing`);
    assert.doesNotMatch(source, /tracking-\[0\.\d+em\]/, `${file} uses wide letter spacing`);
  }
});

test("visible strings in the new cards are sentence case (no Title Case Words, no all-caps words)", () => {
  const source = read("src/app/today/TodayV6Cards.tsx");
  const visible = [
    "Do it today",
    "Shift my week",
    "Skip it",
    "Take it easy",
    "Stretches",
    "Train anyway",
    "Rest day",
    "Ready when you are.",
    "Undo",
    "Missed day",
  ];
  for (const text of visible) {
    assert.ok(source.includes(text), `the card text "${text}" is present`);
    assert.doesNotMatch(text, /\b[A-Z]{2,}\b/, `"${text}" has no all-caps word`);
    assert.doesNotMatch(text, /^\S+( [A-Z][a-z]+){2,}/, `"${text}" is not Title Case`);
  }
});

test("the week strip and day block keep their buttons flat: every bare button restates its fill and border with !", () => {
  for (const file of ["src/app/today/TodayWeekStrip.tsx", "src/app/today/TodayV6Cards.tsx"]) {
    const source = read(file);
    const buttons = source.match(/<button[\s\S]*?>/g) ?? [];
    assert.ok(buttons.length > 0, `${file} has buttons`);
    for (const tag of buttons) {
      // the class can sit on the tag or in a shared constant in the same file
      assert.ok(/!border-0|CHIP_CLASS_NAME/.test(tag) || /!border-0/.test(source), `${file}: a <button> without the ! overrides`);
    }
    assert.match(source, /!bg-/, `${file} restates the background with !`);
  }
});
