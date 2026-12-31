> **Note for the Fitness PC session (Dec 31, 2026):** Save this whole handoff in the repo as `docs/redesign-v6/v6-build-handoff.md` in your first PR. The `/mnt/project-files/...` paths are in the cloud and not on your PC; use the live preview link for look and behaviour. For the section 8 open questions, go with these picks and list them in your end table so he can change them: 1 per-set feel; 2 Update my plan changes routine days only (ask for linked saved workouts, as in the day editor); 3 keep the 110% threshold; 4 short question path by default, then the checkpoint. PRs and deploy previews go ahead; production waits for his own words “deploy to production” in your session. When done, report a done/not-done table per PR with preview links.
>

# Fawxzzy Fitness version 6: build handoff

Written Dec 31, 2026 for a Claude Code session on Fawxzzy’s PC that builds version 6 into the real `fawxzzy-fitness` repo through ATLAS and Playbook.

- Preview (source of truth for look and behaviour): https://claude.ai/artifact/CuMD7C76xdzLGTjZCV6sZN
- Preview source, copied here: `/mnt/project-files/fitness/v6-preview/` (`index.html` is the built page; `app8.js` is all logic; `skin.css`, `clean.css`, `design.css`, `v4.css`, `v5.css` and `v6.css` are the style layers, applied in that order; `body-model-gen.py` makes the body SVG paths; `body-model-preview.png` shows the body).
- Everything in the preview uses made-up data. The preview’s plan engine is a demo. **Don’t port it.** The repo already has a much fuller curated planner (`src/features/curated-onboarding/planning/**`) and progression system (`src/lib/progression-*.ts`). Port the screens and behaviours, and wire them to the existing engines.

## 0. Approvals and gates (read first)

- `AGENTS.md` in the repo: production deploys are approval-gated. They need the operator’s explicit words in the current thread, like “deploy to production”. **“Build version 6 ship it” (Dec 31) is a go-ahead to build. It is not production deploy approval.** Build, open PRs and deploy previews. Ask before any production Vercel mutation.
- Playbook is the merge gate. Before every push, run `node scripts/playbook-runtime.mjs verify --json` and `node scripts/emulation/run.mjs`.
- Every change under `src/**` or `supabase/**` also touches `docs/PLAYBOOK_NOTES.md` or `docs/playbook-notes/**`.
- Migrations are append-only. Add new files and never edit old ones.
- Keep `docs/emulation-harness.json` complete for every new screen and flow. His standing rule is that Claude can fully emulate and test every app.
- Record any setup failure in Playbook. Read `AGENT.md` for product terms and UI rhythm before making decisions.
- New modes or variants reuse existing engines and UI through config, never copied code. The drop-down menu must come from the shared blueprint, not a one-off.

## 1. Design system (tokens)

Map these into `src/styles/tokens.ts` and `src/app/globals.css`. The preview values are in `design.css` (`:root`) and `v5.css`.

- **Colour roles.**
  - Background `#060d15`. Surfaces s1 `#0c1621`, s2 `#121e2b`, s3 `#1b2a39`, s4 `#243649`.
  - Text: ink `#f3f6f9`, secondary `#b2bfcc`, muted `#77889a`.
  - Accent fill `#20974e`, used only for the one main action. Accent text `#5fd394`, used for success and progress.
  - Amber `#f0b24e` for status and new bests. Danger `#ff5c6a` for destructive actions.
  - Hairlines `rgba(178,191,204,.08)`.
  - No glass, no keylines, no background grid.
  - Rose Circuit stays as the second accent theme (`ACC` in `app8.js`).
- **Type.** One system family (SF Pro / Segoe UI Variable / system-ui) with six sizes:
  - Display 40/44 800
  - Title 28/32 750
  - Headline 20/26 650
  - Body 17/24 400
  - Callout 15/20
  - Caption 13/16
  - All numbers use tabular figures and tight tracking.
  - Sentence case everywhere, with no uppercase tracked labels.
