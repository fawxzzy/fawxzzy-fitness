"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { BottomActionSingle, BottomActionSplit } from "@/components/layout/CanonicalBottomActions";
import { BottomDockButton } from "@/components/layout/BottomDockButton";
import { BodyMap } from "@/components/body-map/BodyMap";
import { cn } from "@/lib/cn";
import { BODY_MAP_MUSCLE_SIDES, type BodyMapMuscleKey, type BodyMapMuscleStates } from "@/lib/body-map-muscles";
import {
  FLOW_AREA_MUSCLES,
  FLOW_JOINT_MUSCLES,
  FLOW_SAFETY_ACK_LABEL,
  FLOW_SYMPTOM_NOTICE,
  FLOW_WEEK_DAYS,
  FLOW_WEEK_DAY_LABELS,
  applyFlowSafetyAcknowledgment,
  flowDayHint,
  flowSpreadDays,
  getVisibleFlowQuestions,
  isFlowQuestionAnswered,
  toggleFlowMulti,
  type FlowAnswer,
  type FlowContext,
  type FlowProgress,
  type FlowQuestion,
  type FlowWrite,
} from "../flow.ts";
import { CuratedInfoCard } from "./CuratedOnboardingPrimitives";
import { FLOW_FOCUS_RING, FlowFrame } from "./FlowFrame";
import { flowQuestionPosition, flowStepKind, rememberFlowPosition } from "./flowStepMemory";
import { ScreenTransition } from "@/components/ui/ScreenTransition";
import { screenHeaderTokens } from "@/components/ui/app/headerTokens";

/** A single choice advances this long after the tap, so the chosen state is seen first. */
export const FLOW_ADVANCE_MS = 220;
/** Swipe right to go back: far enough across, and mostly horizontal. */
const SWIPE_MIN_DX = 70;
const SWIPE_MAX_DY = 50;

export type QuestionFlowProps = {
  question: FlowQuestion;
  ctx: FlowContext;
  progress: FlowProgress;
  onWrite: (write: FlowWrite) => void;
  onContinue: () => void;
  onBack: () => void;
  onSkip: () => void;
};

function CheckMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4">
      <path d="M4.5 10.5l3.6 3.6 7.4-8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChoiceRow({
  label,
  hint,
  selected,
  role,
  onPress,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  role?: "radio" | "checkbox";
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? selected : undefined}
      aria-pressed={role ? undefined : selected}
      onClick={onPress}
      className={cn(
        "flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl !border-0 px-4 py-3 text-left transition-colors duration-150",
        FLOW_FOCUS_RING,
        "text-[length:var(--ds-type-body-size)] leading-snug text-[rgb(var(--ds-ink-rgb))]",
        selected
          ? "!bg-[rgb(var(--ds-s3-rgb))] shadow-[inset_0_0_0_1.5px_rgb(var(--ds-accent-text-rgb)/0.7)]"
          : "!bg-[rgb(var(--ds-s1-rgb))] active:!bg-[rgb(var(--ds-s2-rgb))]",
      )}
    >
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint ? <span className="mt-0.5 block text-[length:var(--ds-type-caption-size)] text-[rgb(var(--ds-muted-rgb))]">{hint}</span> : null}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "grid h-6 w-6 shrink-0 place-items-center rounded-full",
          selected ? "bg-[rgb(var(--ds-accent-fill-rgb))] text-white" : "bg-[rgb(var(--ds-s2-rgb))] text-transparent",
        )}
      >
        <CheckMark />
      </span>
    </button>
  );
}

