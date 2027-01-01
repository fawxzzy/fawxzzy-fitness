"use client";

import { createPortal } from "react-dom";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TodayStartButton } from "@/app/today/TodayStartButton";
import { TodayExerciseList } from "@/app/today/TodayExerciseList";
import { TodayWeekStrip } from "@/app/today/TodayWeekStrip";
import { TodayDayBlock } from "@/app/today/TodayDayBlock";
import { TodayFirstTimeTip, TodayMissedDayCard, TodayRestCard, TodayShiftNote } from "@/app/today/TodayV6Cards";
import { TodayDayStateCard } from "@/app/today/TodayDayStateCard";
import { TodayEmptyDayCard } from "@/app/today/TodayEmptyDayCard";
import { resolveTodayNextUp } from "@/app/today/todayNextUp";
import { TodaySwitchDayList } from "@/app/today/TodaySwitchDayCard";
import { TodayOverviewScaffold } from "@/components/today/TodayScreenFamily";
import { ScreenHeader } from "@/components/ui/app/ScreenHeader";
import { AccentDotSeparatedText, SignatureMiniPipe } from "@/components/ui/app/SignatureSeparator";
import { ROUTINE_CONTENT_GAP_CLASS_NAME } from "@/components/day-list/RoutineDayCardPresentation";
import { useHasBottomActions, usePublishBottomActions } from "@/components/layout/bottom-actions";
import { BottomDockButton } from "@/components/layout/BottomDockButton";
import { BottomActionSingle } from "@/components/layout/CanonicalBottomActions";
import { CardActionRow } from "@/components/ui/card-system";
import { buildTodayDayStats } from "@/lib/today-day-stats";
import {
  buildTodayWeek,
  findMissedDay,
  formatTodayHeaderDate,
  getShiftDays,
  getWeekStartDate,
  type TodayWeekCell,
} from "@/lib/today-week";
import {
  resolveTodayWeekPrefs,
  withoutShift,
  withoutSkippedDate,
  withShift,
  withSkippedDate,
  withTipDismissed,
  type TodayWeekPrefs,
} from "@/lib/today-week-prefs";
import { writeTodayWeekPrefsCookie } from "@/lib/today-week-prefs-client";
import { ConfirmDestructiveModal } from "@/components/ui/ConfirmDestructiveModal";
import { useToast } from "@/components/ui/ToastProvider";
import { PromoteCelebration, type PromoteStatRow } from "@/components/workout/PromoteCelebration";
import { getRoutineDayEditHref, getRoutineEditHref } from "@/lib/routine-day-navigation";
import { cn } from "@/lib/cn";
import { deriveExerciseCardProgressFill } from "@/lib/exercise-card-progress-fill";
import { formatRoutineDayStableDisplayName } from "@/lib/routines";
import { formatTodayHeaderSubtitle } from "@/lib/today-page-state";
import { ACTIVE_SESSION_EVENT, clearActiveSessionHint, readActiveSessionHint } from "@/lib/session-state-sync";
import type { ActionResult } from "@/lib/action-result";
import type { ProgressionTargetPlan } from "@/lib/progression-playbooks";
import type {
  ProgressionReviewApplyResult,
  ProgressionReviewDisplayItem,
  ProgressionReviewRevertTargetSnapshot,
} from "@/lib/progression-review-display";
import { formatProgressionReviewTargetLabel } from "@/lib/progression-review-display";
import type { ProgressionStatusSurfaceItem } from "@/lib/progression-status-display";
import { canShowProgressionCardAction } from "@/lib/progression-card-action";
import { PROGRESSION_PROMOTE_MESSAGES } from "@/lib/progression-revert-messages";
import { buildPromoteStatRows } from "@/lib/promote-stat-rows";
import { runTodayProgressionRevert } from "@/app/today/today-progression-revert";
import {
  buildProgressionAppliedPin,
  getPendingProgressionAppliedPinsForRoutineDay,
  getProgressionAppliedPinsStorageKey,
  PROGRESSION_APPLIED_PINS_CHANGED_EVENT,
  pruneExpiredProgressionAppliedPins,
  type ProgressionAppliedPin,
  upsertProgressionAppliedPin,
} from "@/lib/progression-applied-pins";
import {
  deriveTodayScreenMode,
  getTodayDaySummary,
  getTodayDaySummaryTone,
  type TodayPickerDayState,
} from "@/lib/today-page-state";
import type { BottomActionIntent } from "@/components/layout/bottomActionIntents";

type TodayExercise = {
  id: string;
  exerciseId: string;
  name: string;
  targets: string | null;
  targetSetsMin?: number | null;
  targetSetsMax?: number | null;
  /** Planned duration of a timed or cardio exercise (routine_day_exercises.target_duration_seconds). */
  targetSeconds?: number | null;
  primary_muscle: string | null;
  equipment: string | null;
  movement_pattern: string | null;
  measurement_type?: "reps" | "time" | "distance" | "time_distance" | "none" | null;
  isCardio?: boolean | null;
  kind?: string | null;
  type?: string | null;
  tags?: string[] | string | null;
  categories?: string[] | string | null;
  image_howto_path: string | null;
  image_icon_path: string | null;
  slug: string | null;
  how_to_short: string | null;
  progressionStateLabel?: string | null;
  /** "Last: 5 × 225 lb" from exercise_stats (todayLastPerformance.ts); the compact row's only meta line. */
  lastLine?: string | null;
};

/** Week strip data the server resolved for Today (v6 PR 7). Absent in previews that show a single day. */
export type TodayWeekData = {
  routineId: string;
  /** Routine day per date (resolveRoutineSchedule) for getWeekLookupDates(todayDate). */
  dayIndexByDate: Record<string, number | null>;
  /** Dates with a finished workout on this routine. */
  doneDates: string[];
  routineStartDate: string | null;
  scheduleMode: string | null;
  initialPrefs: TodayWeekPrefs;
  /** No finished workout yet: show the first-time tip until it is dismissed. */
  showFirstTimeTip: boolean;
};

type TodayDay = {
  id: string;
  dayIndex: number;
  name: string;
  occurrenceWeekday?: string | null;
  isRest: boolean;
  isOptional?: boolean;
  state: TodayPickerDayState;
  invalidExerciseCount: number;
  exercises: TodayExercise[];
};

function getTodayProgressionActionIntent(item: Pick<ProgressionReviewDisplayItem, "type">): BottomActionIntent {
  return item.type === "deload" ? "danger" : "positive";
}

function getTodayProgressionActionArrowClassName(item: Pick<ProgressionReviewDisplayItem, "type">) {
  return item.type === "deload"
    ? "text-[rgb(var(--danger-rgb)/0.95)]"
    : "text-[rgb(var(--accent-divider-rgb)/0.95)]";
}

function getTodayProgressionActionModalTitle(item: Pick<ProgressionReviewDisplayItem, "type">) {
  return item.type === "deload" ? "Apply linked regression?" : "Promote linked updates?";
}

