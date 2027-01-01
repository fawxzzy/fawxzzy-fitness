/**
 * State-jump index for the Fitness emulation harness (docs/emulation-harness.json `stateJump.index` points at
 * scripts/qa/visual-fitness-state-registry.mjs, the repo's one registry of jumpable screens; this file only chooses which
 * registry states the playthrough drives and what extra steps it performs on them).
 *
 * Every state is a `/dev/*` fixture route: the route renders from in-repo fixture data, never signs in and never calls a
 * server. In production those routes answer 404 (src/lib/dev-route-guard.ts, proxy + page guards; proven by
 * src/lib/dev-page-guard-runtime.test.ts), so test mode is OFF for real users and grants nothing real.
 *
 * The one exception is `browserOnly` (public:install): the install gate is what the app shows in a normal browser tab, so
 * it runs in browser mode and is skipped on the standalone presets. Every other scenario runs as an INSTALLED app (the
 * in-app UI renders only in display-mode standalone; in a tab it shows the install gate), see run.mjs.
 *
 * `drive` steps (implemented in run.mjs): 'menu-open' (tap the header menu button, measure the panel against the spec, check
 * the current row named by `currentRow`), 'menu-keyboard' (keyboard only: Enter, arrows, Home/End, Tab cycle, Escape),
 * 'menu-outside-tap' (the closing tap is swallowed), 'menu-reduced-motion' (slide and stagger off), 'workout-header' (no menu
 * button, Pause pill), 'running-pill' / 'running-pill-hidden' (the bottom pill from the active-session hint); 'keyboard-open' focuses the first logger input and shrinks the layout viewport by
 * the preset's keyboard height, the way a soft keyboard does on Android Chrome and iOS Safari standalone.
 * 'plan-building' (ring, percent, live line and check list follow the mock server's real answer, then the reveal shows),
 * 'plan-reveal' (staggered sections, plain words), 'plan-layout' (a weekly layout chip rebuilds the plan through the planner),
 * 'plan-start' ("Start with this plan"), 'plan-change-answers' ("Change my answers"), 'plan-reduced-motion' (no stagger, no ring).
 * 'workout-v6' (FF-V6-8) logs a set from the dock, answers the "How was it?" row (Hard, then a Form flag), holds a stepper, deletes a set and
 * Undoes it, opens the More sheet and swipes to the next exercise, all against the fixture's mocked actions.
 * 'workout-v6-weight' (FF-V6-9) opens More > New working weight, raises the weight, opens the rules sheet, taps Re-test, saves and Undoes, then logs
 * a set 15% over the plan and answers the "Make X your new working weight?" prompt with Just for today.
 * 'done-screen' (FF-V6-10) checks the four numbers, the muscle map, Next time, flips "Update my plan with these" and types a note;
 * 'history-v6' checks the two numbers, the front and back heat map with its legend, eight weekly bars, the compared-with-last-week line and the compact card's bar.
 * 'body-map-flip' turns the body figure with its "Show back / Show front" button and shoots both sides; 'body-map-keyboard'
 * lights a muscle from the keyboard (Tab focus, Enter) and checks `aria-pressed` followed.
 * 'history-delete-undo' (FF-V6-11) deletes a workout from the History menu with no confirm, checks the top Undo pill and the list going 3 to 2 to 3 on Undo;
 * 'smoothness-reduced-motion' reloads with reduced motion and checks the rows and the pill skip the rise-in and slide; 'session-pills' (on the session logger) removes and then skips an
 * exercise from More, checks each shows the Undo pill, then Undoes it.
 * 'today-week-tap' taps another day in the week strip and checks it is selected (then puts it back); 'today-skip-undo' and
 * 'today-shift-undo' press Skip it / Shift my week on the missed card and then Undo; 'today-tip-dismiss' closes the first-time tip.
 *
 * A plan entry normally names a registry state. An entry with its own `route` and `assertions` (id `dev:<name>`) is a
 * /dev fixture page that is not a visual-registry state: adding it to the registry would move the pinned catalog counts,
 * so a pure component gallery such as /dev/body-map is listed here directly (still /dev only, still asserted).
 */