function SectionBar({ progress }: { progress: FlowProgress }) {
  const total = progress.sections.length;
  const percent = Math.round(
    ((progress.sectionIndex + (progress.sections[progress.sectionIndex]?.fill ?? 0)) / Math.max(total, 1)) * 100,
  );
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={`Section ${progress.sectionIndex + 1} of ${total}`}
      data-flow-section-bar="true"
      className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1"
    >
      {progress.sections.map((section, index) => (
        <i
          key={section.name}
          data-flow-segment={index < progress.sectionIndex ? "done" : index === progress.sectionIndex ? "current" : "todo"}
          className="relative block h-1 overflow-hidden rounded-full bg-[rgb(var(--ds-s3-rgb))]"
        >
          <b
            className={cn(
              "absolute inset-y-0 left-0 block rounded-full transition-[width] duration-300 motion-reduce:transition-none",
              index === progress.sectionIndex
                ? "bg-[rgb(var(--ds-accent-text-rgb))] shadow-[0_0_10px_rgb(var(--ds-accent-text-rgb)/0.5)]"
                : "bg-[rgb(var(--ds-accent-fill-rgb))]",
            )}
            style={{ width: `${Math.round(section.fill * 100)}%` }}
          />
        </i>
      ))}
    </div>
  );
}

export function FlowHeader({ progress, onBack }: { progress: FlowProgress; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3 px-4 pb-1 pt-2">
      <button type="button" aria-label="Back" data-flow-back="true" className={screenHeaderTokens.iconAction} onClick={onBack}>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
          <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <SectionBar progress={progress} />
    </div>
  );
}

const MUSCLE_TO_JOINT: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FLOW_JOINT_MUSCLES).flatMap(([joint, muscles]) => muscles.map((muscle) => [muscle, joint] as const)),
);
const MUSCLE_TO_AREA: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FLOW_AREA_MUSCLES).flatMap(([area, muscles]) => muscles.map((muscle) => [muscle, area] as const)),
);

/** The body figures (front and back) for the pain joints and the focus areas; tapping a muscle toggles its pick. */
function BodyPicker({
  picked,
  musclesFor,
  ownerOf,
  onToggle,
  label,
}: {
  picked: readonly string[];
  musclesFor: Readonly<Record<string, readonly string[]>>;
  ownerOf: Readonly<Record<string, string>>;
  onToggle: (value: string) => void;
  label: string;
}) {
  const lit: BodyMapMuscleStates = {};
  for (const value of picked) {
    for (const muscle of musclesFor[value] ?? []) lit[muscle as BodyMapMuscleKey] = "on";
  }
  const toggleMuscle = (muscle: BodyMapMuscleKey) => {
    const owner = ownerOf[muscle];
    if (owner) onToggle(owner);
  };
  return (
    <div className="mt-2 flex justify-center gap-4" data-flow-body-map="true">
      {(["front", "back"] as const).map((view) => (
        <div key={view} className="w-[104px]">
          <BodyMap
            view={view}
            muscles={lit}
            selectable
            animateFlip={false}
            label={`${label}, ${view} view`}
            onToggle={(muscle) => {
              if (!BODY_MAP_MUSCLE_SIDES[muscle]?.includes(view)) return;
              toggleMuscle(muscle);
            }}
          />
        </div>
      ))}
    </div>
  );
}

