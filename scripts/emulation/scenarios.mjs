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
 * `drive` steps (implemented in run.mjs): 'keyboard-open' focuses the first logger input and shrinks the layout viewport by
 * the preset's keyboard height, the way a soft keyboard does on Android Chrome and iOS Safari standalone.
 */
import { VISUAL_FITNESS_STATE_REGISTRY } from '../qa/visual-fitness-state-registry.mjs';

/** Registry ids the playthrough visits, in order. Phone-first: the Fitness UI is a phone PWA. */
export const SCENARIO_PLAN = [
  { id: 'public:install', drive: [], browserOnly: true },
  { id: 'signed-in:today-default', drive: [] },
  { id: 'signed-in:active-workout-session', drive: [] },
  { id: 'signed-in:session-logger-strength-weight', drive: ['keyboard-open'] },
  { id: 'signed-in:routines-list-view', drive: [] },
  { id: 'signed-in:history-sessions-compact', drive: [] },
  { id: 'signed-in:settings-default', drive: [] },
  { id: 'auth:login', drive: [] },
  { id: 'auth:login-remembered-password', drive: ['keyboard-open'] }
];

/** Resolves the plan against the registry. Throws when a planned id is not in the registry (the index cannot drift). */
export const resolveScenarios = (registry = VISUAL_FITNESS_STATE_REGISTRY, plan = SCENARIO_PLAN) =>
  plan.map(({ id, drive, browserOnly = false }) => {
    const state = registry.find((s) => s.id === id);
    if (!state) throw new Error(`Scenario ${id} is not in scripts/qa/visual-fitness-state-registry.mjs`);
    if (!browserOnly && !state.requestedRoute?.startsWith('/dev/')) throw new Error(`Scenario ${id} is not a /dev fixture route (${state.requestedRoute})`);
    return { id, route: state.requestedRoute, assertions: state.assertions ?? [], drive, family: state.family, browserOnly };
  });
