## 2026-12-31 - Version 6 building and reveal screens (PR 6 of 12)

- Type: UI, no data or contract change.
- WHAT changed:
  - New `PlanBuildingView` (progress ring, live line, checklist; `aria-live="polite"`, percent never goes backwards) and `PlanRevealView` (plan name, chips, week dots, day cards with targets, "Why this plan", general food notes, "Try a different weekly layout" chips). `GenerationHandoffStep` renders them; the old status card is dropped on success.
  - `CuratedOnboardingShell`: dock reads "Change my answers" / "Start with this plan" (equal split, `!px-2`); Start goes to `/routines/new` with the plan, Change my answers returns to the questionnaire with the saved answers.
  - Layout chips (shown only for 2 and 3 day plans) work through the `planStyle` answer: the server rebuilds the planner input from the answers, so the chip is never a second planner.
  - Emulation: scenarios `dev:plan-building`, `dev:plan-reveal`, `dev:plan-change-answers` with steps in `scripts/emulation/run.mjs` (real-arrival building, reveal sections, no jargon, one-line dock labels, layout chip changes the plan label and looks pressed, start, change answers, reduced motion).
  - Tests: `tests/curated-onboarding-ui-contract.test.mjs` pins moved to the new components; `reveal.test.ts` is registered in `.github/workflows/ci.yml`.
- WHY it changed: the version 6 handoff (section 3.3) wants the plan to feel earned and explained before the member commits to it.
- Rule: layout chips work through the `planStyle` answer because the server rebuilds the engine input from answers; a chip must never post a plan. Regression test: `src/features/curated-onboarding/reveal.test.ts`.
- Rule: a Tailwind class on a `<button>` loses to the unlayered global `button` rule in `globals.css` (every button gets `surface-2` and a border). Selected-state chips need the `!` prefix; the emulation step `plan-layout` asserts the pressed chip has a different background from an unpressed one.
- Failure Mode: the first build of the chips used plain `bg-ds-accent-fill`; the selected chip looked identical to the others (both `rgb(12, 22, 33)`). Found by reading the harness screenshot and pinned in `plan-layout` and the contract test.
- Failure Mode: "Change my answers" wrapped to two lines at 393 px in the old 0.85/1.15 dock split; the plan screen uses an equal split.
- Decision: layout chips only at 2 and 3 days; food notes are general guidance only; the word "split" is not shown to members.
- Evidence: contract and unit tests above; emulation run (default preset, 8 device profiles, 3 scenarios). Emulation only, not a phone.
