"use client";

// New working weight (v6 PR 9): everything the workout screen shows about changing a weight, in one client component so the
// big session screen stays small. It owns: the "Make 225 lb your new working weight?" prompt (after a working set at 110% or
// more of the plan), the "New working weight" sheet (Change, Re-test), the "How weights go up" sheet, and the Undo notice.
// The screen passes the exercises, the logged sets and the four server actions; without the actions nothing here shows.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { useRouter } from "next/navigation";
import { AppButton } from "@/components/ui/AppButton";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/ToastProvider";
import type { ActionResult } from "@/lib/action-result";
import {
  buildWeightStepChips,
  buildWhatChanges,
  nudgeWeight,
  readPlanWeight,
  shouldAskNewWorkingWeight,
  type NewWorkingWeightScope,
  type WorkingWeightApplyResult,
  type WorkingWeightContext,
} from "@/lib/new-working-weight";
import { buildRulesSheetCopy, formatRuleNumber, formatRuleWeight, type RuleWeightUnit } from "@/lib/progression-rule-words";

export type WorkingWeightActions = {
  read: (payload: { sessionId: string; sessionExerciseId: string }) => Promise<ActionResult<WorkingWeightContext>>;
  apply: (payload: {
    sessionId: string;
    sessionExerciseId: string;
    newWeight: number;
    scope: NewWorkingWeightScope;
    updateSavedWorkouts?: boolean;
  }) => Promise<ActionResult<WorkingWeightApplyResult>>;
  undo: (payload: { sessionId: string; sessionExerciseId: string; result: WorkingWeightApplyResult }) => Promise<ActionResult>;
  retest: (payload: { sessionId: string; sessionExerciseId: string; retest: boolean }) => Promise<ActionResult>;
};

export type WorkingWeightExercise = {
  id: string;
  name: string;
  isSkipped: boolean;
  measurementType?: string | null;
  quickLogTarget?: { repsMin?: number; repsMax?: number; weightMin?: number; weightMax?: number } | null;
  targetSetsMin?: number | null;
  targetSetsMax?: number | null;
  initialSets: Array<{ weight?: number | null; reps?: number | null; is_warmup?: boolean | null }>;
};

export type WorkingWeightRequest = { exerciseId: string; kind: "change" | "rules" } | null;

type PromptState = { exerciseId: string; weight: number; planWeight: number };

const ASKED_KEY_PREFIX = "fitness:new-working-weight-asked:";
const UNDO_WINDOW_MS = 10000;

