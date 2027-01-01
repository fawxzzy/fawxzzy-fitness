import { TODAY_WEEK_MAX_SHIFT_DAYS, type TodayWeekShift } from "@/lib/today-week";

/**
 * Device-local Today choices (v6 PR 7): skipped days, a shifted week, and whether the first-time tip was closed.
 *
 * Why a cookie and not the database: Shift my week and Skip it are views over the week strip, and the brief says
 * nothing about how days are chosen or how routines run changes. The schedule and every saved row stay as they were.
 * Why a cookie and not localStorage: the server renders Today, so a choice kept only in localStorage would paint the
 * missed-day card first and remove it after hydration (a layout jump on every visit). A small cookie lets the server
 * render the right state the first time. The cookie holds no account data: a routine id, a few dates and two flags.
 *
 * Pure parse and serialize; the browser read/write lives in `today-week-prefs-client.ts`.
 */

export const TODAY_WEEK_PREFS_COOKIE = "ff_today_week";
export const TODAY_WEEK_PREFS_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
/** Only the last few skipped dates matter (the strip is one week); older ones are dropped on every write. */
const MAX_SKIPPED_DATES = 7;

export type TodayWeekPrefs = {
  /** The routine the skipped dates and the shift belong to; a different active routine ignores them. */
  routineId: string | null;
  skippedDates: string[];
  /** Monday of the week the shift applies to; a new week clears it. */
  shiftWeekStart: string | null;
  shift: TodayWeekShift | null;
  tipDismissed: boolean;
};

export const EMPTY_TODAY_WEEK_PREFS: TodayWeekPrefs = Object.freeze({
  routineId: null,
  skippedDates: [],
  shiftWeekStart: null,
  shift: null,
  tipDismissed: false,
}) as TodayWeekPrefs;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function cleanDate(value: unknown) {
  return typeof value === "string" && DATE_PATTERN.test(value) ? value : null;
}

export function parseTodayWeekPrefs(raw: string | null | undefined): TodayWeekPrefs {
  if (!raw) {
    return { ...EMPTY_TODAY_WEEK_PREFS, skippedDates: [] };
  }
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const shiftValue = value.shift as Record<string, unknown> | null | undefined;
    const fromDate = cleanDate(shiftValue?.fromDate);
    const shiftDays = typeof shiftValue?.days === "number" ? Math.trunc(shiftValue.days) : 0;
    const shiftWeekStart = cleanDate(value.shiftWeekStart);
    return {
      routineId: typeof value.routineId === "string" && value.routineId.length <= 64 ? value.routineId : null,
      skippedDates: Array.isArray(value.skippedDates)
        ? value.skippedDates.map(cleanDate).filter((date): date is string => date !== null).slice(-MAX_SKIPPED_DATES)
        : [],
      shiftWeekStart,
      shift: fromDate && shiftWeekStart && shiftDays >= 1 && shiftDays <= TODAY_WEEK_MAX_SHIFT_DAYS
        ? { fromDate, days: shiftDays }
        : null,
      tipDismissed: value.tipDismissed === true,
    };
  } catch {
    return { ...EMPTY_TODAY_WEEK_PREFS, skippedDates: [] };
  }
}

export function serializeTodayWeekPrefs(prefs: TodayWeekPrefs) {
  return encodeURIComponent(JSON.stringify({
    routineId: prefs.routineId,
    skippedDates: prefs.skippedDates.slice(-MAX_SKIPPED_DATES),
    shiftWeekStart: prefs.shift ? prefs.shiftWeekStart : null,
    shift: prefs.shift,
    tipDismissed: prefs.tipDismissed,
  }));
}

/** What applies to this routine and this week: stored choices for another routine or an older week are ignored. */
export function resolveTodayWeekPrefs(prefs: TodayWeekPrefs, args: { routineId: string; weekStart: string }): TodayWeekPrefs {
  const sameRoutine = prefs.routineId === args.routineId;
  return {
    routineId: args.routineId,
    skippedDates: sameRoutine ? prefs.skippedDates : [],
    shiftWeekStart: sameRoutine && prefs.shiftWeekStart === args.weekStart ? prefs.shiftWeekStart : null,
    shift: sameRoutine && prefs.shiftWeekStart === args.weekStart ? prefs.shift : null,
    tipDismissed: prefs.tipDismissed,
  };
}

/** Skip it: remember the date so the missed-day card stays away. */
export function withSkippedDate(prefs: TodayWeekPrefs, args: { routineId: string; date: string }): TodayWeekPrefs {
  const base = prefs.routineId === args.routineId ? prefs : { ...prefs, routineId: args.routineId, skippedDates: [], shift: null, shiftWeekStart: null };
  return { ...base, skippedDates: [...base.skippedDates.filter((date) => date !== args.date), args.date].slice(-MAX_SKIPPED_DATES) };
}

/** Undo for Skip it. */
export function withoutSkippedDate(prefs: TodayWeekPrefs, date: string): TodayWeekPrefs {
  return { ...prefs, skippedDates: prefs.skippedDates.filter((entry) => entry !== date) };
}

/** Shift my week for the week starting `weekStart`. */
export function withShift(prefs: TodayWeekPrefs, args: { routineId: string; weekStart: string; shift: TodayWeekShift }): TodayWeekPrefs {
  const base = prefs.routineId === args.routineId ? prefs : { ...prefs, routineId: args.routineId, skippedDates: [] };
  return { ...base, shiftWeekStart: args.weekStart, shift: args.shift };
}

/** Undo for Shift my week. */
export function withoutShift(prefs: TodayWeekPrefs): TodayWeekPrefs {
  return { ...prefs, shiftWeekStart: null, shift: null };
}

export function withTipDismissed(prefs: TodayWeekPrefs): TodayWeekPrefs {
  return { ...prefs, tipDismissed: true };
}