- **Spacing and targets.** 4 pt base with an 8 pt rhythm (8, 16, 24, 32, 48). Every touch target is at least 44 pt. Cards and lists use radius 20, chips and buttons are pills, and main buttons are 56 tall.
- **Motion tokens.**
  - Ease-out `cubic-bezier(.2,.8,.2,1)`, ease-in-out `cubic-bezier(.65,0,.35,1)`, spring `cubic-bezier(.34,1.45,.64,1)`.
  - Durations 140, 240 and 380 ms.
  - Everything turns off under `prefers-reduced-motion`. The repo already has a contract for this: `src/app/reduced-motion.contract.test.ts`.
  - `motion@12` is already a dependency. Use it for the screen transitions, sheet spring, stagger and count-up.
- **Haptics.** Use `navigator.vibrate` where it exists. Patterns:
  - light 8 ms: steppers, ratings, choices, menu, week strip, jump
  - medium 14 ms: start, finish, skip
  - ok [10,50,16]: log set, save, accept, rest end
  - pr [12,40,12,40,28]: new best or new working weight
  - warn [30,60,30]: delete, failed log
  - iOS Safari has no vibrate. Keep it a no-op there and don’t fake it.
  - Add a Settings switch “Haptic feedback” (default on). The preview’s edge glow is only there to show haptics on desktop. **Don’t ship the glow.**

## 2. Navigation: bring back the drop-down main menu

- Commit `0a73128f4` (Nov 26) replaced the drop-down menu with the bottom tab bar. It removed `AppNav`, `ScreenHeaderMenu` and `src/lib/app-menu.ts`. Bring the menu back and retire `AppTabBar`.
  - Keep `src/lib/app-tabs.ts` `APP_TAB_DESTINATIONS` (Today, Routines, History, Settings) as the menu’s destination list. Keep its route-visibility rule as the rule for which screens show the menu button.
  - Make the menu the shared blueprint component. It’s being reused across his apps (ATLAS `docs/standards/APP-BLUEPRINT.md`, Mazer “Menu A”). Check whether the Finance audit already moved it into a shared package, and reuse that if so.
- **Spec** (DESIGN-CONTRACT 15.6 and the preview):
  - A 44×44 button at the top right of the header turns into an X.
  - The panel is 176 px wide, opaque `rgb(9,13,18)`, right-aligned 4 px under the button, radius 10, with a 1 px accent keyline at 62% and glow `0 0 18px accent/.16, 0 18px 40px bg/.55`.
  - Rows are 44 px with a 20 px icon and a 15 px label. The current row gets a 13% accent tint, a 3 px left bar and `aria-current`.
  - It opens in 180 ms and closes in 140 ms with a 10 px slide. Rows stagger at 40 + i×35 ms.
  - Keyboard: focus goes to the current row on open. Up/Down/Home/End move between rows. Tab cycles inside the panel. Escape closes and returns focus. A tap outside closes the menu and is swallowed.
- **Header:**
  - Back (44) on the left, on detail screens only.
  - Title: 22/600 in accent green, one line with ellipsis. Subtitle: one muted line.
  - At most one trailing chip, then the menu button.
- **Live workout:**
  - Header title “Workout”, no menu button, and a Pause pill at the top right that goes to Today.
  - On other main screens, a green “workout running” pill sits at the bottom and resumes the workout.
- Update the tab-bar DOM tests, contract lists and docs to the menu, the reverse of what `0a73128f4` did.

## 3. Screens

For each screen: what it does in v6, then what to reuse and what’s new. Preview function names are in `app8.js`.

### 3.1 Start screen (`vWelcome`)

- App icon, then “Let’s build your plan.”, one sentence, three numbered steps (goal and week, body and gear, plan explained), one Start button, and a quiet “Look around with sample data first” link.
- Small print: sign-in via account.fawxzzy.com, plus Install and Design notes links. **Drop the design-notes link in production.**
- Reuse: the existing entry/auth flow in `src/app/entry`, `src/app/login` and `src/app/signup`. New: this layout.

