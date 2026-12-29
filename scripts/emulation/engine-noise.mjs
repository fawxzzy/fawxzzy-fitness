// Engine-specific noise, as data. WebKit (Playwright, CI Linux build) rejects an in-flight fetch that the page cancels itself with
// `TypeError: Load failed` instead of an AbortError, and also raises a page-level "Fetch API cannot load ... due to access control
// checks". The app starts its boot session keepalive (ServiceWorkerBootstrap) and React strict mode in `next dev` runs the effect
// cleanup, which aborts it. Chromium and a local Windows WebKit report AbortError (a warning, already allowed), so this only shows on
// CI. An entry applies only to its engine and only while the keepalive endpoint never answered in that case (the network guard
// answers it instantly, so an answered keepalive means the failure is something else). Every hit is listed in the case's skips.
export const ENGINE_NOISE = [
  { engine: 'webkit', kind: 'pageerror', pattern: /Fetch API cannot load .*\/auth\/session-keepalive due to access control checks/, reason: 'WebKit page-level error for the same cancelled session keepalive fetch' },
];
/** The allowed-noise entry matching this engine/kind/text, or undefined (never while the keepalive endpoint answered). */
export const findEngineNoise = (engine, kind, text, keepaliveAnswered) => (keepaliveAnswered ? undefined : ENGINE_NOISE.find((n) => n.engine === engine && n.kind === kind && n.pattern.test(text)));
