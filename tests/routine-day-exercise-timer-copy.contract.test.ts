import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ROUTINE_DAY_EXERCISE_TABLE_REFERENCES,
  ROUTINE_DAY_EXERCISE_TIMER_CARRY_TOKENS,
  ROUTINE_DAY_EXERCISE_WRITE_SITES,
} from "@/lib/routine-day-exercise-copy-sites";
import { ROUTINE_DAY_EXERCISE_TIMER_COLUMNS } from "@/lib/routine-day-exercise-timer";

// Contract (2026-12-11): every code path that writes new routine_day_exercises rows is registered in
// src/lib/routine-day-exercise-copy-sites.ts, and every COPY carries the Exercise Timer setup (select + insert).
// The source scan is the guard against a new copy path: an insert that is not registered fails here.
// All checks run on code with comments blanked out, so a token or insert that only appears in a comment counts as absent.

const root = path.resolve(import.meta.dirname, "..");
const TABLE_NAME = /["'`]routine_day_exercises["'`]/gu;
const TABLE_FROM_BEFORE = /\.from\(\s*$/u;
const QUERY_OPERATION = /^\s*\)\s*\.(select|insert|upsert|update|delete)\s*(?:<[^>]*>)?\(/u;
const HELPER_CALLS = /\b(insertRoutineDayExerciseAtEnd|insertRoutineDayExerciseCopiesWithCompat)\s*(?:<[^>]*>)?\(/gu;
const TOP_LEVEL_DECLARATION =
  /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)|const\s+(\w+)\s*[:=]|type\s+(\w+)\s*[<=]|interface\s+(\w+)\b)/u;
const STRING_OR_COMMENT = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu;

/** Blanks comments (keeping line breaks, so line positions stay the same); string and template literals are kept. */
function stripComments(source: string) {
  return source.replace(STRING_OR_COMMENT, (token) =>
    token.startsWith("/") ? token.replace(/[^\n]/gu, " ") : token);
}

function read(file: string) {
  return stripComments(fs.readFileSync(path.join(root, file), "utf8"));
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

function declarationName(match: RegExpExecArray) {
  return match[1] ?? match[2] ?? match[3] ?? match[4] ?? "<anonymous>";
}

/** Top-level declaration that encloses `index` (nearest unindented function/const/type line above it). */
function ownerAt(source: string, index: number) {
  const lines = source.slice(0, index).split("\n");
  for (let line = lines.length - 1; line >= 0; line -= 1) {
    const match = TOP_LEVEL_DECLARATION.exec(lines[line] ?? "");
    if (match) return declarationName(match);
  }
  return "<module>";
}

/** Body of a top-level declaration: from its line to the next top-level declaration. */
function ownerBody(file: string, owner: string) {
  const lines = read(file).split("\n");
  const start = lines.findIndex((line) => {
    const match = TOP_LEVEL_DECLARATION.exec(line);
    return match && declarationName(match) === owner;
  });
  assert.notEqual(start, -1, `${file}: no top-level declaration named ${owner} (registry is stale)`);
  let end = start + 1;
  while (end < lines.length && !TOP_LEVEL_DECLARATION.test(lines[end] ?? "")) end += 1;
  return lines.slice(start, end).join("\n");
}

/**
 * Scans src/ for (a) write sites: a chained `.from("routine_day_exercises")` query that inserts/upserts, or a call to
 * a routine_day_exercises insert helper; (b) other references: the table name anywhere else (a `.from(...)` kept in a
 * variable, the name passed as a value or a type). Keys are `file#owner`.
 */
function scanSources() {
  const writes = new Set<string>();
  const references = new Set<string>();
  for (const file of listSourceFiles("src")) {
    const source = read(file);
    for (const match of source.matchAll(TABLE_NAME)) {
      const index = match.index ?? 0;
      const key = `${file}#${ownerAt(source, index)}`;
      const after = source.slice(index + match[0].length);
      if (TABLE_FROM_BEFORE.test(source.slice(Math.max(0, index - 32), index)) && QUERY_OPERATION.test(after)) {
        const statementEnd = after.indexOf(";");
        const chain = after.slice(0, statementEnd === -1 ? undefined : statementEnd);
        if (/\.(insert|upsert)\s*(?:<[^>]*>)?\(/u.test(chain)) writes.add(key);
        continue;
      }
      references.add(key);
    }
    for (const match of source.matchAll(HELPER_CALLS)) {
      const before = source.slice(Math.max(0, (match.index ?? 0) - 16), match.index);
      if (/function\s*$/u.test(before)) continue; // the helper's own definition
      writes.add(`${file}#${ownerAt(source, match.index ?? 0)}`);
    }
  }
  return { writes, references };
}

test("comment stripping blanks comments but keeps strings and line positions", () => {
  const source = 'const a = "// not a comment"; // pickRoutineDayExerciseTimerCopyValues(\n/* x\n y */ const b = 1;';
  const stripped = stripComments(source);
  assert.equal(stripped.split("\n").length, source.split("\n").length);
  assert.ok(stripped.includes('"// not a comment"'));
  assert.ok(!stripped.includes("pickRoutineDayExerciseTimerCopyValues"));
  assert.ok(stripped.includes("const b = 1;"));
});

test("every insert into routine_day_exercises is registered, and the registry has no stale entry", () => {
  const { writes } = scanSources();
  const registered = new Set(ROUTINE_DAY_EXERCISE_WRITE_SITES.map((site) => `${site.file}#${site.owner}`));
  const unregistered = [...writes].filter((site) => !registered.has(site)).sort();
  const stale = [...registered].filter((site) => !writes.has(site)).sort();
  assert.deepEqual(
    unregistered,
    [],
    "New routine_day_exercises write site(s): add them to src/lib/routine-day-exercise-copy-sites.ts (a copy must carry the Exercise Timer setup).",
  );
  assert.deepEqual(stale, [], "Registered site(s) no longer write routine_day_exercises rows: update the registry.");
});

test("every other mention of the routine_day_exercises table is registered", () => {
  const { references } = scanSources();
  const known = new Set([
    ...ROUTINE_DAY_EXERCISE_WRITE_SITES.map((site) => `${site.file}#${site.owner}`),
    ...ROUTINE_DAY_EXERCISE_TABLE_REFERENCES.map((reference) => `${reference.file}#${reference.owner}`),
  ]);
  const unknown = [...references].filter((reference) => !known.has(reference)).sort();
  assert.deepEqual(
    unknown,
    [],
    "routine_day_exercises is referenced outside a chained .from(...).<operation>() query: if it can insert rows, register it as a write site; otherwise add it to ROUTINE_DAY_EXERCISE_TABLE_REFERENCES with why.",
  );
  const stale = ROUTINE_DAY_EXERCISE_TABLE_REFERENCES
    .map((reference) => `${reference.file}#${reference.owner}`)
    .filter((reference) => !references.has(reference))
    .sort();
  assert.deepEqual(stale, [], "ROUTINE_DAY_EXERCISE_TABLE_REFERENCES has entries that no longer mention the table.");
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
    // The constant is declared next to the copy, or exported by the timer module.
    const declarationPattern = new RegExp(`const\\s+${site.source.select}\\s*=([\\s\\S]*?);`, "u");
    const declaration = declarationPattern.exec(read(site.source.file))
      ?? declarationPattern.exec(read("src/lib/routine-day-exercise-timer.ts"));
    assert.ok(declaration, `${site.source.select} is declared in ${site.source.file} or the timer module`);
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
