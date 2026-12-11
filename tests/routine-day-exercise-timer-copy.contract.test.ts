import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ROUTINE_DAY_EXERCISE_TIMER_CARRY_TOKENS,
  ROUTINE_DAY_EXERCISE_WRITE_SITES,
} from "@/lib/routine-day-exercise-copy-sites";
import { ROUTINE_DAY_EXERCISE_TIMER_COLUMNS } from "@/lib/routine-day-exercise-timer";

// Contract (2026-12-11): every code path that writes new routine_day_exercises rows is registered in
// src/lib/routine-day-exercise-copy-sites.ts, and every COPY carries the Exercise Timer setup (select + insert).
// The source scan is the guard against a new copy path: an insert that is not registered fails here.

const root = path.resolve(import.meta.dirname, "..");
const TABLE_INSERT = /\.from\(\s*["'`]routine_day_exercises["'`]\s*\)/gu;
const HELPER_CALLS = /\b(insertRoutineDayExerciseAtEnd|insertRoutineDayExerciseCopiesWithCompat)\s*(?:<[^>]*>)?\(/gu;
const TOP_LEVEL_DECLARATION = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)|const\s+(\w+)\s*[:=])/u;

function read(file: string) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

function listSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(relative));
    else if (/\.(ts|tsx)$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) files.push(relative);
  }
  return files;
}

/** Top-level declaration that encloses `index` (nearest unindented function/const line above it). */
function ownerAt(source: string, index: number) {
  const lines = source.slice(0, index).split("\n");
  for (let line = lines.length - 1; line >= 0; line -= 1) {
    const match = TOP_LEVEL_DECLARATION.exec(lines[line] ?? "");
    if (match) return match[1] ?? match[2] ?? "<anonymous>";
  }
  return "<module>";
}

/** Body of a top-level declaration: from its line to the next top-level declaration. */
function ownerBody(file: string, owner: string) {
  const lines = read(file).split("\n");
  const start = lines.findIndex((line) => {
    const match = TOP_LEVEL_DECLARATION.exec(line);
    return match && (match[1] ?? match[2]) === owner;
  });
  assert.notEqual(start, -1, `${file}: no top-level declaration named ${owner} (registry is stale)`);
  let end = start + 1;
  while (end < lines.length && !TOP_LEVEL_DECLARATION.test(lines[end] ?? "")) end += 1;
  return lines.slice(start, end).join("\n");
}

function findWriteSites() {
  const found = new Set<string>();
  for (const file of listSourceFiles("src")) {
    const source = read(file);
    for (const match of source.matchAll(TABLE_INSERT)) {
      const statementEnd = source.indexOf(";", match.index);
      const chain = source.slice(match.index, statementEnd === -1 ? undefined : statementEnd);
      if (/\.(insert|upsert)\(/u.test(chain)) found.add(`${file}#${ownerAt(source, match.index ?? 0)}`);
    }
    for (const match of source.matchAll(HELPER_CALLS)) {
      const before = source.slice(Math.max(0, (match.index ?? 0) - 16), match.index);
      if (/function\s*$/u.test(before)) continue; // the helper's own definition
      found.add(`${file}#${ownerAt(source, match.index ?? 0)}`);
    }
  }
  return found;
}

test("every insert into routine_day_exercises is registered, and the registry has no stale entry", () => {
  const found = findWriteSites();
  const registered = new Set(ROUTINE_DAY_EXERCISE_WRITE_SITES.map((site) => `${site.file}#${site.owner}`));
  const unregistered = [...found].filter((site) => !registered.has(site)).sort();
  const stale = [...registered].filter((site) => !found.has(site)).sort();
  assert.deepEqual(
    unregistered,
    [],
    "New routine_day_exercises write site(s): add them to src/lib/routine-day-exercise-copy-sites.ts (a copy must carry the Exercise Timer setup).",
  );
  assert.deepEqual(stale, [], "Registered site(s) no longer write routine_day_exercises rows: update the registry.");
});

test("every copy reads its source rows with the timer columns", () => {
  const copies = ROUTINE_DAY_EXERCISE_WRITE_SITES.filter((site) => site.kind === "copy");
  assert.ok(copies.length >= 3, "duplicate routine, legacy day clone and plan clone are all copies");
  for (const site of copies) {
    assert.ok(site.source, `${site.owner}: a copy must name where its source rows are selected`);
    const body = ownerBody(site.source.file, site.source.owner);
    if (site.source.select === "*") {
      assert.match(body, /\.from\(\s*["'`]routine_day_exercises["'`]\s*\)\s*\.select\(\s*["'`]\*["'`]\s*\)/u, `${site.source.owner} selects *`);
      continue;
    }
    assert.ok(body.includes(site.source.select), `${site.source.owner} must select with ${site.source.select}`);
    if (site.source.select === "ROUTINE_DAY_EXERCISE_TIMER_SELECT") continue;
    const fileSource = read(site.source.file);
    const declaration = new RegExp(`const\\s+${site.source.select}\\s*=([\\s\\S]*?);`, "u").exec(fileSource);
    assert.ok(declaration, `${site.source.file}: ${site.source.select} is declared in the same file`);
    const initializer = declaration[1] ?? "";
    assert.ok(
      initializer.includes("ROUTINE_DAY_EXERCISE_TIMER_SELECT")
        || ROUTINE_DAY_EXERCISE_TIMER_COLUMNS.every((column) => initializer.includes(column)),
      `${site.source.select} must include the timer columns (ROUTINE_DAY_EXERCISE_TIMER_SELECT)`,
    );
  }
});

test("every copy writes the timer setup into the rows it inserts", () => {
  for (const site of ROUTINE_DAY_EXERCISE_WRITE_SITES.filter((entry) => entry.kind === "copy")) {
    const body = ownerBody(site.file, site.owner);
    assert.ok(
      ROUTINE_DAY_EXERCISE_TIMER_CARRY_TOKENS.some((token) => body.includes(token)),
      `${site.file} ${site.owner} copies rows without the Exercise Timer setup (use pickRoutineDayExerciseTimerCopyValues)`,
    );
  }
});

test("the shared copy insert only drops the timer columns when the database lacks them", () => {
  for (const site of ROUTINE_DAY_EXERCISE_WRITE_SITES.filter((entry) => entry.kind === "copy-helper")) {
    const body = ownerBody(site.file, site.owner);
    assert.match(body, /isMissingRoutineDayExerciseTimerColumnError\(/u);
    assert.match(body, /omitRoutineDayExerciseTimerColumns\(/u);
  }
});
