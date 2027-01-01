import { resolveRoutineSchedule } from "@/lib/routine-schedule-resolution";
import { getWeekLookupDates } from "@/lib/today-week";

/**
 * Routine day for each date Today's week strip may need (v6 PR 7). It asks the existing schedule resolver, once per
 * date, with the same inputs `resolveRoutineScheduleForToday` uses for today, so the strip can never disagree with the
 * day Today has always picked. Nothing about how days are chosen changes here.
 */
export function resolveWeekDayIndexByDate(args: {
  todayDate: string;
  cycleLengthDays: number;
  scheduleMode?: "weekday_anchored" | "rolling_n_day" | null;
  startDate: string;
}): Record<string, number | null> {
  const result: Record<string, number | null> = {};
  for (const date of getWeekLookupDates(args.todayDate)) {
    const resolution = resolveRoutineSchedule({
      scheduleMode: args.scheduleMode,
      cycleLengthDays: args.cycleLengthDays,
      anchorWeekday: null,
      anchorDate: args.startDate,
      today: date,
    });
    result[date] = resolution.status === "scheduled" ? resolution.cycleDayNumber : null;
  }
  return result;
}
