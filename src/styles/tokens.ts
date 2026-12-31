export const themeContract = {
  bg: {
    app: "rgb(var(--bg-app))",
    panel: "rgb(var(--surface) / 0.88)",
    card: "rgb(var(--surface-2) / 0.94)",
    shell: "rgb(var(--shell-rgb) / 0.98)",
    panelSoft: "rgb(var(--surface) / 0.88)",
    cardSoft: "rgb(var(--surface-rgb) / 0.78)",
  },
  stroke: {
    soft: "rgb(var(--border) / 0.12)",
    strong: "rgb(var(--border-strong) / 0.22)",
  },
  text: {
    primary: "rgb(var(--text-primary))",
    secondary: "rgb(var(--text-secondary))",
    muted: "rgb(var(--text-muted))",
  },
  accent: {
    mint: "rgb(var(--accent-mint))",
    blue: "rgb(var(--accent-blue))",
    yellowOff: "rgb(var(--accent-yellow-off))",
    yellowOn: "rgb(var(--accent-yellow-on))",
    red: "rgb(var(--accent-red))",
    purple: "rgb(var(--accent-purple))",
  },
  radii: {
    panel: "var(--radius-lg)",
    card: "var(--radius-lg)",
    button: "var(--button-radius)",
    pill: "999px",
  },
  spacing: {
    cardPad: "1rem",
    sectionGap: "0.75rem",
  },
} as const;

export const tokens = {
  colors: {
    bgApp: themeContract.bg.app,
    bgPanel: themeContract.bg.panel,
    bgCard: themeContract.bg.cardSoft,
    bgCardElevated: "rgb(var(--surface-rgb)/0.6)",
    borderSubtle: themeContract.stroke.soft,
    borderStrong: themeContract.stroke.strong,
    textPrimary: themeContract.text.primary,
    textSecondary: themeContract.text.secondary,
    textMuted: themeContract.text.muted,
    accentGreen: themeContract.accent.mint,
    accentBlue: themeContract.accent.blue,
    dangerRed: themeContract.accent.red,
  },
  radii: themeContract.radii,
  spacing: themeContract.spacing,
} as const;

export type Tokens = typeof tokens;

/**
 * Version 6 design system (docs/redesign-v6/v6-build-handoff.md section 1).
 *
 * One typed mirror of the `--ds-*` custom properties in `src/app/globals.css` (`:root`). The CSS block is what the app renders
 * from; this module is what TypeScript code (motion, haptics, tests) reads. `src/styles/tokens.contract.test.ts` fails when
 * the two drift. No glass, no keylines and no background grid exist in these roles: a surface is a flat colour, a divider is
 * the hairline.
 */
export const dsColors = {
  bg: "#060d15",
  s1: "#0c1621",
  s2: "#121e2b",
  s3: "#1b2a39",
  s4: "#243649",
  ink: "#f3f6f9",
  secondary: "#b2bfcc",
  muted: "#77889a",
  /** The one main action only (a theme changes `--accent`; this role stays the default green). */
  accentFill: "#20974e",
  /** Success and progress text. */
  accentText: "#5fd394",
  /** Status and new bests. */
  amber: "#f0b24e",
  /** Destructive actions. */
  danger: "#ff5c6a",
  hairline: "rgba(178,191,204,.08)",
} as const;

export const dsFontFamily =
  '-apple-system, "SF Pro Text", "SF Pro Display", "Segoe UI Variable Text", "Segoe UI Variable Display", "Segoe UI", system-ui, Roboto, Helvetica, Arial, sans-serif';

export type DsTypeStep = { size: number; line: number; weight: number };

/** Six sizes, px. Numbers use tabular figures and tight tracking (`.ds-num`). Sentence case, no uppercase tracked labels. */
export const dsType = {
  display: { size: 40, line: 44, weight: 800 },
  title: { size: 28, line: 32, weight: 750 },
  headline: { size: 20, line: 26, weight: 650 },
  body: { size: 17, line: 24, weight: 400 },
  callout: { size: 15, line: 20, weight: 400 },
  caption: { size: 13, line: 16, weight: 400 },
} as const satisfies Record<string, DsTypeStep>;

/** 4 pt base, 8 pt rhythm; every touch target is at least 44 pt; the main button is 56 pt tall. */
export const dsSpace = {
  base: 4,
  rhythm: [8, 16, 24, 32, 48],
  targetMin: 44,
  mainButtonHeight: 56,
} as const;

/** Cards and lists use radius 20; chips and buttons are pills. */
export const dsRadius = { card: 20, pill: 999 } as const;

export const dsMotion = {
  ease: {
    out: "cubic-bezier(.2,.8,.2,1)",
    inOut: "cubic-bezier(.65,0,.35,1)",
    spring: "cubic-bezier(.34,1.45,.64,1)",
  },
  /** Milliseconds: 140 press and small state, 240 screen and sheet, 380 reveal. */
  durationMs: { fast: 140, base: 240, slow: 380 },
} as const;

/** Every duration collapses to zero under `prefers-reduced-motion` (the CSS block sets the same in `:root`). */
export const dsMotionReduced = { durationMs: { fast: 0, base: 0, slow: 0 } } as const;

export type DsMotionDuration = keyof typeof dsMotion.durationMs;

/** Duration in ms for a motion step; 0 when the user asked for reduced motion. */
export function dsDurationMs(step: DsMotionDuration, prefersReducedMotion: boolean): number {
  return prefersReducedMotion ? dsMotionReduced.durationMs[step] : dsMotion.durationMs[step];
}

/**
 * Haptic patterns for `navigator.vibrate` (ms on/off). Constants only: the helper that calls vibrate and the Settings
 * switch arrive in PR 11. iOS Safari has no vibrate and stays a no-op, never faked.
 *
 * light: steppers, ratings, choices, menu, week strip, jump. medium: start, finish, skip. ok: log set, save, accept, rest
 * end. pr: new best or new working weight. warn: delete, failed log.
 */
export const dsHaptics = {
  light: 8,
  medium: 14,
  ok: [10, 50, 16],
  pr: [12, 40, 12, 40, 28],
  warn: [30, 60, 30],
} as const;

export type DsHapticName = keyof typeof dsHaptics;

export const designTokens = {
  colors: dsColors,
  fontFamily: dsFontFamily,
  type: dsType,
  space: dsSpace,
  radius: dsRadius,
  motion: dsMotion,
  haptics: dsHaptics,
} as const;