### 3.2 Questions (`vOnb`, `vReview`, `QUICK`)

- One question per screen.
  - Single-choice answers advance on their own after 220 ms.
  - Multi-select answers show a Continue button.
  - Days per week uses big number tiles. Training days uses a week picker with “Spread them out for me”. Pain areas use the body map.
- Header: a back button, then a segmented bar with one segment per section that fills inside the current section, then “Schedule · 2 of 6”. Swiping right goes back.
- Flow:
  1. About 10 core questions: goal, units, experience, days, length, where you train, equipment, pain, joints if pain, warning signs.
  2. A checkpoint: “That’s enough for a solid plan”, with **Build my plan now** or **Answer more questions** (about 20 more: style, schedule, lifts, food).
  3. A collapsible “Check your answers” list where tapping an answer jumps back to that question.
- Settings gets “Answer the rest of the questions” when the short path was used.
- The warning-signs question gates on a doctor’s clearance and stays required in both paths.
- Wording: see the `Q` array in `app8.js` (reworded Dec 31 to sound like a person asking).
- Reuse `src/features/curated-onboarding/` for all of it: `questionnaire.ts`, `step-registry.ts`, `reducer.ts`, `storage.ts`, `schema.ts`, `engine.ts`, `components/*`. Map the preview questions onto the existing step IDs, and keep the engine’s safety tests green (`engine.safety.test.ts`). New pieces:
  - the core/optional split, as a field on each step in the registry
  - the checkpoint step
  - the section progress component (replacing or extending `CuratedOnboardingProgress.tsx`)
  - auto-advance and swipe-back

### 3.3 Building and reveal (`vGen`, `vReveal`)

- **Building:** a progress ring with a percent, the current step as a live line, and a check list where each item pops as it completes.
- **Reveal**, which builds in with a stagger:
  - a check, then the plan name
  - day-of-week dots
  - one collapsible card per day
  - “Why this plan” reasons
  - food notes, if food answers were given
  - “Try a different weekly layout” chips
  - **Start with this plan** / Change my answers
- Reuse: `GenerationHandoffStep.tsx`, `handoff.ts` and `activate-profile-routine.ts`. Use the real planner’s rationale output for “Why this plan”. New: the ring and the reveal layout.

### 3.4 Today (`vToday`)

- Header “Today” with the date.
- Week strip: seven days. Today has a ring, done days are filled green, planned days have a dot. Tapping a day previews it.
- Day block: “Routine · Day”, the day name in Display size, and three count-up numbers (exercises, sets, minutes) next to a small front and back body map of the muscles that day works.
- Exercise list on one surface with hairlines, using his exercise drawings.
- The Start or Resume button is docked at the bottom.
- **Missed day card:** Do it today / Shift my week / Skip it. Shift has Undo.
- **Rest day:** “Take it easy”, with Stretches / Train anyway.
- First-time tip until dismissed.
- Reuse `TodayScreenFamily.tsx`, `day-state`, `day-summary` and `RoutineSwitcherBar` logic. New: the day block, the body map and the missed-day card (check `day-state` for an existing missed-day concept first).

### 3.5 Workout (`vSession`, `dockSession`)

- A progress bar for the whole workout, with one segment per exercise: current glows, done is green.
- “Exercise 2 of 6” and a **More** chip, which opens a sheet: About this exercise / New working weight / Swap exercise / Skip for today (with Undo) / Add another exercise.
- Large exercise art (88 px), the name in Title size, and the target.
- Up-line before the first set: “Hit 3 × 10 with no set feeling hard and next time is 170 lb.” Tapping it opens the rules sheet.
- First-time tip.
- Two big steppers (reps, weight; 40 px numbers that shrink for long values). Tap ± or hold to repeat (420 ms delay, then every 110 ms). Plate math under them for barbell lifts.
- “Last time: … Tap to fill” line, plus Warm-up and “Log all N” chips.
- **Set list:**
  - done sets have a green number, their feel, and a delete with Undo
  - warm-ups have an amber W
  - the current set says “Up now · 10 × 165 lb” with a breathing ring
  - later sets say “To do” with their target
  - a just-logged set pops
