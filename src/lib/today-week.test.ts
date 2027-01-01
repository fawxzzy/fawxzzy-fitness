import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  buildTodayWeek,
  daysBetween,
  describeTodayWeekCell,
  findMissedDay,
  formatTodayHeaderDate,
  getShiftDays,
  getWeekLookupDates,
  getWeekStartDate,
  TODAY_WEEK_MAX_SHIFT_DAYS,
} from "./today-week.ts";
import { resolveWeekDayIndexByDate } from "./today-week-schedule.ts";

// 2026-12-31 is a Thursday, so the week is Mon 2026-12-28 to Sun 2027-01-03.
const TODAY = "2026-12-31";
const DAYS = [
  { dayIndex: 1, isRest: false },
  { dayIndex: 2, isRest: false },
  { dayIndex: 3, isRest: true },
  { dayIndex: 4, isRest: false, isOptional: true },
];
// Mon..Sun: push, pull, rest, optional, push, pull, rest (a 3-day-ish plan laid on the week).
const BY_DATE: Record<string, number | null> = {
  "2026-12-28": 1,
  "2026-12-29": 2,
  "2026-12-30": 3,
  "2026-12-31": 1,
  "2027-01-01": 2,
  "2027-01-02": 3,
  "2027-01-03": 4,
};

function week(overrides: Partial<Parameters<typeof buildTodayWeek>[0]> = {}) {
  return buildTodayWeek({ todayDate: TODAY, dayIndexByDate: BY_DATE, days: DAYS, doneDates: [], ...overrides });
}

test("date helpers: Monday first, week start, whole-day distance", () => {
  assert.equal(getWeekStartDate(TODAY), "2026-12-28");
  assert.equal(getWeekStartDate("2026-12-28"), "2026-12-28");
  assert.equal(getWeekStartDate("2027-01-03"), "2026-12-28");
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(daysBetween("2026-12-29", TODAY), 2);
  assert.ok(Number.isNaN(daysBetween("nope", TODAY)));
  assert.equal(getWeekLookupDates(TODAY).length, 7 + TODAY_WEEK_MAX_SHIFT_DAYS);
  assert.equal(getWeekLookupDates(TODAY)[0], "2026-12-22");
  assert.equal(getWeekLookupDates(TODAY).at(-1), "2027-01-03");
});