function getTodayProgressionActionSelectionError(item: Pick<ProgressionReviewDisplayItem, "type">) {
  return item.type === "deload"
    ? "Select at least one day to apply regression."
    : "Select at least one day to promote.";
}

/**
 * The item as it will be pinned after an apply/promote: with more than one linked day the linked update is narrowed
 * to the days the user kept checked (so Revert undoes exactly those).
 */
function narrowTodayProgressionItemToSelection(item: ProgressionReviewDisplayItem, selectedLinkedIds?: string[]): ProgressionReviewDisplayItem {
  const linkedTargets = item.linkedUpdate?.targets ?? [];
  if (!item.linkedUpdate || linkedTargets.length <= 1) {
    return item;
  }
  const selectedLinkedTargets = linkedTargets.filter((target) => selectedLinkedIds?.includes(target.routineDayExerciseId));
  return {
    ...item,
    linkedUpdate: {
      ...item.linkedUpdate,
      count: selectedLinkedTargets.length,
      dayNames: selectedLinkedTargets.map((target) => target.dayName),
      routineDayExerciseIds: selectedLinkedTargets.map((target) => target.routineDayExerciseId),
      targets: selectedLinkedTargets,
    },
  };
}

/** "Apply to" checkbox list for a progression update that also matches other routine days. */
function TodayLinkedDayChooser({
  item,
  selectedIds,
  onChange,
  disabled,
}: {
  item: ProgressionReviewDisplayItem;
  selectedIds: string[];
  onChange: (update: (current: string[]) => string[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="rounded-[0.9rem] border border-[rgb(var(--border-strong)/0.12)] bg-[rgb(var(--surface-2-rgb)/0.22)] p-2 text-left">
      <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[rgb(var(--text-muted)/0.76)]">
        Apply to
      </p>
      <div className="grid gap-1">
        {(item.linkedUpdate?.targets ?? []).map((target) => {
          const checked = selectedIds.includes(target.routineDayExerciseId);
          return (
            <label
              key={target.routineDayExerciseId}
              className="flex items-center gap-2 rounded-[0.7rem] px-2 py-1.5 text-[12px] font-semibold text-[rgb(var(--text)/0.9)]"
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(event) => {
                  const nextChecked = event.currentTarget.checked;
                  onChange((current) => (
                    nextChecked
                      ? Array.from(new Set([...current, target.routineDayExerciseId]))
                      : current.filter((id) => id !== target.routineDayExerciseId)
                  ));
                }}
                className="h-4 w-4 accent-[rgb(var(--accent-divider-rgb))]"
              />
              <span>{target.dayName}</span>
            </label>
          );
        })}
      </div>
      {selectedIds.length === 0 ? (
        <p className="px-1 pt-1.5 text-[11px] font-semibold text-[rgb(var(--warning-rgb)/0.94)]">
          {getTodayProgressionActionSelectionError(item)}
        </p>
      ) : null}
    </div>
  );
}

function resolveTodayProgressionTargetDisplayPair(item: ProgressionReviewDisplayItem) {
  const current = formatProgressionReviewTargetLabel(item.currentTarget);
  const proposed = formatProgressionReviewTargetLabel(item.proposedTarget);
  if (!current || !proposed || current === proposed) {
    return null;
  }

  return { current, proposed };
}


export function TodayDayPicker({
  days,
  currentDayIndex: serverCurrentDayIndex,
  noScheduledDayMessage = null,
  inProgressSessionId,
  completedDayIndexes,
  inSessionDayIndex,
  loggedSetCountsByDayIndex,
  routineName,
  startDate,
  floatingHeaderSlotId,
  headerStatus,
  switchFloatingHeaderSlotId,
  initialPickerOpen = false,
  initialSelectedDayIndex = null,
  progressionReviewItems = [],
  progressionStatusItems = [],
  progressionRoutineId,
  applyProgressionReviewCandidateAction,
  revertProgressionReviewCandidateAction,
  promoteExerciseAction,
  todayDate = null,
  doneToday = false,
  week = null,
}: {
  days: TodayDay[];
  currentDayIndex: number | null;
  noScheduledDayMessage?: string | null;
  inProgressSessionId?: string | null;
  completedDayIndexes?: number[];
  inSessionDayIndex?: number | null;
  loggedSetCountsByDayIndex?: Record<number, number>;
  routineName: string;
  startDate: string | null;
  floatingHeaderSlotId?: string;
  switchFloatingHeaderSlotId?: string;
  /** Inline status on the Today title line ("– Offline"), see ScreenHeader `status`. */
  headerStatus?: ReactNode;
  /** Open Switch Day on first render (dev previews of the picker only; the live page always starts closed). */
  initialPickerOpen?: boolean;
  /** Select this day on first render instead of today (dev previews only). */
  initialSelectedDayIndex?: number | null;
  progressionReviewItems?: ProgressionReviewDisplayItem[];
  progressionStatusItems?: ProgressionStatusSurfaceItem[];
  progressionRoutineId?: string | null;
  applyProgressionReviewCandidateAction?: (payload: {
    routineId: string;
    routineDayExerciseId: string;
    candidateType: ProgressionReviewDisplayItem["type"];
    linkedRoutineDayExerciseIds?: string[];
    expectedFromTarget?: ProgressionTargetPlan | null;
  }) => Promise<ActionResult<ProgressionReviewApplyResult>>;
  revertProgressionReviewCandidateAction?: (payload: {
    routineId: string;
    routineDayExerciseId: string;
    previousTarget: ProgressionTargetPlan;
    appliedTarget: ProgressionTargetPlan;
    linkedPreviousTargets?: ProgressionReviewRevertTargetSnapshot[];
  }) => Promise<ActionResult>;
  /**
   * Manual Promote (`promoteExerciseAction` from `src/app/progression-review/actions.ts`; dev previews pass a local
   * stub). When given, a promote card whose bar is full (100%) shows Promote on the bar; a tap opens the Promote box
   * (confirm), Promote there calls this once, then the box shows the new goal and Today refreshes so the bar resets.
   * Without it the card falls back to the footer action row, which goes through the same server gate.
   */
  promoteExerciseAction?: (payload: {
    routineId: string;
    routineDayExerciseId: string;
    expectedFromTarget: ProgressionTargetPlan | null;
    linkedIds?: string[];
  }) => Promise<ActionResult<ProgressionReviewApplyResult>>;
  /** Calendar today (YYYY-MM-DD, routine zone): lets the Next line name a date ("Next: Pull A on Fri, Nov 27"). */
  todayDate?: string | null;
  /** A workout on this routine was finished today and none is in progress: today's day shows "Done today". */
  doneToday?: boolean;
  /** Week strip, missed-day card, Shift and Skip (v6 PR 7). Needs `todayDate`. */
  week?: TodayWeekData | null;
}) {
  const weekActive = Boolean(week && todayDate);
  const [weekPrefs, setWeekPrefs] = useState<TodayWeekPrefs | null>(week?.initialPrefs ?? null);
  const weekPrefsRef = useRef<TodayWeekPrefs | null>(week?.initialPrefs ?? null);
  const updateWeekPrefs = useCallback((update: (previous: TodayWeekPrefs) => TodayWeekPrefs) => {
    const previous = weekPrefsRef.current;
    if (!previous) {
      return;
    }
    const next = update(previous);
    weekPrefsRef.current = next;
    setWeekPrefs(next);
    writeTodayWeekPrefsCookie(next);
  }, []);
  const weekShift = weekActive ? weekPrefs?.shift ?? null : null;
  const buildWeekCells = useCallback((shift: TodayWeekPrefs["shift"]) => {
    if (!week || !todayDate) {
      return [] as TodayWeekCell[];
    }
    return buildTodayWeek({
      todayDate,
      dayIndexByDate: week.dayIndexByDate,
      days: days.map((day) => ({ dayIndex: day.dayIndex, isRest: day.isRest, isOptional: day.isOptional })),
      doneDates: week.doneDates,
      routineStartDate: week.routineStartDate,
      shift,
    });
  }, [days, todayDate, week]);
  const weekCells = useMemo(() => buildWeekCells(weekShift), [buildWeekCells, weekShift]);
  // A Shift moves which routine day falls on today; everywhere below, "today's day" means this one.
  const shiftedTodayDayIndex = weekShift ? weekCells.find((cell) => cell.isToday)?.dayIndex ?? null : null;
  const currentDayIndex = shiftedTodayDayIndex ?? serverCurrentDayIndex;
  const [selectedDate, setSelectedDate] = useState<string | null>(weekActive ? todayDate : null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(() => initialSelectedDayIndex ?? currentDayIndex ?? days[0]?.dayIndex ?? 1);
  const [isPickerOpen, setIsPickerOpen] = useState(initialPickerOpen);
  const [selectedDayAppliedPins, setSelectedDayAppliedPins] = useState<ProgressionAppliedPin[]>([]);
  const [cardConfirmItem, setCardConfirmItem] = useState<ProgressionReviewDisplayItem | null>(null);
  const [cardConfirmSelectedIds, setCardConfirmSelectedIds] = useState<string[]>([]);
  const [cardPendingItemId, setCardPendingItemId] = useState<string | null>(null);
  const [cardActionError, setCardActionError] = useState<string | null>(null);
  const [promoteFlow, setPromoteFlow] = useState<{
    item: ProgressionReviewDisplayItem;
    phase: "confirm" | "done";
    rows: PromoteStatRow[];
  } | null>(null);
  const [promoteSelectedIds, setPromoteSelectedIds] = useState<string[]>([]);
  const toast = useToast();
  const [isCardActionPending, startCardActionTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    const syncActiveSession = () => {
      const hintSessionId = readActiveSessionHint()?.sessionId ?? null;
      if (!inProgressSessionId && hintSessionId) {
        clearActiveSessionHint(hintSessionId);
        router.refresh();
      }
    };

    syncActiveSession();
    window.addEventListener(ACTIVE_SESSION_EVENT, syncActiveSession as EventListener);

    return () => {
      window.removeEventListener(ACTIVE_SESSION_EVENT, syncActiveSession as EventListener);
    };
  }, [inProgressSessionId, router]);

  useEffect(() => {
    setSelectedDayIndex((current) => {
      if (days.some((day) => day.dayIndex === current)) {
        return current;
      }

      return currentDayIndex ?? days[0]?.dayIndex ?? current;
    });
  }, [currentDayIndex, days]);


  const [floatingHeaderTarget, setFloatingHeaderTarget] = useState<HTMLElement | null>(null);
  const [switchFloatingHeaderTarget, setSwitchFloatingHeaderTarget] = useState<HTMLElement | null>(null);
  const hasBottomActions = useHasBottomActions();

  useEffect(() => {
    if (!floatingHeaderSlotId) return;
    const syncSlot = () => {
      const nextTarget = document.getElementById(floatingHeaderSlotId);
      setFloatingHeaderTarget((current) => (current === nextTarget ? current : nextTarget));
    };

    syncSlot();
    const frameId = window.requestAnimationFrame(syncSlot);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [floatingHeaderSlotId]);

  useEffect(() => {
    if (!switchFloatingHeaderSlotId) return;
    const syncSlot = () => {
      const nextTarget = document.getElementById(switchFloatingHeaderSlotId);
      setSwitchFloatingHeaderTarget((current) => (current === nextTarget ? current : nextTarget));
    };

    syncSlot();
    const frameId = window.requestAnimationFrame(syncSlot);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [switchFloatingHeaderSlotId]);

  const mode = useMemo(() => deriveTodayScreenMode({
    days,
    selectedDayIndex,
    currentDayIndex,
    dayPickerOpen: isPickerOpen,
    inProgressSessionId,
  }), [currentDayIndex, days, inProgressSessionId, isPickerOpen, selectedDayIndex]);

  useEffect(() => {
    document.body.dataset.todayDayPickerOpen = mode.dayPickerOpen ? "true" : "false";

    return () => {
      delete document.body.dataset.todayDayPickerOpen;
    };
  }, [mode.dayPickerOpen]);

  const togglePicker = useCallback(() => {
    setIsPickerOpen((previous) => !previous);
  }, []);

  const selectedDay = mode.selectedDay;

  // Week strip (v6 PR 7). The selected cell is the tapped date while it still shows the selected routine day; a day picked
  // from Switch day (no date) falls back to the first matching cell, today or later first.
  const selectedCell = useMemo(() => {
    if (!weekActive) {
      return null;
    }
    const tapped = weekCells.find((cell) => cell.date === selectedDate);
    if (tapped && tapped.dayIndex === selectedDayIndex) {
      return tapped;
    }
    return weekCells.find((cell) => cell.dayIndex === selectedDayIndex && !cell.isPast)
      ?? weekCells.find((cell) => cell.dayIndex === selectedDayIndex)
      ?? null;
  }, [selectedDate, selectedDayIndex, weekActive, weekCells]);
  const missedCell = useMemo(() => (
    weekActive && weekPrefs
      ? findMissedDay({ cells: weekCells, skippedDates: weekPrefs.skippedDates, shifted: Boolean(weekShift) })
      : null
  ), [weekActive, weekCells, weekPrefs, weekShift]);
  const dayNameByIndex = useMemo(() => Object.fromEntries(
    days.map((day) => [day.dayIndex, formatRoutineDayStableDisplayName({ name: day.name, dayIndex: day.dayIndex, startDate })]),
  ) as Record<number, string>, [days, startDate]);
  const previewWeekCell = useCallback((cell: TodayWeekCell) => {
    if (cell.dayIndex === null) {
      return;
    }
    // A preview only: nothing is started or saved.
    setSelectedDayIndex(cell.dayIndex);
    setSelectedDate(cell.date);
    setIsPickerOpen(false);
  }, []);
  const undoShiftWeek = useCallback(() => {
    updateWeekPrefs(withoutShift);
    if (serverCurrentDayIndex !== null) {
      setSelectedDayIndex(serverCurrentDayIndex);
    }
    setSelectedDate(todayDate);
  }, [serverCurrentDayIndex, todayDate, updateWeekPrefs]);
  const shiftMissedWeek = () => {
    if (!missedCell || !week || !todayDate) {
      return;
    }
    const shiftDays = getShiftDays({ missedDate: missedCell.date, todayDate });
    if (shiftDays === null) {
      return;
    }
    // From today on, each date shows the routine day that belonged "shiftDays" earlier, so today shows the missed day.
    // Earlier dates keep what they showed (history stays as it was).
    const shift = { fromDate: todayDate, days: shiftDays };
    updateWeekPrefs((previous) => withShift(previous, { routineId: week.routineId, weekStart: getWeekStartDate(todayDate), shift }));
    const shiftedToday = buildWeekCells(shift).find((cell) => cell.isToday)?.dayIndex ?? null;
    if (shiftedToday !== null) {
      setSelectedDayIndex(shiftedToday);
    }
    setSelectedDate(todayDate);
    toast.info(`Week shifted by ${shiftDays} ${shiftDays === 1 ? "day" : "days"}.`, {
      durationMs: 8000,
      action: { label: "Undo", onClick: undoShiftWeek },
    });
  };
  const skipMissedDay = () => {
    if (!missedCell || !week) {
      return;
    }
    const skippedDate = missedCell.date;
    updateWeekPrefs((previous) => withSkippedDate(previous, { routineId: week.routineId, date: skippedDate }));
    toast.info("Skipped. Your week carries on.", {
      durationMs: 8000,
      action: { label: "Undo", onClick: () => updateWeekPrefs((previous) => withoutSkippedDate(previous, skippedDate)) },
    });
  };
  const selectedDayProgressionReviewItems = useMemo(() => {
    if (!selectedDay) {
      return [];
    }

    return progressionReviewItems.flatMap((item) => {
      if (item.dayGroupId === selectedDay.id) {
        return [item];
      }

      const selectedLinkedTarget = item.linkedUpdate?.targets.find((target) => target.dayGroupId === selectedDay.id);
      if (!item.linkedUpdate || !selectedLinkedTarget) {
        return [];
      }

      const linkedTargets = [
        selectedLinkedTarget,
        ...item.linkedUpdate.targets.filter((target) => target.routineDayExerciseId !== selectedLinkedTarget.routineDayExerciseId),
      ];
      const dayNames = Array.from(new Set(linkedTargets.map((target) => target.dayName).filter(Boolean)));

      return [{
        ...item,
        dayName: selectedDay.name,
        dayGroupId: selectedDay.id,
        linkedUpdate: {
          ...item.linkedUpdate,
          dayNames,
          targets: linkedTargets,
        },
      }];
    });
  }, [progressionReviewItems, selectedDay]);

  const selectedDayProgressFillByExerciseId = useMemo(() => {
    const progressById = new Map<string, ProgressionStatusSurfaceItem["progress"]>();

    if (!selectedDay) {
      return progressById;
    }

    for (const item of progressionStatusItems) {
      if (item.dayGroupId === selectedDay.id && item.progress) {
        progressById.set(item.id, item.progress);
      }
    }

    for (const item of selectedDayProgressionReviewItems) {
      if (item.progress) {
        progressById.set(item.id, item.progress);
        for (const linkedTarget of item.linkedUpdate?.targets ?? []) {
          progressById.set(linkedTarget.routineDayExerciseId, item.progress);
        }
      }
    }

    return progressById;
  }, [progressionStatusItems, selectedDay, selectedDayProgressionReviewItems]);

  const selectedDayProgressionItemByExerciseId = useMemo(() => {
    const itemByExerciseId = new Map<string, ProgressionReviewDisplayItem>();

    if (!selectedDay) {
      return itemByExerciseId;
    }

    for (const item of selectedDayProgressionReviewItems) {
      itemByExerciseId.set(item.id, item);
      for (const linkedTarget of item.linkedUpdate?.targets ?? []) {
        if (linkedTarget.dayGroupId === selectedDay.id) {
          itemByExerciseId.set(linkedTarget.routineDayExerciseId, item);
        }
      }
    }

    return itemByExerciseId;
  }, [selectedDay, selectedDayProgressionReviewItems]);

  const readSelectedDayPendingAppliedPins = useCallback(() => {
    if (!progressionRoutineId || !selectedDay?.id || typeof window === "undefined") {
      return [];
    }

    try {
      const storageKey = getProgressionAppliedPinsStorageKey(progressionRoutineId);
      const raw = window.sessionStorage.getItem(storageKey);
      const pins = raw ? JSON.parse(raw) as ProgressionAppliedPin[] : [];
      return getPendingProgressionAppliedPinsForRoutineDay({
        pins: Array.isArray(pins) ? pins : [],
        routineDayId: selectedDay.id,
      });
    } catch {
      return [];
    }
  }, [progressionRoutineId, selectedDay?.id]);

  const syncSelectedDayPendingAppliedPins = useCallback(() => {
    const pins = readSelectedDayPendingAppliedPins();
    setSelectedDayAppliedPins(pins);
  }, [readSelectedDayPendingAppliedPins]);

  const persistProgressionAppliedPins = useCallback((pins: ProgressionAppliedPin[]) => {
    if (!progressionRoutineId || typeof window === "undefined") {
      return;
    }

    const storageKey = getProgressionAppliedPinsStorageKey(progressionRoutineId);
    const nextPins = pruneExpiredProgressionAppliedPins(pins);
    if (nextPins.length > 0) {
      window.sessionStorage.setItem(storageKey, JSON.stringify(nextPins));
    } else {
      window.sessionStorage.removeItem(storageKey);
    }

    window.dispatchEvent(new CustomEvent(PROGRESSION_APPLIED_PINS_CHANGED_EVENT, {
      detail: { routineId: progressionRoutineId, storageKey },
    }));
  }, [progressionRoutineId]);

  const readAllProgressionAppliedPins = useCallback(() => {
    if (!progressionRoutineId || typeof window === "undefined") {
      return [];
    }

    try {
      const raw = window.sessionStorage.getItem(getProgressionAppliedPinsStorageKey(progressionRoutineId));
      const pins = raw ? JSON.parse(raw) as ProgressionAppliedPin[] : [];
      return pruneExpiredProgressionAppliedPins(Array.isArray(pins) ? pins : []);
    } catch {
      return [];
    }
  }, [progressionRoutineId]);

  const findSelectedDayAppliedPinForExercise = useCallback((routineDayExerciseId: string) => (
    selectedDayAppliedPins.find((pin) => (
      pin.routineDayExerciseId === routineDayExerciseId
      || pin.linkedTargets?.some((target) => target.routineDayExerciseId === routineDayExerciseId) === true
      || pin.item.linkedUpdate?.targets.some((target) => target.routineDayExerciseId === routineDayExerciseId) === true
    )) ?? null
  ), [selectedDayAppliedPins]);

  useEffect(() => {
    syncSelectedDayPendingAppliedPins();
  }, [syncSelectedDayPendingAppliedPins]);

  useEffect(() => {
    window.addEventListener(PROGRESSION_APPLIED_PINS_CHANGED_EVENT, syncSelectedDayPendingAppliedPins);
    window.addEventListener("storage", syncSelectedDayPendingAppliedPins);

    return () => {
      window.removeEventListener(PROGRESSION_APPLIED_PINS_CHANGED_EVENT, syncSelectedDayPendingAppliedPins);
      window.removeEventListener("storage", syncSelectedDayPendingAppliedPins);
    };
  }, [syncSelectedDayPendingAppliedPins]);

  const applyProgressionItemFromTodayCard = useCallback((item: ProgressionReviewDisplayItem, selectedLinkedIds?: string[]) => {
    if (!progressionRoutineId || !applyProgressionReviewCandidateAction) {
      return;
    }

    const linkedTargets = item.linkedUpdate?.targets ?? [];
    const itemForAction = narrowTodayProgressionItemToSelection(item, selectedLinkedIds);

    setCardActionError(null);
    setCardPendingItemId(item.id);
    startCardActionTransition(async () => {
      const result = await applyProgressionReviewCandidateAction({
        routineId: progressionRoutineId,
        routineDayExerciseId: item.id,
        candidateType: item.type,
        linkedRoutineDayExerciseIds: linkedTargets.length > 1 ? selectedLinkedIds : item.linkedUpdate?.routineDayExerciseIds,
        expectedFromTarget: item.currentTarget,
      });

      if (result.ok && result.data) {
        const pin = buildProgressionAppliedPin({
          item: itemForAction,
          previousTarget: result.data.previousTarget,
          appliedTarget: result.data.appliedTarget,
          linkedTargets: result.data.linkedTargets,
        });
        persistProgressionAppliedPins(upsertProgressionAppliedPin(readAllProgressionAppliedPins(), pin));
        // The source day was promoted; a linked-day problem is reported, not hidden (the confirm
        // modal that shows cardActionError closes on success, so use a toast).
        if (result.data.warning) {
          toast.warning(result.data.warning);
        }
        setCardConfirmItem(null);
        setCardConfirmSelectedIds([]);
        router.refresh();
      } else if (!result.ok) {
        setCardActionError(result.error);
      }

      setCardPendingItemId(null);
    });
  }, [
    applyProgressionReviewCandidateAction,
    persistProgressionAppliedPins,
    progressionRoutineId,
    readAllProgressionAppliedPins,
    router,
    toast,
  ]);

  const revertProgressionItemFromTodayCard = useCallback((pin: ProgressionAppliedPin) => {
    if (!progressionRoutineId || !revertProgressionReviewCandidateAction) {
      return;
    }

    setCardActionError(null);
    setCardPendingItemId(pin.routineDayExerciseId);
    startCardActionTransition(async () => {
      // Drops the pin when the revert can never work again; every failure is a toast.
      await runTodayProgressionRevert({
        pin,
        routineId: progressionRoutineId,
        revertAction: revertProgressionReviewCandidateAction,
        readPins: readAllProgressionAppliedPins,
        persistPins: persistProgressionAppliedPins,
        refresh: () => router.refresh(),
        notify: toast,
      });

      setCardPendingItemId(null);
    });
  }, [
    persistProgressionAppliedPins,
    progressionRoutineId,
    readAllProgressionAppliedPins,
    revertProgressionReviewCandidateAction,
    router,
    toast,
  ]);

  const openTodayPromoteFlow = useCallback((item: ProgressionReviewDisplayItem) => {
    setPromoteFlow({ item, phase: "confirm", rows: buildPromoteStatRows(item.currentTarget, item.proposedTarget) });
    setPromoteSelectedIds((item.linkedUpdate?.targets ?? []).map((target) => target.routineDayExerciseId));
  }, []);

  const closeTodayPromoteFlow = useCallback(() => {
    setPromoteFlow(null);
    setPromoteSelectedIds([]);
  }, []);

  const confirmTodayPromote = useCallback(() => {
    if (!promoteFlow || promoteFlow.phase !== "confirm" || !progressionRoutineId || !promoteExerciseAction) {
      return;
    }
    const item = promoteFlow.item;
    const linkedTargets = item.linkedUpdate?.targets ?? [];
    const choosesLinkedDays = linkedTargets.length > 1;
    if (choosesLinkedDays && promoteSelectedIds.length === 0) {
      return;
    }
    const selectedLinkedIds = choosesLinkedDays ? promoteSelectedIds : undefined;

    setCardPendingItemId(item.id);
    startCardActionTransition(async () => {
      let result: ActionResult<ProgressionReviewApplyResult>;
      try {
        result = await promoteExerciseAction({
          routineId: progressionRoutineId,
          routineDayExerciseId: item.id,
          expectedFromTarget: item.currentTarget,
          linkedIds: choosesLinkedDays ? selectedLinkedIds : item.linkedUpdate?.routineDayExerciseIds,
        });
      } catch {
        // The request never came back (offline, server error page): the outcome is unknown, so say that and refresh.
        result = { ok: false, error: PROGRESSION_PROMOTE_MESSAGES.unverified };
      }

      if (result.ok && result.data) {
        // Same pin as the footer apply path, so Revert (quick undo until the workout starts) works the same way.
        const pin = buildProgressionAppliedPin({
          item: narrowTodayProgressionItemToSelection(item, selectedLinkedIds),
          previousTarget: result.data.previousTarget,
          appliedTarget: result.data.appliedTarget,
          linkedTargets: result.data.linkedTargets,
        });
        persistProgressionAppliedPins(upsertProgressionAppliedPin(readAllProgressionAppliedPins(), pin));
        if (result.data.warning) {
          toast.warning(result.data.warning);
        }
        setPromoteFlow({ item, phase: "done", rows: buildPromoteStatRows(result.data.previousTarget, result.data.appliedTarget) });
      } else {
        // Refusals (stale goal, lost race, workout in progress, read error) come back as plain copy from the server.
        setPromoteFlow(null);
        setPromoteSelectedIds([]);
        toast.error(result.ok ? PROGRESSION_PROMOTE_MESSAGES.unverified : result.error);
      }

      setCardPendingItemId(null);
      router.refresh();
    });
  }, [
    persistProgressionAppliedPins,
    progressionRoutineId,
    promoteExerciseAction,
    promoteFlow,
    promoteSelectedIds,
    readAllProgressionAppliedPins,
    router,
    toast,
  ]);

  const openTodayCardPromotion = useCallback((item: ProgressionReviewDisplayItem) => {
    const linkedTargets = item.linkedUpdate?.targets ?? [];
    if (linkedTargets.length > 1) {
      setCardActionError(null);
      setCardConfirmItem(item);
      setCardConfirmSelectedIds(linkedTargets.map((target) => target.routineDayExerciseId));
      return;
    }

    applyProgressionItemFromTodayCard(item);
  }, [applyProgressionItemFromTodayCard]);

  const daySummary = selectedDay
    ? getTodayDaySummary(selectedDay)
    : null;
  const daySummaryTone = selectedDay ? getTodayDaySummaryTone(selectedDay) : null;
  const completedDayIndexSet = useMemo(() => new Set(completedDayIndexes ?? []), [completedDayIndexes]);
  const hasSelectedDayRows = Boolean(selectedDay && selectedDay.exercises.length > 0);
  // The three quiet states (rest day, no exercises, no scheduled workout) share ONE card: TodayEmptyDayCard
  // (centred title, no second line, at most one action). Rest day for the closed-picker, selected-rest-day case;
  // getTodayDaySummaryTone returns no tone for rest days, so without it the body would be empty.
  const selectedDayNextUp = useMemo(() => {
    const next = selectedDay
      ? resolveTodayNextUp(
        days.map((day) => ({ dayIndex: day.dayIndex, name: day.name, isRest: day.isRest, exerciseCount: day.exercises.length, occurrenceWeekday: day.occurrenceWeekday })),
        selectedDay.dayIndex,
        // Only today's own day can name a date: each routine day is one calendar day from here.
        { todayDate: selectedDay.dayIndex === currentDayIndex ? todayDate : null },
      )
      : null;
    return next ? { ...next, onShow: () => setSelectedDayIndex(next.dayIndex) } : null;
  }, [currentDayIndex, days, selectedDay, todayDate]);
  // After Finish (wave 2 "Start fast"): today's own day says "Done today" with the next day, instead of offering
  // the same workout again. Switching to another day still shows its list and Start.
  const showDoneToday = Boolean(
    doneToday
    && !inProgressSessionId
    && !mode.dayPickerOpen
    && selectedDay
    && !selectedDay.isRest
    && selectedDay.dayIndex === currentDayIndex,
  );
  const doneTodayCard = showDoneToday ? <TodayEmptyDayCard kind="done" nextUp={selectedDayNextUp} /> : null;
  const showPrimaryAction = mode.cta.showPrimary && !showDoneToday;
  const selectedDayRestCard = useMemo(() => {
    if (mode.dayPickerOpen || !mode.restDay || !selectedDay) {
      return null;
    }

    if (weekActive) {
      return <TodayRestCard canTrainAnyway={Boolean(selectedDayNextUp)} onTrainAnyway={() => selectedDayNextUp?.onShow()} />;
    }

    return <TodayEmptyDayCard kind="rest" nextUp={selectedDayNextUp} />;
  }, [mode.dayPickerOpen, mode.restDay, selectedDay, selectedDayNextUp, weekActive]);

  // v6 PR 7 nodes around the list: the missed-day card and shift note (today's view only), the day block, the tip.
  const viewingToday = Boolean(selectedCell?.isToday);
  const missedDayNode = weekActive && missedCell && missedCell.dayIndex !== null && viewingToday
    && !mode.dayPickerOpen && !inProgressSessionId && !showDoneToday
    ? (
      <TodayMissedDayCard
        weekdayLong={missedCell.weekdayLong}
        dayName={dayNameByIndex[missedCell.dayIndex] ?? "your workout"}
        canShift={week?.scheduleMode !== "rolling_n_day" && getShiftDays({ missedDate: missedCell.date, todayDate: todayDate ?? "" }) !== null}
        onDoItToday={() => previewWeekCell(missedCell)}
        onShiftWeek={shiftMissedWeek}
        onSkip={skipMissedDay}
      />
    )
    : null;
  const shiftNoteNode = weekActive && weekShift && !mode.dayPickerOpen
    ? <TodayShiftNote days={weekShift.days} onUndo={undoShiftWeek} />
    : null;
  const weekStripNode = weekActive && !mode.dayPickerOpen
    ? (
      <TodayWeekStrip
        cells={weekCells}
        selectedDate={selectedCell?.date ?? null}
        dayNameByIndex={dayNameByIndex}
        onSelectDate={previewWeekCell}
      />
    )
    : null;
  const dayBlockNode = useMemo(() => {
    if (!weekActive || mode.dayPickerOpen || !selectedDay || selectedDay.isRest || noScheduledDayMessage?.trim()) {
      return null;
    }
    const rolling = week?.scheduleMode === "rolling_n_day";
    const position = rolling ? `Day ${selectedDay.dayIndex} of ${days.length}` : selectedCell?.weekdayLong ?? null;
    return (
      <TodayDayBlock
        eyebrow={[routineName.trim(), position].filter(Boolean).join(" \u00b7 ")}
        title={formatRoutineDayStableDisplayName({ name: selectedDay.name, dayIndex: selectedDay.dayIndex, startDate })}
        stats={buildTodayDayStats(selectedDay.exercises)}
      />
    );
  }, [days.length, mode.dayPickerOpen, noScheduledDayMessage, routineName, selectedCell?.weekdayLong, selectedDay, startDate, week?.scheduleMode, weekActive]);
  const firstTimeTipNode = weekActive && week?.showFirstTimeTip && weekPrefs && !weekPrefs.tipDismissed
    && !mode.dayPickerOpen && selectedDay && !selectedDay.isRest && selectedDay.exercises.length > 0
    ? <TodayFirstTimeTip onDismiss={() => updateWeekPrefs(withTipDismissed)} />
    : null;
  // `noScheduledDayMessage` is a presence flag now: the card has no second line, so its text is not shown.
  // [Edit routine] opens the routine editor (/routines/[id]/edit?returnTo=/today), where the schedule is set; back returns to Today.
  const noScheduledDayNotice = useMemo(() => {
    if (mode.dayPickerOpen || !noScheduledDayMessage?.trim()) {
      return null;
    }

    return (
      <TodayEmptyDayCard
        kind="noSchedule"
        actionHref={progressionRoutineId ? getRoutineEditHref(progressionRoutineId, "/today") : null}
      />
    );
  }, [mode.dayPickerOpen, noScheduledDayMessage, progressionRoutineId]);
  const selectedDaySummaryNode = useMemo(() => {
    if (!mode.summaryVisible || !daySummary || !daySummaryTone) {
      return null;
    }

    return (
      <TodayDayStateCard
        tone={daySummaryTone}
        title={daySummaryTone === "blocking" ? "Edit this day first" : "Some exercises will be skipped"}
        body={daySummary}
      />
    );
  }, [daySummary, daySummaryTone, mode.summaryVisible]);
  // Empty training day (no exercises, nothing invalid): say so and offer the way out. The page was blank
  // apart from the header and Switch Day (C1 finding 3). [Edit day] opens the Edit Day editor for this day
  // (/routines/[id]/edit/day/[dayId]) and returns to Today.
  const emptyTrainingDayCard = useMemo(() => {
    if (mode.dayPickerOpen || !mode.emptyTrainingDay || !selectedDay || noScheduledDayNotice) {
      return null;
    }

    return (
      <TodayEmptyDayCard
        kind="empty"
        actionHref={progressionRoutineId ? getRoutineDayEditHref(progressionRoutineId, selectedDay.id, "/today") : null}
        nextUp={selectedDayNextUp}
      />
    );
  }, [mode.dayPickerOpen, mode.emptyTrainingDay, noScheduledDayNotice, progressionRoutineId, selectedDay, selectedDayNextUp]);

  // One "Today" tab header (DESIGN-CONTRACT.md section 15). Picker closed: the subtitle names the selected day and
  // routine. Picker open: it names the routine whose days are listed below.
  const headerNode = selectedDay && !mode.dayPickerOpen
    ? (
      <ScreenHeader
        kind="tab"
        title="Today"
        subtitle={(weekActive && todayDate ? formatTodayHeaderDate(todayDate) : null) ?? formatTodayHeaderSubtitle(
          formatRoutineDayStableDisplayName({ name: selectedDay.name, dayIndex: selectedDay.dayIndex, startDate }),
          routineName,
          { dayIndex: selectedDay.dayIndex, dayCount: days.length },
        )}
        status={headerStatus}
      />
    )
    : null;
  const switchHeaderNode = selectedDay && mode.dayPickerOpen
    ? <ScreenHeader kind="tab" title="Today" subtitle={routineName.trim() || null} status={headerStatus} />
    : null;

  // ONE primary in the dock (wave 2 "Start fast"): Start or Resume alone. Switching day is a quiet text link under
  // the list ("Not today? Switch day"). With no primary (rest, empty, done, picker open) the dock keeps the single
  // Switch day / Hide toggle so the screen always has one way forward. Exactly one control carries the
  // today-day-picker id at a time.
  const actionsNode = useMemo(() => {
    if (mode.dayPickerOpen || !showPrimaryAction) {
      return (
        <BottomActionSingle>
          <BottomDockButton
            id="today-day-picker"
            type="button"
            intent="toggleActive"
            onClick={togglePicker}
            aria-expanded={mode.dayPickerOpen}
            aria-controls="today-day-selector-list"
          >
            <span>{mode.dayPickerOpen ? "Hide" : "Switch day"}</span>
          </BottomDockButton>
        </BottomActionSingle>
      );
    }

    return (
      <BottomActionSingle>
        {mode.cta.primaryLabel === "Resume Workout" ? (
          <TodayStartButton
            sessionId={inProgressSessionId ?? undefined}
            returnTo="/today"
            fullWidth
            className="w-full"
            label="Resume workout"
          />
        ) : (
          <TodayStartButton
            selectedDayIndex={selectedDayIndex}
            routineId={progressionRoutineId ?? undefined}
            dayId={selectedDay?.id}
            returnTo="/today"
            fullWidth
            className="w-full"
          />
        )}
      </BottomActionSingle>
    );
  }, [
    inProgressSessionId,
    mode.cta.primaryLabel,
    mode.dayPickerOpen,
    progressionRoutineId,
    selectedDay?.id,
    selectedDayIndex,
    showPrimaryAction,
    togglePicker,
  ]);
  // A bare <button> picks up the global unlayered `button` rule (border, fill, text colour), which beats utilities:
  // the `!` overrides keep this a text link, not a boxed button (seen in phone captures, not in tests).
  const switchDayLink = !mode.dayPickerOpen && showPrimaryAction ? (
    <p className="pt-1 text-center text-sm text-[rgb(var(--text-secondary))]">
      Not today?{" "}
      <button
        id="today-day-picker"
        type="button"
        onClick={togglePicker}
        aria-expanded={false}
        aria-controls="today-day-selector-list"
        data-today-switch-day-link="true"
        className="inline-flex min-h-11 items-center !border-transparent !bg-transparent px-1 font-semibold !text-[rgb(var(--accent))] !shadow-none underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.6)] [-webkit-tap-highlight-color:transparent]"
      >
        Switch day
      </button>
    </p>
  ) : null;

  usePublishBottomActions(actionsNode);

  useEffect(() => {
    if (typeof document === "undefined" || document.body.dataset.mobileRegression !== "true") {
      return;
    }

    const hasResolvedFloatingHeader = !floatingHeaderSlotId || Boolean(floatingHeaderTarget);
    if (hasResolvedFloatingHeader && hasBottomActions) {
      document.body.dataset.mobileRegressionTodayShellReady = "true";
      return () => {
        delete document.body.dataset.mobileRegressionTodayShellReady;
      };
    }

    delete document.body.dataset.mobileRegressionTodayShellReady;
    return () => {
      delete document.body.dataset.mobileRegressionTodayShellReady;
    };
  }, [floatingHeaderSlotId, floatingHeaderTarget, hasBottomActions]);

  return (
    <>
      {headerNode && floatingHeaderTarget ? createPortal(headerNode, floatingHeaderTarget) : null}
      {switchHeaderNode && switchFloatingHeaderTarget ? createPortal(switchHeaderNode, switchFloatingHeaderTarget) : null}
      <div className={cn(
        "flex min-h-0 flex-col",
      )}>
        {!mode.noRoutine && selectedDay ? (
          <TodayOverviewScaffold>
            {mode.contentShellVisible ? (
              // Closed picker: a column with the same 8px gap as the card list (cardTokens.list), so a state card
              // (rest, empty, no scheduled workout, skipped summary) never touches the first exercise card.
              <div className={mode.dayPickerOpen ? ROUTINE_CONTENT_GAP_CLASS_NAME : "flex flex-col gap-2 pt-0.5"}>
                {mode.dayPickerOpen ? (
                  <TodaySwitchDayList
                    days={days}
                    startDate={startDate}
                    currentDayIndex={currentDayIndex}
                    selectedDayIndex={selectedDayIndex}
                    completedDayIndexes={completedDayIndexSet}
                    inSessionDayIndex={inSessionDayIndex}
                    onSelectDay={(dayIndex) => {
                      setSelectedDayIndex(dayIndex);
                      setIsPickerOpen(false);
                    }}
                  />
                ) : null}

                {weekStripNode}

                {dayBlockNode}

                {shiftNoteNode}

                {missedDayNode}

                {firstTimeTipNode}

                {selectedDayRestCard ?? selectedDaySummaryNode}

                {noScheduledDayNotice ?? emptyTrainingDayCard}

                {doneTodayCard}

                {mode.dayRowsVisible && hasSelectedDayRows && !showDoneToday ? (
                  <TodayExerciseList
                    exercises={selectedDay.exercises}
                    getRowExtras={(exercise) => {
                      const cardReadyItem = selectedDayProgressionItemByExerciseId.get(exercise.id) ?? null;
                      const cardAppliedPin = findSelectedDayAppliedPinForExercise(exercise.id);
                      const cardActionPending = isCardActionPending && (
                        cardPendingItemId === cardReadyItem?.id
                        || cardPendingItemId === cardAppliedPin?.routineDayExerciseId
                      );
                      const cardProgressFill = deriveExerciseCardProgressFill({
                        progressFill: selectedDayProgressFillByExerciseId.get(exercise.id) ?? null,
                        candidateType: cardReadyItem?.type ?? null,
                      });
                      const canShowCardAction = canShowProgressionCardAction({
                        candidateType: cardReadyItem?.type,
                        progressPercent: cardProgressFill.progressPercent,
                      });
                      // A full promote bar gets Promote on the bar (opens the Promote box); Revert, a deload, or a
                      // picker without the promote action keep the footer row.
                      const cardBarPromote = Boolean(
                        promoteExerciseAction
                        && progressionRoutineId
                        && !cardAppliedPin
                        && cardReadyItem?.type === "promote"
                        && canShowCardAction
                        && cardProgressFill.state === "ready",
                      );
                      const cardProgressionAction = cardAppliedPin || (canShowCardAction && !cardBarPromote);
                      const cardPromoteTargetPair = cardReadyItem
                        ? resolveTodayProgressionTargetDisplayPair(cardReadyItem)
                        : null;
                      const cardActionIntent = cardReadyItem ? getTodayProgressionActionIntent(cardReadyItem) : "positive";
                      const cardActionArrowClassName = cardReadyItem ? getTodayProgressionActionArrowClassName(cardReadyItem) : "text-[rgb(var(--accent-divider-rgb)/0.95)]";
                      return {
                        progress: cardProgressFill.fill ? {
                              label: `Progression: ${cardProgressFill.fill.label}`,
                              percent: cardProgressFill.fill.percent,
                              tone: cardProgressFill.state === "ready" ? "complete" : "default",
                              promote: cardBarPromote && cardReadyItem ? {
                                onPromote: () => openTodayPromoteFlow(cardReadyItem),
                                pending: cardActionPending,
                              } : null,
                            } : null,
                        footer: cardProgressionAction ? (
                              <CardActionRow
                                label={`Progression update for ${exercise.name}`}
                                actions={[{
                                  key: "progression",
                                  intent: cardAppliedPin ? "neutral" : cardActionIntent === "danger" ? "danger" : "primary",
                                  disabled: cardActionPending,
                                  onPress: () => {
                                    if (cardActionPending) {
                                      return;
                                    }
                                    if (cardAppliedPin) {
                                      revertProgressionItemFromTodayCard(cardAppliedPin);
                                      return;
                                    }
                                    if (cardReadyItem && canShowCardAction) {
                                      openTodayCardPromotion(cardReadyItem);
                                    }
                                  },
                                  label: (
                                    <span className="inline-flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
                                      {cardAppliedPin
                                        ? cardActionPending ? "Reverting..." : "Revert"
                                        : cardActionPending ? "Applying..." : (
                                          <>
                                            <span>{cardReadyItem?.actionLabel ?? "Apply update"}</span>
                                            {cardPromoteTargetPair ? (
                                              <>
                                                <SignatureMiniPipe />
                                                <AccentDotSeparatedText
                                                  text={cardPromoteTargetPair.current}
                                                  className="min-w-0 gap-x-1.5 gap-y-0"
                                                  itemClassName="text-[rgb(var(--text-secondary)/0.96)]"
                                                />
                                                <span className={cn("inline-flex min-w-4 items-center justify-center text-[12px] font-bold", cardActionArrowClassName)}>
                                                  {"→"}
                                                </span>
                                                <AccentDotSeparatedText
                                                  text={cardPromoteTargetPair.proposed}
                                                  className="min-w-0 gap-x-1.5 gap-y-0"
                                                  itemClassName="text-[rgb(var(--text-secondary)/0.96)]"
                                                />
                                              </>
                                            ) : null}
                                          </>
                                        )}
                                    </span>
                                  ),
                                }]}
                              />
                            ) : undefined,
                      };
                    }}
                  />
                ) : null}

                {switchDayLink}
              </div>
            ) : null}
          </TodayOverviewScaffold>
        ) : null}

        {cardConfirmItem ? (
          <ConfirmDestructiveModal
            open
            title={getTodayProgressionActionModalTitle(cardConfirmItem)}
            titleVariant="raw"
            description="Choose which matching routine days should receive this update."
            details={cardActionError ?? undefined}
            confirmLabel={cardConfirmItem.actionLabel}
            confirmActionLabel={`${cardConfirmItem.actionLabel} selected`}
            cancelLabel="Cancel"
            confirmVariant={cardConfirmItem.type === "deload" ? "destructive" : "primary"}
            isLoading={isCardActionPending}
            confirmDisabled={cardConfirmSelectedIds.length === 0}
            onCancel={() => {
              if (isCardActionPending) {
                return;
              }
              setCardConfirmItem(null);
              setCardConfirmSelectedIds([]);
              setCardActionError(null);
            }}
            onConfirm={() => {
              if (cardConfirmSelectedIds.length === 0) {
                return;
              }
              applyProgressionItemFromTodayCard(cardConfirmItem, cardConfirmSelectedIds);
            }}
          >
            <TodayLinkedDayChooser
              item={cardConfirmItem}
              selectedIds={cardConfirmSelectedIds}
              onChange={setCardConfirmSelectedIds}
              disabled={isCardActionPending}
            />
          </ConfirmDestructiveModal>
        ) : null}

        <PromoteCelebration
          open={promoteFlow !== null}
          phase={promoteFlow?.phase ?? "confirm"}
          exerciseName={promoteFlow?.item.exerciseName ?? ""}
          rows={promoteFlow?.rows ?? []}
          pending={isCardActionPending && cardPendingItemId === promoteFlow?.item.id}
          confirmDisabled={(promoteFlow?.item.linkedUpdate?.targets.length ?? 0) > 1 && promoteSelectedIds.length === 0}
          onConfirm={confirmTodayPromote}
          onClose={closeTodayPromoteFlow}
        >
          {promoteFlow && (promoteFlow.item.linkedUpdate?.targets.length ?? 0) > 1 ? (
            <TodayLinkedDayChooser
              item={promoteFlow.item}
              selectedIds={promoteSelectedIds}
              onChange={setPromoteSelectedIds}
              disabled={isCardActionPending}
            />
          ) : null}
        </PromoteCelebration>
      </div>
    </>
  );
}