- Queue of the other exercises (tap to jump, Skip), then “Add exercise”.
- Swipe sideways on the exercise to switch (direction-aware slide).
- **Dock:**
  - When resting, a rest card: a 56 px countdown ring, a big timer, −15 / +15 / Skip, and below it “How was it?” Easy / Good / Hard plus a flag icon for pain or form.
  - Then Finish (narrow) next to **Log set N** with “10 × 165 lb” on a second line. It flashes when logged.
- Reuse:
  - `SessionPageClient.tsx`, `SessionExerciseFocus.tsx`, `SetLoggerCard.tsx` / `SetLoggerControls.tsx`, `RestTimer.tsx` + `restTimerModel.ts`, `sessionAutoAdvance.ts`, `lastTimeLine.ts`, `SessionStickyFooter.tsx`, `SessionHeaderControls.tsx`
  - offline quick-log (`SessionExerciseFocus.quickLogOffline.contract.test.ts` must stay green)
  - `ExerciseTimerControl` for timed moves
  - `PromoteCelebration.tsx` for the new-best moment
- New: the progress segments, the set list states, hold-to-repeat, swipe, the More sheet, the rest ring and the per-set feel row (see 4.2 and 5).

### 3.6 Done screen (`vSummary`)

- A check that bursts in, then “Push, done.”, then four numbers: time, sets, lb lifted, and change versus last time.
- “Muscles you worked” body map with name tags, then New bests.
- “Next time” list: each exercise with its new target and the reason. An “Update my plan with these” switch applies them.
- Cooldown stretches for what was trained, a note field, **Save workout**, Share recap, Back to it.
- Reuse `SessionSummaryCard.tsx`, `sessionSummary.ts`, `CurrentSessionProgressionSurface.tsx`, `progression-review-*`, and `src/app/progression-review/actions.ts`.

### 3.7 Routines (`vPlan`, `vRout`, `vEdit`)

- Three tabs:
  - **This week:** the days, plus a “Switch or make a routine” row that opens the routines list with archive/restore and Back to this week.
  - **Workouts:** saved workouts with Start.
  - **Exercises:** the library with search, body map filter and equipment chips.
- The routine editor handles weekly or rolling routines and training/bonus/rest days.
- **Day editor:** reorder, add or remove exercises (removing has Undo), and a goal sheet per exercise:
  - sets, rep range, weight, rest
  - last set: Normal / Until you can’t / As many as possible
  - set style: Straight / Ramp up / Heaviest first
  - note
  - “Change the weight on every day with this exercise”
- When a day links to a saved workout, ask: update the saved workout too, or just this day.
- The free-plan limit of 3 routines shows on the routines list.
- Reuse: `RoutinesScreenFamily.tsx`, `RoutineEditorForm.tsx`, `RoutineChooserMenu.tsx`, `ArchivedRoutinesSection.tsx`, `day-editor`, `edit-day-exercise-draft.ts`, `ExerciseProgressionEditorSurface.tsx` / `ProgressionPlaybookEditor.tsx`, `workout_plan_templates`, and the custom exercise flow (`custom-exercise-payload.ts`, `exercise-picker/custom.tsx`).

### 3.8 Exercise sheet (`sheetHTML` k=‘ex’)

- Art, name, equipment and level, “How to”.
- Front and back body map with tags (the main muscle highlighted).
- All time / This routine toggle, best estimated max, times logged, a top-set chart, and recent sets.
- **Working weight card** when the exercise is in the active routine:
  - the current weight, sets × reps and which days use it
  - **Change** and **Re-test** buttons
  - the up-line
  - a “How weights go up” link
