import { MuscleHeatCard } from "@/components/history/MuscleHeatCard";
import { CountUpNumber } from "@/components/ui/CountUpNumber";
import type { HistoryOverviewV6 as HistoryOverviewData } from "@/lib/history-overview-v6";

function formatLifted(value: number, unit: string) {
  return `${Math.round(value).toLocaleString("en-US")} ${unit === "kg" ? "kg" : "lb"}`;
}

function Title({ children }: { children: string }) {
  return <h2 className="m-0 text-base font-semibold text-text">{children}</h2>;
}

/**
 * History overview (v6 PR 10, handoff 3.9): two numbers, this week by muscle, weight lifted each week, compared with the
 * week before (a Pro preview, no paywall), recent bests and badges. The month calendar and the workout cards follow below it.
 */
export function HistoryOverviewV6({ overview, unit = "lbs" }: { overview: HistoryOverviewData; unit?: "lbs" | "kg" | string }) {
  const max = Math.max(1, ...overview.weeks.map((week) => week.lifted));
  return (
    <div data-history-overview="v6" className="grid gap-4">
      <dl className="m-0 grid grid-cols-2 gap-3">
        <div data-history-number="week-streak" className="grid gap-0.5 rounded-2xl border border-border px-4 py-3">
          <dd className="m-0 text-2xl font-bold text-text"><CountUpNumber value={overview.weekStreak} data-testid="history-number-week-streak" /></dd>
          <dt className="text-sm text-muted">Week streak</dt>
        </div>
        <div data-history-number="total-workouts" className="grid gap-0.5 rounded-2xl border border-border px-4 py-3">
          <dd className="m-0 text-2xl font-bold text-text"><CountUpNumber value={overview.totalWorkouts} data-testid="history-number-total-workouts" /></dd>
          <dt className="text-sm text-muted">Total workouts</dt>
        </div>
      </dl>

      <MuscleHeatCard heat={overview.heat} mostWorkedText={overview.mostWorkedText} />

      <section data-history-section="weight-lifted" className="grid gap-2 rounded-2xl border border-border px-4 py-3">
        <Title>Weight lifted each week</Title>
        <ol aria-label="Last 8 weeks" className="m-0 flex h-28 list-none items-end gap-1.5 p-0">
          {overview.weeks.map((week) => (
            <li
              key={week.weekStart}
              data-history-week-bar={week.weekStart}
              aria-label={`Week of ${week.label}: ${formatLifted(week.lifted, unit)}`}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span
                aria-hidden="true"
                className="w-full rounded-t-md bg-[rgb(var(--accent))]"
                style={{ height: `${week.lifted > 0 ? Math.max(6, Math.round((week.lifted / max) * 100)) : 2}%`, opacity: week.isCurrent ? 1 : 0.55 }}
              />
              <span aria-hidden="true" className="text-xs text-muted">{week.label}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-sm text-muted">This week: {formatLifted(overview.weeks[overview.weeks.length - 1]?.lifted ?? 0, unit)}</p>
      </section>

      <section data-history-section="compare" className="grid gap-1 rounded-2xl border border-border px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <Title>Compared with the week before</Title>
          <span className="rounded-full bg-[rgb(var(--accent)/0.16)] px-2 py-0.5 text-xs font-semibold text-[rgb(var(--accent))]">Pro preview</span>
        </div>
        <p data-history-compare-text className="m-0 text-sm text-muted">{overview.compare.text}</p>
      </section>

      {overview.recentBests.length > 0 ? (
        <section data-history-section="recent-bests" className="grid gap-2">
          <Title>Recent bests</Title>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {overview.recentBests.map((best) => (
              <li key={`${best.exerciseId}:${best.at}`} data-history-best={best.exerciseId} className="grid gap-0.5 rounded-2xl border border-border px-4 py-2.5">
                <span className="text-base font-semibold text-text">{best.name}</span>
                <span className="text-sm text-muted">
                  Best estimated max {formatLifted(best.estMax, unit)}{best.previous !== null ? `, up from ${formatLifted(best.previous, unit)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section data-history-section="badges" className="grid gap-2">
        <Title>Badges</Title>
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
          {overview.badges.map((badge) => (
            <li
              key={badge.id}
              data-history-badge={badge.id}
              data-unlocked={badge.unlocked ? "true" : "false"}
              className={`grid gap-0.5 rounded-2xl border border-border px-3 py-2.5 ${badge.unlocked ? "" : "opacity-50"}`}
            >
              <span className="text-sm font-semibold text-text">{badge.title}</span>
              <span className="text-xs text-muted">{badge.unlocked ? "Unlocked" : badge.description}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
