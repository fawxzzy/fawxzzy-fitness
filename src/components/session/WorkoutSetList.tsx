"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { LoggedSetDeleteButton } from "@/components/session/SetLoggerControls";
import { describeSetFeel, describeSetFlag, type SetListRow } from "@/components/session/setListRows";

/**
 * The set list of the open exercise (v6 PR 8, handoff 3.5). Presentation only: SetLoggerCard builds the rows with
 * `buildSetListRows` and owns delete, Undo and the logged values.
 * done = green number, summary, feel and flag, delete; warm-up = amber W; up now = breathing ring; later = "To do" + target.
 */
export function WorkoutSetList({
  rows,
  summaryFor,
  deletingIds,
  onDelete,
  deleteLabelNoun,
  /** PR 9 EXTENSION POINT (progression prompt): the "up-line" slot rendered above the first set row, empty until PR 9. */
  upLineSlot = null,
}: {
  rows: readonly SetListRow[];
  summaryFor: (stableId: string) => ReactNode;
  deletingIds: readonly string[];
  onDelete: (stableId: string, displayNumber: number) => void;
  deleteLabelNoun: "set" | "interval";
  upLineSlot?: ReactNode;
}) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <div data-testid="set-logger-set-list" data-workout-set-list="true" className="grid gap-1">
      {upLineSlot ? <div data-workout-up-line-slot="true">{upLineSlot}</div> : null}
      <ul className="grid gap-1" aria-label="Sets">
        {rows.map((row, rowIndex) => {
          const isLogged = row.kind === "done" || row.kind === "warmup";
          const isCurrent = row.kind === "current";
          return (
            <li
              key={row.key}
              data-set-row-kind={row.kind}
              data-set-just-logged={isLogged && row.justLogged ? "true" : undefined}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-[14px] px-3 py-1.5",
                isCurrent
                  ? "bg-[rgb(var(--ds-s2-rgb))] ring-1 ring-[rgb(var(--ds-accent-text-rgb)/0.45)]"
                  : "bg-transparent",
                row.kind === "todo" ? "opacity-70" : null,
              )}
            >
              <span
                data-set-ring="true"
                data-set-number="true"
                aria-hidden="true"
                className={cn(
                  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold [font-variant-numeric:tabular-nums]",
                  row.kind === "done"
                    ? "bg-[rgb(var(--ds-accent-text-rgb)/0.16)] text-[rgb(var(--ds-accent-text-rgb))]"
                    : row.kind === "warmup"
                      ? "bg-[rgb(var(--ds-amber-rgb)/0.16)] text-[rgb(var(--ds-amber-rgb))]"
                      : isCurrent
                        ? "border-2 border-[rgb(var(--ds-accent-text-rgb))] text-[rgb(var(--ds-ink-rgb))]"
                        : "border border-[rgb(var(--ds-s4-rgb))] text-[rgb(var(--ds-muted-rgb))]",
                )}
              >
                {row.numberLabel}
              </span>

              {isLogged ? (
                <>
                  <span className="sr-only">{row.kind === "warmup" ? "Warm-up" : `Set ${row.numberLabel}`}</span>
                  <span className="ds-callout min-w-0 flex-1 truncate font-semibold text-[rgb(var(--ds-ink-rgb))] [font-variant-numeric:tabular-nums]">
                    {summaryFor(row.stableId)}
                  </span>
                  {row.feel ? (
                    <span
                      data-set-feel={row.feel}
                      className="shrink-0 rounded-full bg-[rgb(var(--ds-s3-rgb))] px-2.5 py-1 text-[12px] font-semibold text-[rgb(var(--ds-secondary-rgb))]"
                    >
                      {describeSetFeel(row.feel)}
                    </span>
                  ) : null}
                  {row.flag ? (
                    <span
                      data-set-flag={row.flag}
                      className="shrink-0 rounded-full bg-[rgb(var(--ds-amber-rgb)/0.16)] px-2.5 py-1 text-[12px] font-semibold text-[rgb(var(--ds-amber-rgb))]"
                    >
                      {describeSetFlag(row.flag)}
                    </span>
                  ) : null}
                  <LoggedSetDeleteButton
                    ariaLabel={row.kind === "warmup" ? "Delete warm-up" : `Delete ${deleteLabelNoun} ${row.numberLabel}`}
                    pending={deletingIds.includes(row.stableId)}
                    inactive={false}
                    onPress={() => onDelete(row.stableId, rowIndex + 1)}
                  />
                </>
              ) : isCurrent ? (
                <span className="ds-callout min-w-0 flex-1 truncate font-semibold text-[rgb(var(--ds-ink-rgb))] [font-variant-numeric:tabular-nums]">
                  {row.targetLabel ? `Up now \u00b7 ${row.targetLabel}` : "Up now"}
                </span>
              ) : (
                <>
                  <span className="ds-callout min-w-0 flex-1 truncate text-[rgb(var(--ds-muted-rgb))]">To do</span>
                  {row.kind === "todo" && row.targetLabel ? (
                    <span className="shrink-0 text-[14px] text-[rgb(var(--ds-muted-rgb))] [font-variant-numeric:tabular-nums]">{row.targetLabel}</span>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