- Reuse `ExerciseInfoSheet.tsx` and the `exercise-info-*` libs. New: the working weight card and the body map.

### 3.9 History (`vProgress`, `vHist`)

- Two numbers: week streak and total workouts.
- **This week, by muscle:** a front and back heat map (four levels plus a legend) and “Most worked: Chest, Back, Quads”.
- Weight lifted each week (8 bars).
- Compared with the week before (Pro preview).
- Month calendar, recent bests, badges.
- Workout cards: title line, then exercises, sets, time and lb lifted, plus a bar for how much of the plan was done.
- **Detail:** numbers, note, each exercise with its sets and feel, Repeat this workout, and Delete workout (red, instant, with Undo).
- Reuse: `history/*` components (`WeeklyProgressSurface`, `MonthlyProgressSurface`, `HistoryCalendarSurface`, `WorkoutStreakSurface`, `HistorySessionCard`, `HistorySessionDeleteMenu`, `RepeatWorkoutCard`, `PremiumCycleAnalyticsPreview`), plus `history-weekly-progress.ts` and `history-consistency-heatmap.ts`. New: the muscle heat card.

### 3.10 Settings (`vYou`)

- **Your plan:**
  - Answer the rest of the questions (short path only)
  - Retake the questionnaire
  - Suggest when to go heavier: Auto / Ask / Off
  - How your weights go up (the rules sheet)
  - Exercise tips: Off / Short / Full
  - Workout reminder
- **Training:**
  - weight units, distance units
  - rest between sets
  - start the rest timer after each set
  - show which plates to load
  - haptic feedback
- **Look:** accent theme.
- **App and account:**
  - Coming soon: food, sleep and more (the modes sheet)
  - Fawxzzy Pro
  - Manage account
  - Install
  - Export my workouts
  - Sign out
- **Remove the Discord row.** Take `DiscordAccessSettings.tsx` out of `SettingsSectionsClient.tsx` and update `SettingsCards.contract.test.tsx` and `SettingsSections.contract.test.ts`, plus the dev fixture `src/app/dev/settings-cards`. Leave the `discord_*` tables and `src/lib/discord*` alone, because DiscordOS and other services use them. Only the user-facing card goes.

## 4. Mechanics

### 4.1 How weights go up (make the rule visible)

- The rule, shown in the app as plain words:
  - **Go up:** top of the rep range on every set and none rated Hard. Big barbell lifts (squat, deadlift, RDL, hip thrust) go up 10 lb / 5 kg, everything else 5 lb / 2.5 kg, and bodyweight moves add a rep.
  - **Go up twice as much:** same, and most sets rated Easy.
  - **Stay:** a Hard set, missed reps or fewer sets. Same weight, aim for more reps.
  - **Hold and check:** a pain or form flag. Same weight, and for pain suggest a gentler swap from the same muscles with no joint load.
- Where it shows:
  - the up-line before the first set of each exercise
  - the exercise sheet’s working weight card
  - the rules sheet (Settings and links)
  - “Next time” on the done screen, with the reason for each exercise
- **Reuse the repo’s engine.** Don’t port `suggest()` from the preview.
  - `progression-promotion.ts` already has the basis (`weight_and_reps`) and threshold (`top_of_range`).
  - `progression-step-policy.ts` infers step sizes by equipment.
  - `progression-playbooks.ts` / `progression-presets.ts` / `progression-qualification-window.ts` decide readiness.
  - `progression-target-mutation.ts` applies the change.
- Build the up-line and the rules copy from those functions, so the words always match the real rule. If the real rule differs from the preview text (for example the qualification window needs two sessions), change the copy, not the engine.

### 4.2 Per-set feel