function readAsked(sessionId: string): Set<string> {
  try {
    const raw = window.sessionStorage.getItem(`${ASKED_KEY_PREFIX}${sessionId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

function writeAsked(sessionId: string, asked: Set<string>) {
  try {
    window.sessionStorage.setItem(`${ASKED_KEY_PREFIX}${sessionId}`, JSON.stringify([...asked]));
  } catch {
    // Storage can be blocked; the in-memory set still stops a second ask in this visit.
  }
}

function planWeightOf(exercise: WorkingWeightExercise) {
  return exercise.quickLogTarget ? readPlanWeight({
    weightMin: exercise.quickLogTarget.weightMin ?? null,
    weightMax: exercise.quickLogTarget.weightMax ?? null,
  }) : null;
}

export function WorkingWeightController({
  sessionId,
  unit,
  exercises,
  setsByExerciseId,
  actions,
  request,
  onRequestDone,
}: {
  sessionId: string;
  unit: RuleWeightUnit;
  exercises: WorkingWeightExercise[];
  setsByExerciseId: Record<string, Array<{ weight?: number | null; reps?: number | null; is_warmup?: boolean | null }> | undefined>;
  actions: WorkingWeightActions | null;
  request: WorkingWeightRequest;
  onRequestDone: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [changeExerciseId, setChangeExerciseId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [context, setContext] = useState<WorkingWeightContext | null>(null);
  const [draftWeight, setDraftWeight] = useState<number | null>(null);
  const [scope, setScope] = useState<NewWorkingWeightScope>("plan");
  const [updateSaved, setUpdateSaved] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const loggedCountsRef = useRef<Record<string, number> | null>(null);
  const askedRef = useRef<Set<string> | null>(null);
  const exercisesById = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises]);

  // Prompt detection: only sets added since the last look are checked, so opening or reloading a workout never asks.
  useEffect(() => {
    if (!actions) {
      return;
    }
    const counts: Record<string, number> = {};
    const previous = loggedCountsRef.current;
    for (const exercise of exercises) {
      const sets = setsByExerciseId[exercise.id] ?? exercise.initialSets;
      counts[exercise.id] = sets.length;
      if (previous === null || exercise.isSkipped || (exercise.measurementType ?? "reps") !== "reps") {
        continue;
      }
      const before = previous[exercise.id] ?? sets.length;
      if (sets.length <= before) {
        continue;
      }
      askedRef.current ??= readAsked(sessionId);
      const latest = sets[sets.length - 1];
      const planWeight = planWeightOf(exercise);
      if (!latest) {
        continue;
      }
      const ask = shouldAskNewWorkingWeight({
        set: { weight: latest.weight, reps: latest.reps, isWarmup: latest.is_warmup === true },
        planWeight,
        repsMin: exercise.quickLogTarget?.repsMin ?? null,
        alreadyAsked: askedRef.current.has(exercise.id),
      });
      if (ask && typeof latest.weight === "number" && planWeight !== null) {
        askedRef.current.add(exercise.id);
        writeAsked(sessionId, askedRef.current);
        setPrompt({ exerciseId: exercise.id, weight: latest.weight, planWeight });
        setScope("plan");
        setUpdateSaved(null);
        setContext(null);
        void actions.read({ sessionId, sessionExerciseId: exercise.id }).then((result) => {
          if (result.ok && result.data) {
            setContext(result.data);
          }
        });
        break;
      }
    }
    loggedCountsRef.current = counts;
  }, [actions, exercises, sessionId, setsByExerciseId]);

  // Opening Change or the rules sheet from the More sheet, the exercise sheet or the up-line.
  useEffect(() => {
    if (!request || !actions) {
      return;
    }
    if (request.kind === "rules") {
      setRulesOpen(true);
      onRequestDone();
      return;
    }
    const exercise = exercisesById.get(request.exerciseId);
    setChangeExerciseId(request.exerciseId);
    setContext(null);
    setScope("plan");
    setUpdateSaved(null);
    setDraftWeight(exercise ? planWeightOf(exercise) : null);
    void actions.read({ sessionId, sessionExerciseId: request.exerciseId }).then((result) => {
      if (result.ok && result.data) {
        setContext(result.data);
        if (result.data.weight !== null) {
          setDraftWeight((current) => current ?? result.data?.weight ?? null);
        }
      } else {
        toast.error(result.ok ? "Could not open this." : result.error);
      }
    });
    onRequestDone();
  }, [actions, exercisesById, onRequestDone, request, sessionId, toast]);

  const closeChange = useCallback(() => {
    setChangeExerciseId(null);
    setDraftWeight(null);
  }, []);

  const apply = useCallback(
    async (exerciseId: string, newWeight: number, chosenScope: NewWorkingWeightScope, chosenUpdateSaved: boolean) => {
      if (!actions || pending) {
        return;
      }
      setPending(true);
      try {
        const result = await actions.apply({
          sessionId,
          sessionExerciseId: exerciseId,
          newWeight,
          scope: chosenScope,
          updateSavedWorkouts: chosenUpdateSaved,
        });
        if (!result.ok || !result.data) {
          toast.error(result.ok ? "Could not save that weight." : result.error);
          return;
        }
        const applied = result.data;
        haptic("pr");
        setPrompt(null);
        closeChange();
        const weightText = formatRuleWeight(newWeight, unit);
        const message = chosenScope === "plan" ? `${weightText} is your new working weight.` : `${weightText} for the rest of today.`;
        toast.info(message, {
          durationMs: UNDO_WINDOW_MS,
          action: {
            label: "Undo",
            onClick: () => {
              void actions.undo({ sessionId, sessionExerciseId: exerciseId, result: applied }).then((undone) => {
                if (undone.ok) {
                  toast.info("Put the weight back.");
                  router.refresh();
                } else {
                  toast.error(undone.error);
                }
              });
            },
          },
        });
        router.refresh();
      } finally {
        setPending(false);
      }
    },
    [actions, closeChange, pending, router, sessionId, toast, unit],
  );

  const retest = useCallback(
    async (exerciseId: string, next: boolean) => {
      if (!actions) {
        return;
      }
      const result = await actions.retest({ sessionId, sessionExerciseId: exerciseId, retest: next });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setContext((current) => (current ? { ...current, findWeight: next } : current));
      toast.info(next ? "Next time starts with a test set to find your weight." : "Re-test is off.");
    },
    [actions, sessionId, toast],
  );

  if (!actions) {
    return null;
  }

  const promptExercise = prompt ? exercisesById.get(prompt.exerciseId) : null;
  const changeExercise = changeExerciseId ? exercisesById.get(changeExerciseId) : null;
  const rules = buildRulesSheetCopy({ unit });
  const linked = context?.linkedWorkouts ?? [];
  const remainingFor = (exercise: WorkingWeightExercise | null | undefined) => {
    if (!exercise) {
      return null;
    }
    const goal = exercise.targetSetsMax ?? exercise.targetSetsMin ?? null;
    const logged = (setsByExerciseId[exercise.id] ?? exercise.initialSets).filter((set) => set.is_warmup !== true).length;
    return goal === null ? null : Math.max(0, goal - logged);
  };

  const promptLines = prompt
    ? buildWhatChanges({
        scope: "plan",
        newWeight: prompt.weight,
        unit,
        days: context?.days ?? [],
        remainingSetsToday: remainingFor(promptExercise),
        updateSavedWorkouts: updateSaved === true,
        linkedWorkoutNames: linked.map((workout) => workout.name),
      })
    : [];

  const changeLines = draftWeight !== null
    ? buildWhatChanges({
        scope,
        newWeight: draftWeight,
        unit,
        days: context?.days ?? [],
        remainingSetsToday: remainingFor(changeExercise),
        updateSavedWorkouts: updateSaved === true,
        linkedWorkoutNames: linked.map((workout) => workout.name),
      })
    : [];
  const chips = buildWeightStepChips(context?.step ?? null, unit);
  const savedQuestion = (
    <fieldset className="grid gap-2 text-sm" data-testid="working-weight-saved-question">
      <legend className="text-sm font-medium text-text">Update your saved workouts too?</legend>
      <p className="text-sm text-muted">{linked.map((workout) => workout.name).join(", ")}</p>
      <div className="grid grid-cols-2 gap-2">
        <AppButton
          variant={updateSaved === true ? "primary" : "secondary"}
          size="md"
          onClick={() => setUpdateSaved(true)}
          data-testid="working-weight-saved-yes"
        >
          Yes, update them
        </AppButton>
        <AppButton
          variant={updateSaved === false ? "primary" : "secondary"}
          size="md"
          onClick={() => setUpdateSaved(false)}
          data-testid="working-weight-saved-no"
        >
          No, leave them
        </AppButton>
      </div>
    </fieldset>
  );
  const whatChanges = (lines: Array<{ id: string; text: string }>) => (
    <ul className="grid gap-1 text-sm text-muted" data-testid="working-weight-what-changes">
      {lines.map((line) => (
        <li key={line.id}>{line.text}</li>
      ))}
    </ul>
  );

  return (
    <>
      <Sheet
        open={Boolean(prompt)}
        onClose={() => setPrompt(null)}
        title={prompt ? `Make ${formatRuleWeight(prompt.weight, unit)} your new working weight?` : "New working weight"}
        titleTone="plain"
        description={prompt && promptExercise ? `${promptExercise.name}. Your plan says ${formatRuleWeight(prompt.planWeight, unit)}.` : undefined}
        dialogProps={{ "data-testid": "working-weight-prompt" }}
        footer={prompt ? (
          <div className="grid gap-2">
            <AppButton
              fullWidth
              size="lg"
              loading={pending}
              disabled={linked.length > 0 && updateSaved === null}
              onClick={() => void apply(prompt.exerciseId, prompt.weight, "plan", updateSaved === true)}
              data-testid="working-weight-update-plan"
            >
              Update my plan
            </AppButton>
            <AppButton
              fullWidth
              size="md"
              variant="secondary"
              disabled={pending}
              onClick={() => void apply(prompt.exerciseId, prompt.weight, "today", false)}
              data-testid="working-weight-just-today"
            >
              Just for today
            </AppButton>
            <AppButton
              fullWidth
              size="md"
              variant="ghost"
              disabled={pending}
              onClick={() => setPrompt(null)}
              data-testid="working-weight-keep"
            >
              {`Keep ${formatRuleWeight(prompt.planWeight, unit)}`}
            </AppButton>
          </div>
        ) : null}
      >
        {prompt ? (
          <div className="grid gap-4">
            <div className="flex items-baseline justify-between gap-3 rounded-2xl border border-border px-4 py-3" data-testid="working-weight-compare">
              <span className="text-sm text-muted">{`Plan ${formatRuleWeight(prompt.planWeight, unit)}`}</span>
              <span className="text-base font-semibold text-text">{`New ${formatRuleWeight(prompt.weight, unit)}`}</span>
            </div>
            {whatChanges(promptLines)}
            {linked.length > 0 ? savedQuestion : null}
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(changeExercise)}
        onClose={closeChange}
        title="New working weight"
        titleTone="plain"
        description={changeExercise ? changeExercise.name : undefined}
        dialogProps={{ "data-testid": "working-weight-change" }}
        footer={changeExercise && draftWeight !== null ? (
          <div className="grid gap-2">
            <AppButton
              fullWidth
              size="lg"
              loading={pending}
              disabled={scope === "plan" && linked.length > 0 && updateSaved === null}
              onClick={() => void apply(changeExercise.id, draftWeight, scope, updateSaved === true)}
              data-testid="working-weight-save"
            >
              Save
            </AppButton>
            {context?.retestAvailable ? (
              <AppButton
                fullWidth
                size="md"
                variant="secondary"
                onClick={() => void retest(changeExercise.id, !context.findWeight)}
                data-testid="working-weight-retest"
              >
                {context.findWeight ? "Turn off re-test" : "Re-test"}
              </AppButton>
            ) : null}
          </div>
        ) : null}
      >
        {changeExercise && draftWeight !== null ? (
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-3" data-testid="working-weight-stepper">
              <AppButton
                variant="secondary"
                size="lg"
                aria-label="Lower the weight"
                onClick={() => setDraftWeight(nudgeWeight(draftWeight, -(chips[0]?.amount ?? 5) / 2))}
              >
                -
              </AppButton>
              <span className="text-3xl font-semibold text-text" data-testid="working-weight-value">
                {formatRuleWeight(draftWeight, unit)}
              </span>
              <AppButton
                variant="secondary"
                size="lg"
                aria-label="Raise the weight"
                onClick={() => setDraftWeight(nudgeWeight(draftWeight, (chips[0]?.amount ?? 5) / 2))}
              >
                +
              </AppButton>
            </div>
            <div className="flex flex-wrap gap-2" data-testid="working-weight-chips">
              {chips.map((chip) => (
                <span key={chip.multiplier} className="flex gap-1">
                  <AppButton
                    size="sm"
                    variant="secondary"
                    aria-label={`Lower by ${chip.label}`}
                    onClick={() => setDraftWeight(nudgeWeight(draftWeight, -chip.amount))}
                  >
                    {`-${formatRuleNumber(chip.amount)}`}
                  </AppButton>
                  <AppButton
                    size="sm"
                    variant="secondary"
                    aria-label={`Raise by ${chip.label}`}
                    onClick={() => setDraftWeight(nudgeWeight(draftWeight, chip.amount))}
                  >
                    {`+${formatRuleNumber(chip.amount)}`}
                  </AppButton>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Where to use it">
              <AppButton
                size="md"
                variant={scope === "plan" ? "primary" : "secondary"}
                onClick={() => setScope("plan")}
                data-testid="working-weight-scope-plan"
              >
                Every day
              </AppButton>
              <AppButton
                size="md"
                variant={scope === "today" ? "primary" : "secondary"}
                onClick={() => setScope("today")}
                data-testid="working-weight-scope-today"
              >
                Just for today
              </AppButton>
            </div>
            {whatChanges(changeLines)}
            {scope === "plan" && linked.length > 0 ? savedQuestion : null}
            <button
              type="button"
              className="text-left text-sm text-muted underline-offset-2 hover:underline"
              onClick={() => setRulesOpen(true)}
              data-testid="working-weight-rules-link"
            >
              How weights go up
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted">Getting your plan...</p>
        )}
      </Sheet>

      <Sheet
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title={rules.title}
        titleTone="plain"
        description={rules.intro}
        dialogProps={{ "data-testid": "working-weight-rules" }}
      >
        <div className="grid gap-4">
          {rules.sections.map((section) => (
            <section key={section.id} className="grid gap-1" data-testid={`working-weight-rules-${section.id}`}>
              <h3 className="text-base font-semibold text-text">{section.title}</h3>
              <p className="text-sm text-muted">{section.body}</p>
              {section.rows ? (
                <dl className="mt-1 grid gap-1 text-sm">
                  {section.rows.map((row) => (
                    <div key={row.label} className="flex justify-between gap-3">
                      <dt className="text-muted">{row.label}</dt>
                      <dd className="text-text">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </section>
          ))}
        </div>
      </Sheet>
    </>
  );
}
