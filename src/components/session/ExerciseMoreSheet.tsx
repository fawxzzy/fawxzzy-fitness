"use client";

import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { ConfirmDestructiveModal } from "@/components/ui/ConfirmDestructiveModal";
import { cn } from "@/lib/cn";
import { buildExerciseMoreRows, type ExerciseMoreRow } from "@/components/session/exerciseMoreRows";

const rowClassName =
  "flex min-h-12 w-full items-center rounded-[var(--ds-radius-card)] !border-0 !bg-transparent px-3 text-left text-[16px] font-medium leading-6 !text-[rgb(var(--ds-ink-rgb))] shadow-none transition-colors hover:!bg-[rgb(var(--ds-s2-rgb))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--ds-accent-text-rgb)/0.6)] disabled:opacity-50 motion-reduce:transition-none";
const dangerRowClassName = "!text-[rgb(var(--danger-rgb))]";

/**
 * The workout "More" sheet for the open exercise (v6 PR 8, handoff 3.5): About this exercise, New working weight,
 * Swap exercise, Skip for today (its success toast carries Undo), Add another exercise. The timer toggle and Remove moved
 * here from the old per-card More menu. Remove and Swap ask first. The parent supplies every handler; a missing handler
 * hides its row (see exerciseMoreRows.ts).
 *
 * PR 9 EXTENSION POINT: `onNewWorkingWeight` is the entry for the progression prompt. PR 8 never passes it, so the row
 * is not shown and no prompt exists yet.
 */
export function ExerciseMoreSheet({
  open,
  onClose,
  exerciseName,
  skipped,
  skipPending,
  skipDisabled,
  timerVisible,
  timerInactive,
  removeInactive,
  addHref,
  onAbout,
  onNewWorkingWeight,
  onSwap,
  onToggleTimer,
  onSkip,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  skipped: boolean;
  skipPending: boolean;
  skipDisabled: boolean;
  timerVisible: boolean;
  timerInactive: boolean;
  removeInactive: boolean;
  addHref?: string;
  onAbout?: () => void;
  /** PR 9 EXTENSION POINT (progression prompt). */
  onNewWorkingWeight?: () => void;
  /** Removes the exercise, then the parent sends the person to Add exercise. Offered only before any set is logged. */
  onSwap?: () => Promise<void> | void;
  onToggleTimer?: () => Promise<void> | void;
  onSkip: () => Promise<void> | void;
  onRemove?: () => Promise<void> | void;
}) {
  const [confirm, setConfirm] = useState<"remove" | "swap" | null>(null);
  const rows = buildExerciseMoreRows({
    hasAbout: Boolean(onAbout),
    hasNewWorkingWeight: Boolean(onNewWorkingWeight),
    canSwap: Boolean(onSwap),
    hasTimerToggle: Boolean(onToggleTimer),
    timerVisible,
    timerInactive,
    skipped,
    skipPending,
    skipDisabled,
    hasAdd: Boolean(addHref),
    canRemove: Boolean(onRemove),
    removeInactive,
  });

  const run = (row: ExerciseMoreRow) => {
    if (row.disabled) return;
    switch (row.id) {
      case "about":
        onClose();
        onAbout?.();
        return;
      case "new-working-weight":
        onClose();
        onNewWorkingWeight?.();
        return;
      case "swap":
        setConfirm("swap");
        return;
      case "remove":
        setConfirm("remove");
        return;
      case "timer":
        onClose();
        void onToggleTimer?.();
        return;
      case "skip":
        onClose();
        void onSkip();
        return;
      default:
        return;
    }
  };

  return (
    <>
      <Sheet
        open={open && confirm === null}
        title={exerciseName}
        eyebrow="More"
        onClose={onClose}
        titleTone="plain"
        dialogProps={{ "data-exercise-more-sheet": "true" }}
      >
        <ul className="grid gap-1 pb-2">
          {rows.map((row) => (
            <li key={row.id}>
              {row.kind === "link" && addHref ? (
                <Link
                  href={addHref}
                  data-more-row={row.id}
                  onClick={onClose}
                  className={cn(rowClassName, "no-underline")}
                >
                  {row.label}
                </Link>
              ) : (
                <button
                  type="button"
                  data-more-row={row.id}
                  disabled={row.disabled}
                  onClick={() => run(row)}
                  className={cn(rowClassName, row.tone === "danger" ? dangerRowClassName : null)}
                >
                  {row.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      </Sheet>
      <ConfirmDestructiveModal
        open={open && confirm !== null}
        titleVariant="raw"
        title={confirm === "swap" ? `Swap ${exerciseName}?` : `Remove ${exerciseName}?`}
        consequenceText={
          confirm === "swap"
            ? "It leaves this workout and you pick another one to take its place."
            : "It leaves this workout. You can add it back with Add."
        }
        confirmLabel={confirm === "swap" ? "Swap" : "Remove"}
        confirmActionLabel={confirm === "swap" ? "Swap" : "Remove"}
        cancelLabel="Keep"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const kind = confirm;
          setConfirm(null);
          onClose();
          if (kind === "swap") void onSwap?.();
          if (kind === "remove") void onRemove?.();
        }}
      />
    </>
  );
}
