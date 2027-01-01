/**
 * Today's week strip and missed-day logic (v6 PR 7). Pure and deterministic: no clock, no I/O, no database.
 *
 * Why this file exists: Today used to show one day at a time. The v6 screen shows the Monday-to-Sunday week, marks
 * what was done, and offers a way out when an earlier planned day was skipped. The existing schedule code
 * (`resolveRoutineSchedule`) still decides which routine day falls on which date; this file only arranges those answers
 * into seven cells and reads them back. Nothing here changes how days are chosen or how routines run.
 *
 * Reuse check (FF-V6-7): `src/features/day-state` has rest-day wording and behaviour only. Nothing anywhere in Today,
 * day-state or day-summary knew about a "missed" day (the `workout_missed` ecosystem signal is a telemetry event for a
 * discarded session, not a schedule concept), so `findMissedDay` is new and lives next to the strip it reads.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Monday first, the same order the v6 preview uses. */
export const TODAY_WEEK_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const TODAY_WEEK_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const TODAY_WEEK_LONG_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** A Shift moves the missed day to today, so at most six days (Monday to Sunday) can ever be carried. */
export const TODAY_WEEK_MAX_SHIFT_DAYS = 6;

export type TodayWeekDayInfo = {
  dayIndex: number;
  isRest: boolean;
  isOptional?: boolean;
};

/** "Week shifted": from `fromDate` on, each date shows the routine day that belonged to `days` days earlier. */
export type TodayWeekShift = {
  fromDate: string;
  days: number;
};

export type TodayWeekCell = {
  /** YYYY-MM-DD in the routine's time zone. */
  date: string;
  /** 0 = Monday ... 6 = Sunday. */
  position: number;
  weekdayShort: (typeof TODAY_WEEK_WEEKDAYS)[number];
  weekdayLong: (typeof TODAY_WEEK_LONG_NAMES)[number];
  letter: (typeof TODAY_WEEK_LETTERS)[number];
  dayOfMonth: number;
  /** Routine day on this date (after any shift); null when the routine has nothing scheduled or has not started. */
  dayIndex: number | null;
  isRest: boolean;
  isOptional: boolean;
  /** A training day: scheduled, not rest. Draws the dot under the number. */
  isPlanned: boolean;
  isToday: boolean;
  isPast: boolean;
  /** A workout on this routine was finished on this date: the filled green circle. */
  isDone: boolean;
};

