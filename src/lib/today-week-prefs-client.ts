import {
  EMPTY_TODAY_WEEK_PREFS,
  parseTodayWeekPrefs,
  serializeTodayWeekPrefs,
  TODAY_WEEK_PREFS_COOKIE,
  TODAY_WEEK_PREFS_MAX_AGE_SECONDS,
  type TodayWeekPrefs,
} from "@/lib/today-week-prefs";

/** Browser side of the Today choices cookie (see today-week-prefs.ts for why it is a cookie). Never throws. */
export function readTodayWeekPrefsCookie(): TodayWeekPrefs {
  if (typeof document === "undefined") {
    return { ...EMPTY_TODAY_WEEK_PREFS, skippedDates: [] };
  }
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${TODAY_WEEK_PREFS_COOKIE}=`));
  return parseTodayWeekPrefs(entry ? entry.slice(TODAY_WEEK_PREFS_COOKIE.length + 1) : null);
}

export function writeTodayWeekPrefsCookie(prefs: TodayWeekPrefs) {
  if (typeof document === "undefined") {
    return;
  }
  try {
    document.cookie = `${TODAY_WEEK_PREFS_COOKIE}=${serializeTodayWeekPrefs(prefs)}; Path=/; Max-Age=${TODAY_WEEK_PREFS_MAX_AGE_SECONDS}; SameSite=Lax`;
  } catch {
    // Cookies blocked: the choice still holds for this visit (component state) and the screen stays correct.
  }
}
