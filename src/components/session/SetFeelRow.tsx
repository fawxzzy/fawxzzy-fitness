"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import {
  SET_FEEL_VALUES,
  SET_FLAG_VALUES,
  describeSetFeel,
  describeSetFlag,
  type SetFeel,
  type SetFlag,
} from "@/components/session/setListRows";

const chipClassName =
  "inline-flex h-9 min-w-[3.5rem] items-center justify-center rounded-full !border px-3 text-[13px] font-semibold leading-none shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--ds-accent-text-rgb)/0.6)] motion-reduce:transition-none";
const chipIdle = "!border-[rgb(var(--ds-s4-rgb))] !bg-[rgb(var(--ds-s3-rgb))] !text-[rgb(var(--ds-ink-rgb))]";
const chipOn = "!border-[rgb(var(--ds-accent-text-rgb)/0.6)] !bg-[rgb(var(--ds-accent-text-rgb)/0.2)] !text-[rgb(var(--ds-ink-rgb))]";

function FlagIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-[18px] w-[18px]">
      <path d="M5 17V3.5M5 4h9l-1.8 3L14 10H5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * "How was it?" under the rest card (v6 PR 8): Easy / Good / Hard for the set that was just logged, plus a flag button
 * that opens two more chips (Pain, Form). Pressing the active chip again clears it. Pure view: the parent owns the values.
 */
export function SetFeelRow({
  feel,
  flag,
  onFeelChange,
  onFlagChange,
}: {
  feel: SetFeel | null;
  flag: SetFlag | null;
  onFeelChange: (next: SetFeel | null) => void;
  onFlagChange: (next: SetFlag | null) => void;
}) {
  const [flagOpen, setFlagOpen] = useState(false);
  const flagsVisible = flagOpen || flag !== null;

  return (
    <div data-set-feel-row="true" className="grid gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="ds-callout shrink-0 text-[rgb(var(--ds-secondary-rgb))]">How was it?</span>
        <div role="group" aria-label="How was it?" className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
          {SET_FEEL_VALUES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={feel === value}
              data-set-feel-option={value}
              className={cn(chipClassName, feel === value ? chipOn : chipIdle)}
              onClick={() => onFeelChange(feel === value ? null : value)}
            >
              {describeSetFeel(value)}
            </button>
          ))}
          <button
            type="button"
            aria-label="Flag this set (pain or form)"
            aria-expanded={flagsVisible}
            aria-pressed={flag !== null}
            data-set-flag-toggle="true"
            className={cn(chipClassName, "min-w-9 px-2", flag !== null ? chipOn : chipIdle)}
            onClick={() => setFlagOpen((open) => !open)}
          >
            <FlagIcon />
          </button>
        </div>
      </div>
      {flagsVisible ? (
        <div role="group" aria-label="Flag this set" data-set-flag-options="true" className="flex items-center justify-end gap-1.5">
          {SET_FLAG_VALUES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={flag === value}
              data-set-flag-option={value}
              className={cn(chipClassName, flag === value ? chipOn : chipIdle)}
              onClick={() => onFlagChange(flag === value ? null : value)}
            >
              {describeSetFlag(value)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