test("the strip has seven Monday-first cells with today, past and planned flags", () => {
  const cells = week();
  assert.deepEqual(cells.map((cell) => cell.weekdayShort), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.deepEqual(cells.map((cell) => cell.dayOfMonth), [28, 29, 30, 31, 1, 2, 3]);
  assert.equal(cells.filter((cell) => cell.isToday).length, 1);
  assert.equal(cells[3].isToday, true);
  assert.deepEqual(cells.map((cell) => cell.isPast), [true, true, true, false, false, false, false]);
  // planned = a training day; rest days and empty dates get no dot
  assert.deepEqual(cells.map((cell) => cell.isPlanned), [true, true, false, true, true, false, true]);
  assert.equal(cells[2].isRest, true);
  assert.equal(cells[6].isOptional, true);
});

test("done days are marked from the dates a workout was finished", () => {
  const cells = week({ doneDates: ["2026-12-28", "2026-12-31"] });
  assert.deepEqual(cells.map((cell) => cell.isDone), [true, false, false, true, false, false, false]);
});

test("dates before the routine start and unknown dates show no planned day", () => {
  const cells = week({ routineStartDate: "2026-12-30" });
  assert.equal(cells[0].dayIndex, null);
  assert.equal(cells[1].dayIndex, null);
  assert.equal(cells[2].dayIndex, 3);
  const sparse = week({ dayIndexByDate: { "2026-12-31": 1 } });
  assert.equal(sparse[0].isPlanned, false);
  assert.equal(sparse[3].isPlanned, true);
});

test("missed day: the latest planned, non-optional past day that is not done", () => {
  assert.equal(findMissedDay({ cells: week() })?.date, "2026-12-29");
  // done -> nothing missed (the latest planned past day is the one that counts)
  assert.equal(findMissedDay({ cells: week({ doneDates: ["2026-12-29"] }) }), null);
  // skipped -> nothing missed
  assert.equal(findMissedDay({ cells: week(), skippedDates: ["2026-12-29"] }), null);
  // shifted -> nothing missed
  assert.equal(findMissedDay({ cells: week(), shifted: true }), null);
});

test("missed day ignores rest days, optional days and a week that has no past training day", () => {
  // Monday: no past days at all
  const monday = buildTodayWeek({ todayDate: "2026-12-28", dayIndexByDate: BY_DATE, days: DAYS, doneDates: [] });
  assert.equal(findMissedDay({ cells: monday }), null);
  // only an optional day and a rest day behind today
  const onlyOptional = week({ dayIndexByDate: { "2026-12-28": 3, "2026-12-29": 4, "2026-12-30": 3, "2026-12-31": 1 } });
  assert.equal(findMissedDay({ cells: onlyOptional }), null);
});

test("Shift my week: from the shift date on each date shows the day that belonged earlier; earlier dates are untouched", () => {
  const missed = findMissedDay({ cells: week() });
  assert.ok(missed);
  const days = getShiftDays({ missedDate: missed.date, todayDate: TODAY });
  assert.equal(days, 2);
  const shifted = week({ shift: { fromDate: TODAY, days: days! } });
  assert.equal(shifted[3].dayIndex, 2, "today now shows the missed day (Tuesday's pull)");
  assert.equal(shifted[4].dayIndex, 3, "tomorrow shows what was planned the day after the missed day");
  assert.deepEqual(shifted.slice(0, 3).map((cell) => cell.dayIndex), [1, 2, 3], "history stays as it was");
  assert.equal(findMissedDay({ cells: shifted, shifted: true }), null);
});

test("shift length is validated: only 1 to 6 days, never a date in the future or today", () => {
  assert.equal(getShiftDays({ missedDate: TODAY, todayDate: TODAY }), null);
  assert.equal(getShiftDays({ missedDate: "2027-01-01", todayDate: TODAY }), null);
  assert.equal(getShiftDays({ missedDate: "2026-12-24", todayDate: TODAY }), null);
  assert.equal(getShiftDays({ missedDate: "2026-12-30", todayDate: TODAY }), 1);
  const capped = week({ shift: { fromDate: TODAY, days: 40 } });
  assert.equal(capped[3].dayIndex, BY_DATE[addDays(TODAY, -TODAY_WEEK_MAX_SHIFT_DAYS)] ?? null);
  assert.equal(week({ shift: { fromDate: TODAY, days: 0 } })[3].dayIndex, 1, "a zero shift is no shift");
});

test("cell labels read in plain words", () => {
  const cells = week({ doneDates: ["2026-12-28"] });
  assert.equal(describeTodayWeekCell(cells[0], "Push A"), "Monday 28, done");
  assert.equal(describeTodayWeekCell(cells[2], null), "Wednesday 30, rest day");
  assert.equal(describeTodayWeekCell(cells[3], "Push A"), "Thursday 31, today, Push A");
});

test("header date is a plain date from the routine's own day, not the clock", () => {
  assert.equal(formatTodayHeaderDate(TODAY), "Thursday, December 31");
  assert.equal(formatTodayHeaderDate("garbage"), null);
});

test("the week strip asks the existing schedule resolver for every date (same days Today has always picked)", () => {
  const byDate = resolveWeekDayIndexByDate({
    todayDate: TODAY,
    cycleLengthDays: 3,
    scheduleMode: "rolling_n_day",
    startDate: "2026-12-28",
  });
  assert.equal(byDate["2026-12-28"], 1);
  assert.equal(byDate["2026-12-29"], 2);
  assert.equal(byDate["2026-12-30"], 3);
  assert.equal(byDate["2026-12-31"], 1);
  assert.equal(Object.keys(byDate).length, getWeekLookupDates(TODAY).length);
  const invalid = resolveWeekDayIndexByDate({ todayDate: TODAY, cycleLengthDays: 3, scheduleMode: "rolling_n_day", startDate: "" });
  assert.ok(Object.values(invalid).every((value) => value === null));
});