- In the preview, each set gets Easy / Good / Hard during rest (default Good) and an optional pain or form flag.
- The repo today has per-exercise feedback (`session-feedback-ui.ts`, `session-copilot-feedback.ts`: too_easy / right / too_hard).
- Decide one of:
  - store per-set feel (new nullable `sets.feel` enum and `sets.flag` enum), and roll it up to the existing per-exercise value
  - keep per-exercise feedback and show the rating row once per exercise after its last set
- My pick is per-set, because it’s what the rest-time row is for. Check whether any column already holds this before adding one.

### 4.3 New working weight (his bench example: plan 165, he lifts 225)

- **Live prompt.** When a logged working set meets both conditions:
  - its weight is at least 110% of the target weight
  - its reps are at least the bottom of the target range
- the app asks once per exercise per workout: “Make 225 lb your new working weight?”. It shows Plan 165 → New 225, a “what changes” list (remaining sets today, plus each routine day that has this exercise, from now on) and three choices: **Update my plan** / Just for today / Keep 165.
- **From the exercise sheet:** Change opens the “New working weight” sheet, with a big stepper, ±2/4/8 step chips, the what-changes list and Save. Re-test flags the exercise so its next appearance starts with a find-your-weight test set.
- **From the workout’s More sheet** and **from the day editor’s goal sheet** (“Change the weight on every day with …”).
- **Rules:**
  - Update changes the current workout’s remaining sets and every day in the active routine with that exercise.
  - Sets and reps stay the same, and history is never rewritten.
  - Saved workouts are not changed, unless the day links to one; then ask, as the day editor does.
- **Reuse:** `progression-manual-promotion.ts` (+ `-repository.ts`, `-supabase`) is the existing manual-promotion path. Record each change as a `progression_events` row so it shows in progression history, and use `progression-target-mutation.ts` for the write. Make sure the event check stops a double-apply.
- **Re-test:** check for an existing “find your weight” concept, such as starting weights from onboarding lifts. If none exists, add a nullable flag on `routine_day_exercises` (append-only migration).

### 4.4 Body model

- New shared component `BodyMap`: SVG viewBox 200×420, front and back, 14 muscle groups: chest, shoulders, biceps, triceps, forearms, abs, obliques, back, traps, lower back, glutes, quads, hamstrings, calves.
  - Paths come from `body-model-gen.py`. It writes `const SILP` and `const BM` and mirrors the left half; `BM` is also in `app8.js`.
- States:
  - idle (currentColor 17%)
  - on (accent text colour with a soft glow)
  - heat levels 1–4
  - hover and focus outlines
- Interaction:
  - tappable muscles (`role=button`, `aria-pressed`, Enter/Space)
  - flip with “Show back / Show front” and a 460 ms rotateY
  - tags under the figure, with the first one marked main
- Used in: Today, exercise sheet, library filter, custom exercise, the pain-areas question, the done screen, the History heat map and stretch info.
- Map the repo’s exercise muscle tags to these 14 keys in one place, next to `exercise-metadata.ts`. Heat comes from sets per muscle in a window: main muscle counts 1 per set, others ½, bucketed into 4 levels by share of the max.

### 4.5 Smoothness

- **Screen transitions by depth:**
  - welcome 0 → questions 1 → building 2 → reveal 3 → main screens 4 → editors and workout 5 → library and done 6 → custom exercise 7
  - going deeper slides forward, going back slides back
  - main-screen switches cross-fade
  - inside the questions, direction follows the index
  - the sticky header fades rather than slides
- Lists rise in with a 45 ms stagger. Sheets spring up and can be dragged down to close (more than 90 px).
- Toasts are a pill at the top centre, with **Undo** for: delete set, skip exercise, delete workout and remove exercise.
- Count-up numbers when a screen opens. Press-down scale (0.97) on buttons.
- A skeleton placeholder while loading.
- Use the repo’s own transition and loader stack (`template.tsx`, `RouteLoading.tsx`, `AppLoaderHost.tsx`) with `motion`, not hand-rolled CSS.

