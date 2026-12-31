# Fitness version 6 redesign

`v6-build-handoff.md` is the build handoff for the whole redesign, saved unchanged from the preview hand-off (2026-12-31). It is the spec for all twelve pull requests; read section 0 and the sections a PR names before changing anything. Decisions it settles are not re-derived in a PR.

## The twelve pull requests and where each lands

| PR | Handoff | Lands in |
|---|---|---|
| 1. Tokens and type scale | section 1 | `src/styles/tokens.ts`, `src/app/globals.css` (`--ds-*`), `tailwind.config.ts`, `src/app/reduced-motion.contract.test.ts`, this folder |
| 2. Drop-down main menu | section 2 | shared menu, `AppTabBar` retired, live workout pill, Pause header |
| 3. Remove the Discord settings card | section 3.10 | Settings card and its tests |
| 4. BodyMap component | section 4.4 | new `BodyMap` component, muscle key mapping, first use in the exercise sheet |
| 5. Start screen and questions | sections 3.1, 3.2 | onboarding start screen, question flow, checkpoint |
| 6. Building and reveal | section 3.3 | build ring, staged reveal, planner rationale |
| 7. Today | section 3.4 | Today day block, body map, week strip, missed-day card |
| 8. Workout screen | sections 3.5, 4.2 | session logger screen, per-set feel (append-only migration) |
| 9. Progression visibility and new working weight | sections 4.1, 4.3 | up-line, rules sheet, live prompt, `progression_events` (append-only migration) |
| 10. Done screen and History | sections 3.6, 3.9 | done screen, history cards, instant delete with Undo |
| 11. Smoothness pass | sections 1 (motion, haptics), 4.5 | screen transitions, sheet drag, toasts with Undo, count-ups, skeletons, haptic helper and Settings switch |
| 12. Copy pass | section 4.6 | plain-words contracts, Settings labels |

Production waits for an explicit "deploy to production". Every PR carries a Playbook note, a fresh emulation receipt and a scenario for each new screen.

## Tokens (PR 1)

- One set of values: the `--ds-*` custom properties in `src/app/globals.css` `:root`, mirrored by typed exports in `src/styles/tokens.ts` (`dsColors`, `dsType`, `dsSpace`, `dsRadius`, `dsMotion`, `dsHaptics`). `src/styles/tokens.contract.test.ts` fails when the two drift.
- Existing token names alias the version 6 role where the role is the same (`--bg-0`, `--surface-*-rgb`, `--text-*`, `--palette-red-rgb`, `--card-radius`), so the app picks the palette up without touching components. New screens use the `ds-*` Tailwind names (`bg-ds-s1`, `text-ds-muted`, `text-ds-body`, `duration-ds-2`) or the `--ds-*` variables.
- Accent fill (`#20974e`) is for the one main action. Accent text (`#5fd394`) is for success and progress. Rose Circuit stays the second accent theme and overrides both roles.
- Under `prefers-reduced-motion` every `--ds-dur-*` is `0ms` and `--ds-motion` is `0`.
- Haptic patterns are constants only; the helper that calls `navigator.vibrate` and the Settings switch arrive in PR 11.