import { VISUAL_FITNESS_STATE_REGISTRY } from '../qa/visual-fitness-state-registry.mjs';

/** Registry ids the playthrough visits, in order. Phone-first: the Fitness UI is a phone PWA. */
export const SCENARIO_PLAN = [
  { id: 'public:install', drive: [], browserOnly: true },
  { id: 'signed-in:today-default', drive: ['menu-open', 'running-pill-hidden'], currentRow: 'Today' },
  { id: 'signed-in:active-workout-session', drive: ['workout-header'] },
  { id: 'signed-in:session-logger-strength-weight', drive: ['workout-v6-weight', 'workout-v6', 'session-pills', 'keyboard-open'] },
  { id: 'signed-in:routines-list-view', drive: ['menu-open', 'menu-keyboard', 'menu-tab-entry', 'menu-outside-tap', 'menu-reduced-motion', 'running-pill'], currentRow: 'Routines' },
  { id: 'signed-in:history-sessions-compact', drive: ['menu-open'], currentRow: 'History' },
  { id: 'signed-in:settings-default', drive: ['menu-open'], currentRow: 'Settings' },
  { id: 'auth:login', drive: [] },
  { id: 'auth:login-remembered-password', drive: ['keyboard-open'] },
  { id: 'dev:detail-header-long-title-chip', route: '/dev/detail-screens?screen=routine-home&long=1', assertions: [{ kind: 'selector', value: '[data-screen-header="detail"] [data-screen-header-trailing]' }], drive: ['detail-header', 'menu-open', 'menu-tab-entry'], currentRow: 'Routines' },
  // v6 setup flow (PR 5): each screen kind is its own fixture route so the playthrough shoots it; the drive steps play the flow.
  { id: 'dev:onboarding-start', route: '/dev/curated-onboarding?screen=start', assertions: [{ kind: 'selector', value: '[data-flow-screen="start"]' }], drive: ['onboarding-core'] },
  { id: 'dev:onboarding-question-single', route: '/dev/curated-onboarding?screen=q:goal', assertions: [{ kind: 'selector', value: '[data-flow-question="goal"]' }], drive: ['onboarding-keyboard'] },
  { id: 'dev:onboarding-question-days', route: '/dev/curated-onboarding?screen=q:days', assertions: [{ kind: 'selector', value: '[data-flow-day-tiles]' }], drive: ['onboarding-swipe-back'] },
  { id: 'dev:onboarding-question-week', route: '/dev/curated-onboarding?screen=q:wdays', assertions: [{ kind: 'selector', value: '[data-flow-week]' }], drive: [] },
  { id: 'dev:onboarding-question-joints', route: '/dev/curated-onboarding?screen=q:joints', assertions: [{ kind: 'selector', value: '[data-flow-body-map]' }], drive: [] },
  { id: 'dev:onboarding-question-symptoms', route: '/dev/curated-onboarding?screen=q:symptoms', assertions: [{ kind: 'selector', value: '[data-flow-question="symptoms"]' }], drive: ['onboarding-symptoms'] },
  { id: 'dev:onboarding-checkpoint', route: '/dev/curated-onboarding?screen=checkpoint', assertions: [{ kind: 'selector', value: '[data-flow-screen="checkpoint"]' }], drive: ['onboarding-full'] },
  { id: 'dev:body-map', route: '/dev/body-map', assertions: [{ kind: 'selector', value: '[data-body-map-gallery]' }], drive: ['body-map-keyboard', 'body-map-flip'] },
  // v6 PR 6: the plan building screen and the reveal (fixtures use the real planner; the mock server answers after 2.4 s).
  { id: 'dev:plan-building', route: '/dev/curated-onboarding?handoff=building', assertions: [{ kind: 'selector', value: '[data-plan-building]' }], drive: ['plan-building'] },
  { id: 'dev:plan-reveal', route: '/dev/curated-onboarding?handoff=ready', assertions: [{ kind: 'selector', value: '[data-plan-reveal]' }], drive: ['plan-reveal', 'plan-layout', 'plan-start', 'plan-reduced-motion'] },
  { id: 'dev:plan-change-answers', route: '/dev/curated-onboarding?handoff=ready', assertions: [{ kind: 'selector', value: '[data-plan-reveal]' }], drive: ['plan-change-answers'] },
  { id: 'signed-in:exercise-detail-weighted-strength', drive: ['body-map-flip'] },
  { id: 'dev:today-v6-normal', route: '/dev/today-v6?state=normal', assertions: [{ kind: 'selector', value: '[data-today-v6-fixture="normal"]' }, { kind: 'selector', value: '[data-today-day-block]' }], drive: ['today-week-tap'] },
  { id: 'dev:today-v6-missed', route: '/dev/today-v6?state=missed', assertions: [{ kind: 'selector', value: '[data-today-missed-card]' }], drive: ['today-skip-undo', 'today-shift-undo'] },
  { id: 'dev:today-v6-resume', route: '/dev/today-v6?state=resume', assertions: [{ kind: 'selector', value: '[data-today-day-block]' }], drive: [] },
  { id: 'dev:today-v6-rest', route: '/dev/today-v6?state=rest', assertions: [{ kind: 'selector', value: '[data-today-rest-card]' }], drive: [] },
  { id: 'dev:done-review', route: '/dev/done-history-v6?screen=done', assertions: [{ kind: 'selector', value: '[data-done-headline]' }, { kind: 'selector', value: '[data-done-numbers]' }], drive: ['done-screen'] },
  { id: 'dev:done-saved', route: '/dev/done-history-v6?screen=done&mode=saved', assertions: [{ kind: 'selector', value: '[data-done-headline]' }], drive: [] },
  { id: 'dev:history-v6', route: '/dev/done-history-v6?screen=history', assertions: [{ kind: 'selector', value: '[data-history-overview="v6"]' }, { kind: 'selector', value: '[data-history-compact-stats]' }], drive: ['history-v6'] },
  { id: 'dev:history-delete-undo', route: '/dev/done-history-v6?screen=delete', assertions: [{ kind: 'selector', value: '[data-done-history-fixture="delete"]' }], drive: ['history-delete-undo', 'smoothness-reduced-motion'] },
  { id: 'dev:today-v6-first-time', route: '/dev/today-v6?state=first-time', assertions: [{ kind: 'selector', value: '[data-today-first-time-tip]' }], drive: ['today-tip-dismiss'] }
];

/** Resolves the plan against the registry. Throws when a planned id is not in the registry (the index cannot drift). */
export const resolveScenarios = (registry = VISUAL_FITNESS_STATE_REGISTRY, plan = SCENARIO_PLAN) =>
  plan.map(({ id, drive, browserOnly = false, route, assertions, currentRow = null }) => {
    if (route !== undefined) {
      if (!route.startsWith('/dev/')) throw new Error(`Scenario ${id} is not a /dev fixture route (${route})`);
      if (!assertions || assertions.length === 0) throw new Error(`Scenario ${id} must assert something rendered`);
      return { id, route, assertions, drive, family: 'dev-gallery', browserOnly, currentRow };
    }
    const state = registry.find((s) => s.id === id);
    if (!state) throw new Error(`Scenario ${id} is not in scripts/qa/visual-fitness-state-registry.mjs`);
    if (!browserOnly && !state.requestedRoute?.startsWith('/dev/')) throw new Error(`Scenario ${id} is not a /dev fixture route (${state.requestedRoute})`);
    return { id, route: state.requestedRoute, assertions: state.assertions ?? [], drive, family: state.family, browserOnly, currentRow };
  });