function parseDate(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) {
    return null;
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatDate(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  const ms = parseDate(date);
  return ms === null ? date : formatDate(ms + days * MS_PER_DAY);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). NaN for an unreadable date. */
export function daysBetween(from: string, to: string) {
  const a = parseDate(from);
  const b = parseDate(to);
  return a === null || b === null ? Number.NaN : Math.round((b - a) / MS_PER_DAY);
}

/** 0 = Monday ... 6 = Sunday. */
export function getMondayFirstPosition(date: string) {
  const ms = parseDate(date);
  if (ms === null) {
    return 0;
  }
  return (new Date(ms).getUTCDay() + 6) % 7;
}

/** The Monday of the week that holds `date`. */
export function getWeekStartDate(date: string) {
  return addDays(date, -getMondayFirstPosition(date));
}

/**
 * Dates the server must resolve a routine day for: the week itself plus the week before (a Shift reads the day that
 * belonged up to six days earlier, which can fall in the previous week).
 */
export function getWeekLookupDates(todayDate: string) {
  const monday = getWeekStartDate(todayDate);
  return Array.from({ length: 7 + TODAY_WEEK_MAX_SHIFT_DAYS }, (_, index) => addDays(monday, index - TODAY_WEEK_MAX_SHIFT_DAYS));
}

export function buildTodayWeek(args: {
  todayDate: string;
  /** Routine day per date (`resolveRoutineSchedule`, computed on the server for `getWeekLookupDates`). */
  dayIndexByDate: Readonly<Record<string, number | null>>;
  days: readonly TodayWeekDayInfo[];
  /** Dates (YYYY-MM-DD, routine zone) with a finished workout on this routine. */
  doneDates: readonly string[];
  /** Routine start date: earlier dates never show a planned day. */
  routineStartDate?: string | null;
  shift?: TodayWeekShift | null;
}): TodayWeekCell[] {
  const monday = getWeekStartDate(args.todayDate);
  const daysByIndex = new Map(args.days.map((day) => [day.dayIndex, day] as const));
  const done = new Set(args.doneDates);
  const startDate = args.routineStartDate ? args.routineStartDate.slice(0, 10) : null;
  const shift = args.shift && Number.isInteger(args.shift.days) && args.shift.days > 0
    ? { fromDate: args.shift.fromDate, days: Math.min(args.shift.days, TODAY_WEEK_MAX_SHIFT_DAYS) }
    : null;

  return TODAY_WEEK_WEEKDAYS.map((weekdayShort, position) => {
    const date = addDays(monday, position);
    const sourceDate = shift && date >= shift.fromDate ? addDays(date, -shift.days) : date;
    const beforeStart = startDate !== null && sourceDate < startDate;
    const dayIndex = beforeStart ? null : args.dayIndexByDate[sourceDate] ?? null;
    const info = dayIndex === null ? null : daysByIndex.get(dayIndex) ?? null;
    const isRest = Boolean(info?.isRest);

    return {
      date,
      position,
      weekdayShort,
      weekdayLong: TODAY_WEEK_LONG_NAMES[position],
      letter: TODAY_WEEK_LETTERS[position],
      dayOfMonth: Number(date.slice(8, 10)),
      dayIndex: info ? dayIndex : null,
      isRest,
      isOptional: Boolean(info?.isOptional),
      isPlanned: Boolean(info) && !isRest,
      isToday: date === args.todayDate,
      isPast: date < args.todayDate,
      isDone: done.has(date),
    };
  });
}

/**
 * The planned day a person most likely meant to do and did not: walk back from yesterday to Monday, skip rest days,
 * optional days and empty dates, and look at the first training day found. If that one is done, skipped, or the week
 * was already shifted, nothing is missed. One missed day at a time keeps the card a single, plain question.
 */
export function findMissedDay(args: {
  cells: readonly TodayWeekCell[];
  skippedDates?: readonly string[];
  shifted?: boolean;
}): TodayWeekCell | null {
  if (args.shifted) {
    return null;
  }
  const skipped = new Set(args.skippedDates ?? []);
  for (let position = args.cells.length - 1; position >= 0; position -= 1) {
    const cell = args.cells[position];
    if (!cell.isPast || !cell.isPlanned || cell.isOptional) {
      continue;
    }
    return cell.isDone || skipped.has(cell.date) ? null : cell;
  }
  return null;
}

/** Days a Shift would carry: from the missed date to today. Null when Shift makes no sense (not a past date). */
export function getShiftDays(args: { missedDate: string; todayDate: string }) {
  const days = daysBetween(args.missedDate, args.todayDate);
  return Number.isFinite(days) && days >= 1 && days <= TODAY_WEEK_MAX_SHIFT_DAYS ? days : null;
}

/** Plain-words label for a strip cell, for screen readers and the test ids. */
export function describeTodayWeekCell(cell: TodayWeekCell, dayName: string | null) {
  const parts: string[] = [`${cell.weekdayLong} ${cell.dayOfMonth}`];
  if (cell.isToday) {
    parts.push("today");
  }
  if (cell.isDone) {
    parts.push("done");
  } else if (cell.isRest) {
    parts.push("rest day");
  } else if (cell.isPlanned && dayName) {
    parts.push(dayName);
  }
  return parts.join(", ");
}

/** "Mon, Dec 28" style date for the header, from a YYYY-MM-DD string (routine zone), no clock. */
export function formatTodayHeaderDate(date: string) {
  const ms = parseDate(date);
  if (ms === null) {
    return null;
  }
  return new Date(ms).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}
