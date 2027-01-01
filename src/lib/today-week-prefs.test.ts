import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_TODAY_WEEK_PREFS,
  parseTodayWeekPrefs,
  resolveTodayWeekPrefs,
  serializeTodayWeekPrefs,
  withoutShift,
  withoutSkippedDate,
  withShift,
  withSkippedDate,
  withTipDismissed,
} from "./today-week-prefs.ts";

const ROUTINE = "routine-1";
const WEEK = "2026-12-28";

test("nothing stored, or garbage stored, reads as empty choices", () => {
  assert.deepEqual(parseTodayWeekPrefs(null), EMPTY_TODAY_WEEK_PREFS);
  assert.deepEqual(parseTodayWeekPrefs(""), EMPTY_TODAY_WEEK_PREFS);
  assert.deepEqual(parseTodayWeekPrefs("%7Bnot json"), EMPTY_TODAY_WEEK_PREFS);
  assert.deepEqual(parseTodayWeekPrefs(encodeURIComponent("[1,2]")).skippedDates, []);
});

test("choices survive a write and a read", () => {
  let prefs = withSkippedDate(EMPTY_TODAY_WEEK_PREFS, { routineId: ROUTINE, date: "2026-12-29" });
  prefs = withShift(prefs, { routineId: ROUTINE, weekStart: WEEK, shift: { fromDate: "2026-12-31", days: 2 } });
  prefs = withTipDismissed(prefs);
  assert.deepEqual(parseTodayWeekPrefs(serializeTodayWeekPrefs(prefs)), prefs);
});

test("Undo removes exactly the choice that was made", () => {
  const skipped = withSkippedDate(EMPTY_TODAY_WEEK_PREFS, { routineId: ROUTINE, date: "2026-12-29" });
  assert.deepEqual(withoutSkippedDate(skipped, "2026-12-29").skippedDates, []);
  const shifted = withShift(skipped, { routineId: ROUTINE, weekStart: WEEK, shift: { fromDate: "2026-12-31", days: 2 } });
  const undone = withoutShift(shifted);
  assert.equal(undone.shift, null);
  assert.equal(undone.shiftWeekStart, null);
  assert.deepEqual(undone.skippedDates, ["2026-12-29"], "undoing a shift keeps the skipped day");
});

test("a skipped date is stored once and only the last seven are kept", () => {
  let prefs = EMPTY_TODAY_WEEK_PREFS;
  for (let day = 1; day <= 9; day += 1) {
    prefs = withSkippedDate(prefs, { routineId: ROUTINE, date: `2026-12-${String(day).padStart(2, "0")}` });
  }
  prefs = withSkippedDate(prefs, { routineId: ROUTINE, date: "2026-12-09" });
  assert.equal(prefs.skippedDates.length, 7);
  assert.equal(prefs.skippedDates.at(-1), "2026-12-09");
  assert.equal(new Set(prefs.skippedDates).size, 7);
});

test("choices for another routine or an older week are ignored, the tip stays dismissed", () => {
  const prefs = withTipDismissed(
    withShift(
      withSkippedDate(EMPTY_TODAY_WEEK_PREFS, { routineId: ROUTINE, date: "2026-12-29" }),
      { routineId: ROUTINE, weekStart: WEEK, shift: { fromDate: "2026-12-31", days: 2 } },
    ),
  );
  const same = resolveTodayWeekPrefs(prefs, { routineId: ROUTINE, weekStart: WEEK });
  assert.equal(same.shift?.days, 2);
  assert.deepEqual(same.skippedDates, ["2026-12-29"]);
  const nextWeek = resolveTodayWeekPrefs(prefs, { routineId: ROUTINE, weekStart: "2027-01-04" });
  assert.equal(nextWeek.shift, null, "a new week clears the shift");
  assert.deepEqual(nextWeek.skippedDates, ["2026-12-29"]);
  const other = resolveTodayWeekPrefs(prefs, { routineId: "routine-2", weekStart: WEEK });
  assert.equal(other.shift, null);
  assert.deepEqual(other.skippedDates, []);
  assert.equal(other.tipDismissed, true);
});

test("bad stored values are dropped, not trusted", () => {
  const raw = encodeURIComponent(JSON.stringify({
    routineId: 7,
    skippedDates: ["2026-12-29", "tomorrow", 5],
    shiftWeekStart: "2026-12-28",
    shift: { fromDate: "2026-12-31", days: 99 },
    tipDismissed: "yes",
  }));
  const prefs = parseTodayWeekPrefs(raw);
  assert.equal(prefs.routineId, null);
  assert.deepEqual(prefs.skippedDates, ["2026-12-29"]);
  assert.equal(prefs.shift, null, "a shift longer than six days is not valid");
  assert.equal(prefs.tipDismissed, false);
});

test("the cookie holds no account data: only a routine id, dates and flags", () => {
  const prefs = withShift(
    withSkippedDate(EMPTY_TODAY_WEEK_PREFS, { routineId: ROUTINE, date: "2026-12-29" }),
    { routineId: ROUTINE, weekStart: WEEK, shift: { fromDate: "2026-12-31", days: 2 } },
  );
  const keys = Object.keys(JSON.parse(decodeURIComponent(serializeTodayWeekPrefs(prefs)))).sort();
  assert.deepEqual(keys, ["routineId", "shift", "shiftWeekStart", "skippedDates", "tipDismissed"]);
  assert.ok(serializeTodayWeekPrefs(prefs).length < 400);
});