### 4.6 Plain words (copy rules)

- Never show: 1RM, volume, back-off, to failure, split, calibration, cycle review.
- Use instead:
  - “best estimated max”
  - “weight lifted” / “lb lifted”
  - “heaviest first”
  - “until you can’t”
  - “weekly layout”
  - “test set to find your weight”
  - “compared with the week before”
- Add these to the copy contracts (`action-labels.ts`, `progression-dashboard-copy.ts`, etc.).

## 5. Data changes (all append-only migrations; check existing columns first)

| Change | Why | Notes |
| --- | --- | --- |
| `sets.feel` enum (easy, good, hard), nullable | per-set feel (4.2) | only if per-set is chosen |
| `sets.flag` enum (pain, form), nullable | hold-and-check rule |  |
| `routine_day_exercises.find_weight` bool default false | Re-test (4.3) | skip if an equivalent exists |
| `profiles` onboarding depth (core / full) | “Answer the rest” row | could live in curated-onboarding storage instead |
| user preference `haptics` bool default true | Settings switch | wherever other prefs live (`app-boot-preferences.ts`) |

There are no changes to `discord_*` tables.

## 6. Suggested PR order (each through Playbook verify and emulation, each with a PLAYBOOK_NOTES entry)

1. **Tokens and type scale.** Colour roles, six sizes, spacing, motion tokens, reduced-motion contract. No behaviour change.
2. **Drop-down main menu.** Restore the menu from the shared blueprint, retire `AppTabBar`, add the live workout pill and the Pause header, update DOM tests, contracts and docs.
3. **Remove the Discord settings card.** Card and tests only.
4. **BodyMap component.** Component, muscle key mapping, unit tests (states, keyboard, heat buckets). Use it in the exercise sheet first.
5. **Start screen and questions.** Core/optional split, checkpoint, section progress, auto-advance, swipe-back, reworded copy. Keep the engine safety tests green.
6. **Building and reveal.** Ring, staged reveal, rationale from the planner.
7. **Today.** Day block, body map, week strip states, missed-day card, first-time tip.
8. **Workout screen.** Progress segments, set list states, hold-to-repeat, swipe, More sheet, rest ring, per-set feel. Includes the migration for 4.2.
9. **Progression visibility and new working weight.** Up-line, rules sheet, live prompt, Change/Re-test, goal sheet link, `progression_events` rows. Includes the migration for Re-test.
10. **Done screen and History.** Muscles worked, next-time list, heat card, simpler workout cards, instant delete with Undo.
11. **Smoothness pass.** Transitions by depth, sheet drag-to-close, toasts with Undo everywhere, count-ups, skeletons, haptics and the switch.
12. **Copy pass.** Plain-words contracts and the Settings labels.

Deploy previews per PR are fine. **Production waits for his explicit “deploy to production”.**

## 7. Verification

- Before every push, per PR:
  - `node scripts/playbook-runtime.mjs verify --json` (exit 0)
  - `node scripts/emulation/run.mjs` (fresh green receipt)
  - the repo verify command from `docs/COMMANDS.md`
- Add emulation steps for: first run through the core questions and the checkpoint, the full questions, the reveal and start, logging a set with rest and feel, the live new-working-weight prompt (plan 165, log 225 × 10), Change and Re-test from the exercise sheet, undo for each destructive action, the menu with keyboard only, and reduced motion.
- A green verify is not proof the app works on a phone. Ask him to try the deploy preview on his phone before production.

## 8. Open questions for him

1. Per-set feel (my pick) or keep per-exercise feedback?
2. Should Update my plan also change saved workouts that contain the exercise, or only routine days? (The preview does routine days only.)
3. Is the live prompt threshold at 110% of the plan right, or lower?
4. Should the short question path be the default, or should the full set run straight through? (Preview default: short path, then the checkpoint.)
