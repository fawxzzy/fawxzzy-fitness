# 2027-01-01 - v6 Done screen and History overview (PR 10)

- WHAT changed:
  - Done screen (`SessionDoneScreen`): check burst, "<Day>, done.", four numbers (time, sets, lb lifted, change vs last time), "Muscles you worked" (`BodyMapPanel`), New bests, "Next time" rows with a reason per exercise (built from the progression rule words), an "Update my plan with these" switch, cooldown stretches for what was trained, a note, and Share recap. Finish on the session screen opens it in review mode (Save workout, Back to it); saving shows the same facts read-only. Pure builders in `src/lib/session-done-screen.ts`, server reads and the plan apply/undo in `src/app/session/[id]/actions-done-screen.ts`, template helper `new-working-weight-templates.ts`.
  - History overview (`HistoryOverviewV6`, above the workout list): week streak and total workouts, "This week, by muscle" (front and back heat map with a four-level legend and "Most worked: A, B, C"), weight lifted for each of the last 8 weeks, "Compared with the week before" (Pro preview chip, no paywall), recent bests, badges. Pure builder `src/lib/history-overview-v6.ts`; bounded loader `history-overview-v6-loader.ts` (completed workouts of the last 365 days, never throws).
  - Compact workout cards show exercises, sets, time and lb lifted on one line plus a plan-done bar. The detail screen shows how each set felt.
  - Dev fixture `/dev/done-history-v6?screen=done|history` and emulation scenarios `dev:done-review`, `dev:done-saved`, `dev:history-v6` with drive steps `done-screen` and `history-v6`.
- WHY it changed: v6 build handoff 3.6 and 3.9. Zac: "Build PRs 9 to 12 of the v6 build handoff".
- Rule: the muscle tag to BodyMap key mapping and the heat levels stay in `src/lib/body-map-muscles.ts` (main muscle 1 per set, others 1/2, four levels by share of the busiest muscle); History and the Done screen both call it.
- Rule: "Update my plan with these" changes routine days only (Zac's pick 2); saved workouts are left as they are and the screen says so.
- Failure Mode: `motion` svg path animation crashed jsdom, so the check burst uses a CSS keyframe.
- Failure Mode: the session history query in `history-sessions-page-loader.ts` is unbounded; the overview uses its own 365 day query so the new block cannot slow or break the list.
- Decision: the badge "Three Workout Streak" still reads the best week count as its proxy for consecutive planned days; a real planned-day streak needs the routine schedule and is left to the existing badge work.
- Gap: Delete workout keeps the existing kebab menu and confirm. The red instant Delete with an Undo toast belongs with the PR 11 toast and Undo work.
- Not proven: nothing was checked on a real phone; the week streak target uses the default of 3 workouts a week because the loader does not read the routine's target.
- Status: source only.
