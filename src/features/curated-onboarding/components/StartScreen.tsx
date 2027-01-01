"use client";

import Link from "next/link";
import { BottomActionSingle } from "@/components/layout/CanonicalBottomActions";
import { BottomDockButton, BottomDockLink } from "@/components/layout/BottomDockButton";
import { cn } from "@/lib/cn";
import { FLOW_FOCUS_RING, FlowFrame } from "./FlowFrame";

export const START_STEPS = [
  { title: "Your goal and your week", detail: "About 2 minutes" },
  { title: "Your body and your gear", detail: "So every exercise fits you" },
  { title: "Your plan, explained", detail: "See why each part is there, then start" },
] as const;

export type StartScreenProps = {
  /** Start pressed inside the app (already signed in): opens the first question. */
  onStart?: () => void;
  /** Start on the public page: goes to sign-in and back here. */
  startHref?: string;
  /** "Look around with sample data first" target. Omitted when the app has no sample-data mode. */
  sampleHref?: string | null;
  signedIn?: boolean;
  disabled?: boolean;
};

/** The first screen of the setup: icon, promise, three steps, one Start button and the small print. */
export function StartScreen({ onStart, startHref, sampleHref = null, signedIn = false, disabled = false }: StartScreenProps) {
  const dock = (
    <BottomActionSingle>
      {startHref ? (
        <BottomDockLink href={startHref} intent="positive">
          Start
        </BottomDockLink>
      ) : (
        <BottomDockButton type="button" intent="positive" disabled={disabled} onClick={onStart}>
          Start
        </BottomDockButton>
      )}
    </BottomActionSingle>
  );

  return (
    <FlowFrame dock={dock}>
      <div data-flow-screen="start" className="px-1 pt-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 76px brand mark; no optimizer round trip for the first screen */}
        <img src="/brand/fitness-app-icon.png" alt="" width={76} height={76} className="h-[76px] w-[76px] rounded-[20px] shadow-[0_10px_28px_rgba(0,0,0,0.35)]" />
        <h1 className="ds-display mt-6 text-[rgb(var(--ds-ink-rgb))]">Let’s build your plan.</h1>
        <p className="mt-3 text-[length:var(--ds-type-body-size)] leading-6 text-[rgb(var(--ds-secondary-rgb))]">
          Tell me what you want, when you can train and what you have. You’ll get a full week you can start today.
        </p>
        <ol className="mt-6 grid gap-3" aria-label="What happens next">
          {START_STEPS.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3 rounded-2xl bg-[rgb(var(--ds-s1-rgb))] px-4 py-3">
              <span
                aria-hidden="true"
                className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[rgb(var(--ds-s3-rgb))] text-[length:var(--ds-type-callout-size)] font-bold tabular-nums text-[rgb(var(--ds-accent-text-rgb))]"
              >
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-[length:var(--ds-type-body-size)] font-semibold text-[rgb(var(--ds-ink-rgb))]">{step.title}</span>
                <span className="mt-0.5 block text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-muted-rgb))]">{step.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        {sampleHref ? (
          <p className="mt-5 text-center">
            <Link href={sampleHref} className={cn("inline-flex min-h-[44px] items-center text-[length:var(--ds-type-callout-size)] text-[rgb(var(--ds-secondary-rgb))] underline underline-offset-4", FLOW_FOCUS_RING)}>
              Look around with sample data first
            </Link>
          </p>
        ) : null}
        <p className="mt-5 text-center text-[length:var(--ds-type-caption-size)] leading-5 text-[rgb(var(--ds-muted-rgb))]">
          {signedIn
            ? "You’re signed in with your Fawxzzy account."
            : "Start signs you in with your Fawxzzy account on account.fawxzzy.com."}{" "}
          <Link href="/install" className={cn("underline underline-offset-2", FLOW_FOCUS_RING)}>
            Install the app
          </Link>
        </p>
      </div>
    </FlowFrame>
  );
}
