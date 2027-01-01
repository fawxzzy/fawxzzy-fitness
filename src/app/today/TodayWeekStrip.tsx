"use client";

import { cn } from "@/lib/cn";
import { describeTodayWeekCell, type TodayWeekCell } from "@/lib/today-week";

/**
 * Seven-day week strip at the top of Today (v6 PR 7): Monday to Sunday, one tap target per day.
 *   - today has a ring around its number
 *   - days that were done are filled green
 *   - planned training days have a small dot; rest days and empty days have none
 *   - tapping a day previews it (the day block and the list below switch to that day); the tapped day has the
 *     raised background. Previewing never starts or changes anything.
 * Colours come from the --ds-* tokens; motion uses the ds duration tokens, which are 0 under reduced motion.
 */
export function TodayWeekStrip({
  cells,
  selectedDate,
  dayNameByIndex,
  onSelectDate,
}: {
  cells: readonly TodayWeekCell[];
  selectedDate: string | null;
  dayNameByIndex: Readonly<Record<number, string>>;
  onSelectDate: (cell: TodayWeekCell) => void;
}) {
  return (
    <div
      role="group"
      aria-label="This week"
      data-today-week-strip="true"
      className="-mx-1 grid grid-cols-7 gap-0.5"
    >
      {cells.map((cell) => {
        const selected = cell.date === selectedDate;
        const dayName = cell.dayIndex !== null ? dayNameByIndex[cell.dayIndex] ?? null : null;
        return (
          <button
            key={cell.date}
            type="button"
            data-today-week-day={cell.date}
            data-today-week-state={[
              cell.isToday ? "today" : null,
              cell.isDone ? "done" : null,
              cell.isRest ? "rest" : null,
              cell.isPlanned ? "planned" : null,
              selected ? "selected" : null,
            ].filter(Boolean).join(" ")}
            aria-pressed={selected}
            aria-current={cell.isToday ? "date" : undefined}
            aria-label={describeTodayWeekCell(cell, dayName)}
            onClick={() => onSelectDate(cell)}
            // The global `button` rule paints border, fill and colour; the `!` utilities keep this a flat tap target.
            className={cn(
              "flex min-h-[68px] flex-col items-center gap-1 rounded-2xl !border-0 py-1.5 !shadow-none transition-colors duration-ds-2 [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ds-accent-text/60",
              selected ? "!bg-ds-s1" : "!bg-transparent",
            )}
          >
            <span className="text-[12px] font-medium leading-4 text-ds-muted">{cell.letter}<span className="sr-only">{cell.weekdayShort.slice(1)}</span></span>
            <span
              data-today-week-number="true"
              className={cn(
                "grid h-[38px] w-[38px] place-items-center rounded-full text-[16px] font-semibold tabular-nums transition-[background-color,box-shadow,transform] duration-ds-2 ease-ds-spring",
                cell.isDone ? "bg-ds-accent-fill text-white" : "text-ds-ink",
                cell.isToday && !cell.isDone ? "shadow-[inset_0_0_0_1.5px_rgb(var(--ds-accent-text-rgb))]" : null,
                cell.isToday && cell.isDone ? "shadow-[0_0_0_1.5px_rgb(var(--ds-accent-text-rgb))]" : null,
                selected ? "scale-[1.06]" : null,
              )}
            >
              {cell.dayOfMonth}
            </span>
            <span
              aria-hidden="true"
              data-today-week-dot={cell.isPlanned && !cell.isDone ? "true" : undefined}
              className={cn("h-1 w-1 rounded-full", cell.isPlanned && !cell.isDone ? "bg-ds-muted/70" : "bg-transparent")}
            />
          </button>
        );
      })}
    </div>
  );
}
