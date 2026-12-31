## 2026-12-31 - Version 6 tokens and type scale (PR 1 of 12)

- Type: design system, no behaviour change.
- WHAT changed:
  - `src/app/globals.css`: a `--ds-*` block in the default `:root` holds the version 6 colour roles (bg `#060d15`, surfaces s1-s4, ink, secondary, muted, accent fill `#20974e`, accent text `#5fd394`, amber, danger `#ff5c6a`, hairline), six type sizes, 4 pt spacing with the 8 pt rhythm, 44 pt target, 56 pt main button, radius 20 and pill, and the motion tokens (three easings, 140/240/380 ms). Legacy names (`--bg-0`, `--surface-1/2/3-rgb`, `--text-*`, `--palette-red-rgb`, `--warning-rgb`, `--accent-yellow-*`, `--card-radius`, `--radius-lg`) alias those roles where the role is the same. `.ds-*` type utilities, a body font stack and `--ds-motion`.
  - `src/styles/tokens.ts`: typed mirror (`dsColors`, `dsType`, `dsSpace`, `dsRadius`, `dsMotion`, `dsHaptics`, `dsDurationMs`).
  - `src/lib/app-theme.ts` and `src/lib/app-boot-primer.ts`: default theme text, danger and card colours are the version 6 values; a custom theme (Rose Circuit) now also writes `--ds-accent-fill-rgb` and `--ds-accent-text-rgb`.
  - `tailwind.config.ts`: `ds-*` colours, font sizes, radii, durations and easings that read the variables.
  - Page colour `#060d15` in the layout shell colour, manifest, offline page and the regenerated `public/app-sw.js`.
  - Tests: new `src/styles/tokens.contract.test.ts` (registered in the CI contract step); `src/app/reduced-motion.contract.test.ts` extended.
  - Docs: `docs/redesign-v6/v6-build-handoff.md` (unchanged copy), `docs/redesign-v6/README.md`.
- WHY it changed: the redesign (handoff section 1) needs one set of values in the repo before any screen changes; PR 1 lands them so later PRs only consume tokens.
- Rule: a design value lives once, as a CSS custom property, with a typed mirror in `src/styles/tokens.ts` and a contract test that fails when they differ. A new duration token needs a zero line under `prefers-reduced-motion` (the contract test lists every `--ds-dur-N`).
- Failure Mode: the theme primer is hand-copied in three places (`getAppThemeCssVariables` in `app-theme.ts`, the script string in `app-theme.ts`, and `app-boot-primer.ts`). A new theme variable added to only one of them makes a saved theme look different before and after hydration. `tokens.contract.test.ts` pins the two new variables in both scripts.
- Failure Mode: `public/app-sw.js` embeds the offline page; changing `scripts/offline-page.mjs` without `node scripts/generate-service-worker.mjs` leaves a stale generated file.
- Decision: card surface `--surface-2-rgb` and panel `--surface-1-rgb` both map to s1 (they were two near-identical near-black values; version 6 has one card surface); the shell `--surface-3-rgb` maps to s2 (muted text is 4.63:1 on s2 and 4.02:1 on s3, so muted text stays off s3 and s4). `--stroke-*` (green card outline), glass and ambient tokens are left alone because they are not version 6 roles and tests pin them; removing them belongs to the screen PRs.
- Not changed: `--success-rgb` stays the accent fill green (it is used for fills, borders and glow); accent text `#5fd394` is a new role for later screens.
- Evidence: contract tests above; before/after fixture captures (Today, Routines, History, Settings, Session) in headless standalone emulation. Emulation only, not a phone.