function DaysTiles({ question, ctx, value, onPick }: { question: FlowQuestion; ctx: FlowContext; value: string; onPick: (days: string) => void }) {
  const options = question.options?.(ctx) ?? [];
  const main = options.filter((option) => ["2", "3", "4", "5", "6"].includes(option.value));
  const quiet = options.filter((option) => !["2", "3", "4", "5", "6"].includes(option.value));
  return (
    <div>
      <div role="radiogroup" aria-label="Days per week" className="mt-2 grid grid-cols-5 gap-2" data-flow-day-tiles="true">
        {main.map((option) => {
          const on = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(option.value)}
              className={cn(
                "grid aspect-square place-items-center rounded-2xl !border-0 text-[28px] font-bold tabular-nums transition-colors duration-150",
                FLOW_FOCUS_RING,
                on
                  ? "!bg-[rgb(var(--ds-accent-fill-rgb))] text-white shadow-[0_0_0_1.5px_rgb(var(--ds-accent-text-rgb)/0.7)]"
                  : "!bg-[rgb(var(--ds-s1-rgb))] text-[rgb(var(--ds-ink-rgb))] active:!bg-[rgb(var(--ds-s2-rgb))]",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-center gap-2">
        {quiet.map((option) => {
          const on = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(option.value)}
              className={cn(
                "min-h-[44px] rounded-full !border-0 px-4 text-[length:var(--ds-type-callout-size)]",
                FLOW_FOCUS_RING,
                on
                  ? "!bg-[rgb(var(--ds-accent-fill-rgb))] text-white"
                  : "!bg-[rgb(var(--ds-s2-rgb))] text-[rgb(var(--ds-secondary-rgb))]",
              )}
            >
              {option.value === "1" ? "Just 1" : "Every day"}
            </button>
          );
        })}
      </div>
      <p className="mt-4 min-h-[48px] text-[length:var(--ds-type-body-size)] leading-6 text-[rgb(var(--ds-secondary-rgb))]" aria-live="polite">
        {value ? flowDayHint(value) : ""}
      </p>
    </div>
  );
}

function WeekPicker({ count, picked, onChange }: { count: number; picked: readonly string[]; onChange: (days: string[]) => void }) {
  const toggle = (day: string) => {
    if (picked.includes(day)) onChange(picked.filter((entry) => entry !== day));
    else if (picked.length < count) onChange([...picked, day]);
  };
  return (
    <div>
      <p className="text-[length:var(--ds-type-body-size)] text-[rgb(var(--ds-secondary-rgb))]">Pick {count}, or let me spread them out.</p>
      <div role="group" aria-label="Training days" className="mt-4 grid grid-cols-7 gap-1.5" data-flow-week="true">
        {FLOW_WEEK_DAYS.map((day, index) => {
          const on = picked.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              aria-label={FLOW_WEEK_DAY_LABELS[index]}
              onClick={() => toggle(day)}
              className={cn(
                "grid aspect-square min-h-[44px] place-items-center rounded-full !border-0 text-[length:var(--ds-type-callout-size)] font-semibold transition-colors duration-150",
                FLOW_FOCUS_RING,
                on
                  ? "!bg-[rgb(var(--ds-accent-fill-rgb))] text-white"
                  : "!bg-[rgb(var(--ds-s1-rgb))] text-[rgb(var(--ds-secondary-rgb))]",
              )}
            >
              {FLOW_WEEK_DAY_LABELS[index]?.[0]}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[length:var(--ds-type-callout-size)] tabular-nums text-[rgb(var(--ds-muted-rgb))]" aria-live="polite">
        {picked.length}/{count} picked
      </p>
      <button
        type="button"
        onClick={() => onChange(flowSpreadDays(count).map((index) => FLOW_WEEK_DAYS[index] as string))}
        className={cn("mt-2 min-h-[44px] rounded-full !border-0 !bg-[rgb(var(--ds-s2-rgb))] px-4 text-[length:var(--ds-type-callout-size)] font-semibold text-[rgb(var(--ds-ink-rgb))]", FLOW_FOCUS_RING)}
      >
        Spread them out for me
      </button>
    </div>
  );
}

function NumberFields({ question, ctx, onChange }: { question: FlowQuestion; ctx: FlowContext; onChange: (values: Record<string, string>) => void }) {
  const fields = question.fields?.(ctx) ?? [];
  const stored = question.read(ctx);
  const [draft, setDraft] = useState<Record<string, string>>(
    stored && typeof stored === "object" && !Array.isArray(stored) ? { ...stored } : {},
  );
  const uid = useId();
  return (
    <div className="mt-2 grid gap-3">
      {fields.map((field) => (
        <div key={field.key} className="grid gap-1.5">
          <label htmlFor={`${uid}-${field.key}`} className="text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-secondary-rgb))]">
            {field.label} ({field.unit})
          </label>
          <input
            id={`${uid}-${field.key}`}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Not sure"
            value={draft[field.key] ?? ""}
            onChange={(event) => {
              const next = { ...draft, [field.key]: event.target.value };
              setDraft(next);
              onChange(next);
            }}
            className="h-[52px] w-full rounded-2xl bg-[rgb(var(--ds-s2-rgb))] px-4 text-[17px] text-[rgb(var(--ds-ink-rgb))] outline-none placeholder:text-[rgb(var(--ds-muted-rgb))] focus-visible:shadow-[0_0_0_2px_rgb(var(--ds-accent-text-rgb)/0.7)]"
          />
        </div>
      ))}
    </div>
  );
}

function filled(answer: FlowAnswer) {
  if (answer === null) return false;
  if (typeof answer === "string") return answer.trim().length > 0;
  if (Array.isArray(answer)) return answer.length > 0;
  return Object.values(answer).some((value) => value.trim().length > 0);
}

export function QuestionFlow({ question, ctx, progress, onWrite, onContinue, onBack, onSkip }: QuestionFlowProps) {
  const answer = question.read(ctx);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const position = flowQuestionPosition(question.phase, getVisibleFlowQuestions(ctx, question.phase).findIndex((entry) => entry.id === question.id));

  // A timer left from the previous screen never fires on the next one.
  useEffect(() => {
    return () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    };
  }, [question.id]);

  // A new screen starts at its heading, so keyboard and screen-reader users land on the question, not on a removed button.
  useEffect(() => {
    document.getElementById("flow-question-title")?.focus({ preventScroll: true });
  }, [question.id]);

  const advanceSoon = () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      onContinue();
    }, FLOW_ADVANCE_MS);
  };

  const canContinue = filled(answer) && isFlowQuestionAnswered(question, ctx);
  const pickedList = Array.isArray(answer) ? answer : [];
  const options = question.options?.(ctx) ?? [];

  const pickSingle = (value: string) => {
    onWrite(question.write(ctx, value));
    advanceSoon();
  };
  const toggleMulti = (value: string) => onWrite(question.write(ctx, toggleFlowMulti(question, pickedList, value)));

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current;
    const touch = event.changedTouches[0];
    touchStart.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (dx > SWIPE_MIN_DX && dy < SWIPE_MAX_DY) onBack();
  };

  let body: ReactNode = null;
  if (question.kind === "single") {
    body = (
      <div role="radiogroup" aria-label={question.prompt} className="mt-2 grid gap-2.5">
        {options.map((option) => (
          <ChoiceRow key={option.value} role="radio" label={option.label} hint={option.hint} selected={answer === option.value} onPress={() => pickSingle(option.value)} />
        ))}
      </div>
    );
  } else if (question.kind === "multi") {
    body = (
      <div role="group" aria-label={question.prompt} className="mt-2 grid gap-2.5">
        {options.map((option) => (
          <ChoiceRow key={option.value} label={option.label} hint={option.hint} selected={pickedList.includes(option.value)} onPress={() => toggleMulti(option.value)} />
        ))}
      </div>
    );
  } else if (question.kind === "days") {
    body = <DaysTiles question={question} ctx={ctx} value={typeof answer === "string" ? answer : ""} onPick={(days) => onWrite(question.write(ctx, days))} />;
  } else if (question.kind === "wdays") {
    const count = Math.min(Math.max(Number(ctx.responses.trainingDaysPerWeek) || 3, 1), 7);
    body = <WeekPicker count={count} picked={pickedList} onChange={(days) => onWrite(question.write(ctx, days))} />;
  } else if (question.kind === "nums") {
    body = <NumberFields question={question} ctx={ctx} onChange={(values) => onWrite(question.write(ctx, values))} />;
  } else if (question.kind === "areas" || question.kind === "joints") {
    const isJoints = question.kind === "joints";
    body = (
      <div>
        <BodyPicker
          picked={pickedList}
          musclesFor={isJoints ? FLOW_JOINT_MUSCLES : FLOW_AREA_MUSCLES}
          ownerOf={isJoints ? MUSCLE_TO_JOINT : MUSCLE_TO_AREA}
          onToggle={toggleMulti}
          label={isJoints ? "Where it hurts" : "Areas to focus on"}
        />
        <div role="group" aria-label={question.prompt} className="mt-4 grid gap-2.5">
          {options.map((option) => (
            <ChoiceRow key={option.value} label={option.label} hint={option.hint} selected={pickedList.includes(option.value)} onPress={() => toggleMulti(option.value)} />
          ))}
        </div>
      </div>
    );
  } else if (question.kind === "symptoms") {
    const needsDoctor = pickedList.some((value) => value !== "none");
    const acknowledged = ctx.responses.safetyAcknowledgment === true;
    body = (
      <div>
        <div role="group" aria-label={question.prompt} className="mt-2 grid gap-2.5">
          {options.map((option) => (
            <ChoiceRow key={option.value} label={option.label} hint={option.hint} selected={pickedList.includes(option.value)} onPress={() => toggleMulti(option.value)} />
          ))}
        </div>
        {needsDoctor ? (
          <CuratedInfoCard tone="warning" className="mt-4" data-flow-doctor-card="true">
            <p className="text-[length:var(--ds-type-body-size)] font-semibold text-[rgb(var(--ds-ink-rgb))]">{FLOW_SYMPTOM_NOTICE.title}</p>
            <p className="mt-1.5 text-[length:var(--ds-type-callout-size)] leading-5 text-[rgb(var(--ds-secondary-rgb))]">{FLOW_SYMPTOM_NOTICE.body}</p>
          </CuratedInfoCard>
        ) : null}
        {pickedList.length > 0 ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={acknowledged}
            data-flow-safety-ack="true"
            onClick={() => onWrite(applyFlowSafetyAcknowledgment(ctx, !acknowledged))}
            className={cn("mt-4 flex min-h-[56px] w-full items-start gap-3 rounded-2xl !border-0 !bg-[rgb(var(--ds-s1-rgb))] px-4 py-3 text-left", FLOW_FOCUS_RING)}
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md",
                acknowledged ? "bg-[rgb(var(--ds-accent-fill-rgb))] text-white" : "bg-[rgb(var(--ds-s2-rgb))] text-transparent",
              )}
            >
              <CheckMark />
            </span>
            <span className="text-[length:var(--ds-type-callout-size)] leading-5 text-[rgb(var(--ds-secondary-rgb))]">{FLOW_SAFETY_ACK_LABEL}</span>
          </button>
        ) : null}
      </div>
    );
  }

  const showContinue = question.kind !== "single";
  const skip = question.optional ? (
    <BottomDockButton type="button" intent="toggleInactive" onClick={onSkip}>
      Skip
    </BottomDockButton>
  ) : null;
  const next = (
    <BottomDockButton type="button" intent="positive" disabled={!canContinue} onClick={onContinue}>
      Continue
    </BottomDockButton>
  );
  const dock = showContinue
    ? skip ? <BottomActionSplit secondary={skip} primary={next} /> : <BottomActionSingle>{next}</BottomActionSingle>
    : skip ? <BottomActionSingle>{skip}</BottomActionSingle> : null;

  return (
    <FlowFrame header={<FlowHeader progress={progress} onBack={onBack} />} dock={dock}>
      {/* The heading, answers and dock-less body slide with the index; the sticky header above stays put (it only fades its bar). */}
      <ScreenTransition key={question.id} kind={flowStepKind(position)} onEntered={() => rememberFlowPosition(position)}>
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} data-flow-screen="question" data-flow-question={question.id} className="min-h-[60dvh]">
        <p className="text-[length:var(--ds-type-callout-size)] font-semibold text-[rgb(var(--ds-accent-text-rgb))]" data-flow-section-label="true">
          {progress.label.split(" · ")[0]} <span className="font-medium text-[rgb(var(--ds-muted-rgb))]">· {progress.label.split(" · ")[1]}</span>
        </p>
        <h1 className="ds-title mt-1.5 text-[rgb(var(--ds-ink-rgb))] outline-none" id="flow-question-title" tabIndex={-1}>
          {question.prompt}
        </h1>
        {question.sub ? (
          <p className="mt-1.5 text-[length:var(--ds-type-body-size)] leading-6 text-[rgb(var(--ds-secondary-rgb))]">{question.sub}</p>
        ) : null}
        <div className="mt-4">{body}</div>
      </div>
      </ScreenTransition>
    </FlowFrame>
  );
}
