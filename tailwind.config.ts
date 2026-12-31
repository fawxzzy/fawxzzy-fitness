import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  safelist: [
    "pb-[calc(var(--app-bottom-action-bar-height,120px)+env(safe-area-inset-bottom,0px)+3px)]",
  ],
  theme: {
    extend: {
      colors: {
        accent: "rgb(var(--accent) / <alpha-value>)",
        "accent-strong": "rgb(var(--accent-strong) / <alpha-value>)",
        // Version 6 roles (src/styles/tokens.ts, docs/redesign-v6/v6-build-handoff.md section 1). New screens use these names.
        "ds-bg": "rgb(var(--ds-bg-rgb) / <alpha-value>)",
        "ds-s1": "rgb(var(--ds-s1-rgb) / <alpha-value>)",
        "ds-s2": "rgb(var(--ds-s2-rgb) / <alpha-value>)",
        "ds-s3": "rgb(var(--ds-s3-rgb) / <alpha-value>)",
        "ds-s4": "rgb(var(--ds-s4-rgb) / <alpha-value>)",
        "ds-ink": "rgb(var(--ds-ink-rgb) / <alpha-value>)",
        "ds-secondary": "rgb(var(--ds-secondary-rgb) / <alpha-value>)",
        "ds-muted": "rgb(var(--ds-muted-rgb) / <alpha-value>)",
        "ds-accent-fill": "rgb(var(--ds-accent-fill-rgb) / <alpha-value>)",
        "ds-accent-text": "rgb(var(--ds-accent-text-rgb) / <alpha-value>)",
        "ds-amber": "rgb(var(--ds-amber-rgb) / <alpha-value>)",
        "ds-danger": "rgb(var(--ds-danger-rgb) / <alpha-value>)",
        "ds-hairline": "var(--ds-hairline)",
      },
      fontSize: {
        "ds-display": ["var(--ds-type-display-size)", { lineHeight: "var(--ds-type-display-line)", fontWeight: "800" }],
        "ds-title": ["var(--ds-type-title-size)", { lineHeight: "var(--ds-type-title-line)", fontWeight: "750" }],
        "ds-headline": ["var(--ds-type-headline-size)", { lineHeight: "var(--ds-type-headline-line)", fontWeight: "650" }],
        "ds-body": ["var(--ds-type-body-size)", { lineHeight: "var(--ds-type-body-line)", fontWeight: "400" }],
        "ds-callout": ["var(--ds-type-callout-size)", { lineHeight: "var(--ds-type-callout-line)", fontWeight: "400" }],
        "ds-caption": ["var(--ds-type-caption-size)", { lineHeight: "var(--ds-type-caption-line)", fontWeight: "400" }],
      },
      borderRadius: {
        "ds-card": "var(--ds-radius-card)",
        "ds-pill": "var(--ds-radius-pill)",
      },
      minHeight: {
        "ds-target": "var(--ds-target-min)",
        "ds-main-button": "var(--ds-button-main-height)",
      },
      minWidth: {
        "ds-target": "var(--ds-target-min)",
      },
      // Motion tokens; the durations are 0 under prefers-reduced-motion (globals.css), so these stop with no extra class.
      transitionDuration: {
        "ds-1": "var(--ds-dur-1)",
        "ds-2": "var(--ds-dur-2)",
        "ds-3": "var(--ds-dur-3)",
      },
      transitionTimingFunction: {
        "ds-out": "var(--ds-ease-out)",
        "ds-in-out": "var(--ds-ease-in-out)",
        "ds-spring": "var(--ds-ease-spring)",
      },
      // Exercise card motion (docs/design-system/CARD-SYSTEM.md section 3.3). Every user of these pairs them with
      // `motion-reduce:animate-none`, so reduced motion shows the final, still state.
      keyframes: {
        "exercise-done-pop": {
          "0%": { transform: "scale(0.55)", opacity: "0" },
          "60%": { transform: "scale(1.14)", opacity: "1" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        "exercise-done-glow": {
          "0%, 100%": { boxShadow: "0 0 0 0 rgb(var(--success-rgb) / 0)" },
          "50%": { boxShadow: "0 0 0 4px rgb(var(--success-rgb) / 0.16), 0 0 14px 2px rgb(var(--success-rgb) / 0.32)" },
        },
        "exercise-glint": {
          "0%": { transform: "translateX(-140%) skewX(-18deg)", opacity: "0" },
          "20%": { opacity: "0.9" },
          "60%, 100%": { transform: "translateX(260%) skewX(-18deg)", opacity: "0" },
        },
        "promote-rise": {
          "0%": { transform: "translateY(12px) scale(0.94)", opacity: "0" },
          "100%": { transform: "translateY(0) scale(1)", opacity: "1" },
        },
      },
      animation: {
        "exercise-done": "exercise-done-pop 420ms cubic-bezier(0.22, 1, 0.36, 1) both, exercise-done-glow 2.4s ease-in-out 420ms 3",
        // Three passes, then still (no endless shine on a screen that stays open); `both` parks it invisible.
        "exercise-glint": "exercise-glint 2.8s ease-in-out 3 both",
        "promote-rise": "promote-rise 320ms cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
