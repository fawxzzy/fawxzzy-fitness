/**
 * Mock server for the Fitness emulation harness (docs/emulation-harness.json `mockServer`).
 *
 * Fitness has no HTTP mock to stand up: every screen the harness visits is a `/dev/*` fixture route that renders from
 * in-repo fixture data (src/app/dev/**, scripts/qa/visual-fitness-state-registry.mjs) and makes no Supabase, Stripe,
 * Discord or other third-party call. What the harness adds is the guarantee that it stays that way: this guard answers
 * EVERY request that is not the local dev server (and not an inline `data:` / `blob:` URL) with a blocked response,
 * records it (except the few same-origin MOCK_ROUTES it answers itself), and run.mjs fails the case ("live network attempted"). So a fixture that starts calling the real
 * database or a provider turns the run red instead of writing live data; `writesLive` is false by construction.
 * The dev server itself is started with dummy Supabase values that point at a closed local port (see run.mjs).
 */

/**
 * Same-origin endpoints the harness answers itself (data, not code). Every fixture runs without a session, so the app's boot
 * session keepalive (ServiceWorkerBootstrap -> GET /auth/session-keepalive) would otherwise hit the dev server's real auth
 * route, which compiles on demand and talks to the dummy Supabase port. In CI that first compile is slow enough that WebKit
 * cancels the in-flight fetch ("Load failed", "due to access control checks"), which the app logs as a [boot.auth] error.
 * The harness is a mocked server, so it answers with the route's own anonymous response (see src/lib/session-keepalive.ts).
 */
export const MOCK_ROUTES = [
  { method: 'GET', path: '/auth/session-keepalive', status: 200, body: { ok: true, authState: 'anonymous', recoveryState: 'no-cookies' } },
];

/** The mock for a request, or null. Matches method and pathname on the dev-server origin only. */
export const findMock = (method, url, origin, mocks = MOCK_ROUTES) => {
  try {
    const u = new URL(url);
    if (u.origin !== new URL(origin).origin) return null;
    return mocks.find((m) => m.method === method && m.path === u.pathname) ?? null;
  } catch {
    return null;
  }
};

/** True when `url` may be fetched: the dev-server origin itself, or an inline data:/blob:/about: URL. */
export const isAllowedUrl = (url, origin) => {
  if (/^(data|blob|about):/i.test(url)) return true;
  try {
    return new URL(url).origin === new URL(origin).origin;
  } catch {
    return false;
  }
};

/**
 * Installs the guard on a Playwright browser context. Returns `{ blocked }`, the live array of blocked
 * `METHOD url` strings (read it after the case, before the context closes).
 */
export const installNetworkGuard = async (context, origin) => {
  const blocked = [];
  await context.route('**/*', (route) => {
    const request = route.request();
    const mock = findMock(request.method(), request.url(), origin);
    if (mock) return route.fulfill({ status: mock.status, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify(mock.body) });
    if (isAllowedUrl(request.url(), origin)) return route.continue();
    blocked.push(`${request.method()} ${request.url().slice(0, 160)}`);
    return route.abort('blockedbyclient');
  });
  return { blocked };
};
