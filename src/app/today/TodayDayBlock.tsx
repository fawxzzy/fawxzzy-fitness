"use client";

import { BodyMap } from "@/components/body-map/BodyMap";
import { CountUpNumber } from "@/components/ui/CountUpNumber";
import type { TodayDayStats } from "@/lib/today-day-stats";

/**
 * The day block at the top of Today (v6 PR 7): "Routine name - Day" in the accent colour, the day name in Display size,
 * three count-up numbers (exercises, sets, minutes) and a small front and back body map of the muscles the day works.
 * The numbers and the muscles come from the same planned exercises the list underneath shows (`buildTodayDayStats`).
 */
export function TodayDayBlock({
  eyebrow,
  title,
  stats,
}: {
  eyebrow: string;
  title: string;
  stats: TodayDayStats;
}) {
  return (
    <section data-today-day-block="true" aria-label={`${title}, ${stats.exercises} exercises`} className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p data-today-day-eyebrow="true" className="m-0 truncate text-ds-caption font-semibold text-ds-accent-text">{eyebrow}</p>
        <h2
          data-today-day-title="true"
          className="ds-display m-0 mt-1 break-words text-ds-ink"
          style={title.length > 11 ? { fontSize: "clamp(1.75rem, 8.5vw, 2.25rem)" } : undefined}
        >
          {title}
        </h2>
        <dl data-today-day-stats="true" className="m-0 mt-3 flex gap-7">
          {([
            { key: "exercises", value: stats.exercises, label: "exercises" },
            { key: "sets", value: stats.sets, label: "sets" },
            { key: "minutes", value: stats.minutes, label: "min" },
          ] as const).map((item) => (
            <div key={item.key} className="flex min-w-0 flex-col">
              <dt className="order-2 text-[13px] leading-4 text-ds-secondary">{item.label}</dt>
              <dd className="m-0 order-1 text-[32px] font-bold leading-9 tracking-[-0.02em] text-ds-ink">
                <CountUpNumber value={item.value} data-testid={`today-stat-${item.key}`} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div data-today-day-maps="true" className="flex shrink-0 items-center gap-1 text-ds-secondary">
        <BodyMap view="front" muscles={stats.muscles} animateFlip={false} className="!h-[104px] !w-[50px]" />
        <BodyMap view="back" muscles={stats.muscles} animateFlip={false} className="!h-[104px] !w-[50px]" />
      </div>
    </section>
  );
}
