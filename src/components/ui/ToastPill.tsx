"use client";

import { motion, useReducedMotion } from "motion/react";

// The out ease of dsMotion.ease.out (src/styles/tokens.ts), as the four numbers `motion` wants.
const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

/**
 * The Undo pill (v6 PR 11): a short message with one action, centred at the top of the screen, for the destructive
 * actions that commit after a window (delete set / workout, remove or skip exercise). It drops in from above; under
 * `prefers-reduced-motion` it simply appears. One pill shows at a time (ToastProvider owns that).
 */
export function ToastPill({
  message,
  action,
  onAction,
  onDismiss,
  isExiting = false,
}: {
  message: string;
  action?: { label: string };
  onAction?: () => void;
  onDismiss?: () => void;
  isExiting?: boolean;
}) {
  const reduced = Boolean(useReducedMotion());
  return (
    <motion.section
      role="status"
      aria-live="polite"
      data-app-notice-pill=""
      initial={reduced ? false : { y: -16, opacity: 0 }}
      animate={isExiting ? { y: reduced ? 0 : -16, opacity: 0 } : { y: 0, opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.22, ease: EASE_OUT }}
      className="glass-surface glass-sheen pointer-events-auto flex max-w-full items-center gap-1 overflow-hidden !rounded-full !bg-[rgb(var(--surface))] pl-4 pr-1.5 text-[rgb(var(--text)/0.98)] [--glass-blur:var(--glass-current-blur-raised)] [--glass-shadow:var(--action-chrome-shell-shadow)]"
    >
      <p className="min-w-0 py-2 text-[0.9rem] font-medium leading-5 [overflow-wrap:anywhere]">{message}</p>
      {action ? (
        <button
          type="button"
          onClick={onAction}
          data-app-notice-pill-action=""
          className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-[0.85rem] font-semibold tracking-[0.02em] text-[rgb(var(--accent))] hover:bg-[rgb(var(--accent)/0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--button-focus-ring)]"
        >
          {action.label}
        </button>
      ) : (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[rgb(var(--text-secondary)/0.8)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--button-focus-ring)]"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true" className="h-3.5 w-3.5">
            <path d="M6 6 14 14M14 6 6 14" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          </svg>
        </button>
      )}
    </motion.section>
  );
}
