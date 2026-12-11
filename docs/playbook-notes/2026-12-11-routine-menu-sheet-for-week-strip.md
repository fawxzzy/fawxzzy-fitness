## 2026-12-11 - Routine row menu opens as a bottom sheet when the card shows a 7-day strip

- Type: UI behaviour (no data, route, env, flag or server-action change)
- WHAT changed: `Menu` gained `presentation="popover" | "sheet"`. In sheet mode the same rows render inside the shared `Sheet` (full-width 44px rows, focus on the first row, Escape/scrim close, focus returns to the trigger). `RoutineBrowseCard` passes `sheet` when it renders a week strip and keeps the popover otherwise. The `/dev/routines-lab` fixture now shows a full 7-day strip.
- WHY it changed: on a routine card with a wrapping 7-day strip at 320px a popover anchored to the kebab covers day cells and has little room. Zac decided on 2026-12-11 that these rows use a sheet.
- Rule: a menu that would sit over a dense object it acts on opens as a sheet, not a popover; popovers stay clamped inside the viewport (tested at 320).
- Failure Mode: popover over the week strip at 320 hid day cells and crowded the edge.
- Evidence: contract tests in `RoutineBrowseCard.contract.test.tsx`; phone-shot style captures at 320 and 390 in chromium and webkit.
- Status: shipped in PR (see PR body); other Menu callers unchanged.
