# Fitness emulation harness

Zac's standing rule (2026-12-28): every app must be fully emulatable by Claude on any device. PLAYBOOK_SPEC build step 8. Manifest: `docs/emulation-harness.json`. Reference implementation: Mazer's `scripts/test-harness/` (same runner shape, same `emulation-receipt.v1` writer; no game code is used).

## Run it

```
npm run emulation:playthrough                                   # default presets, every scenario
node scripts/emulation/run.mjs --preset iphone-15 --scenario settings-default
node scripts/emulation/run.mjs --list                           # scenario ids and routes
node scripts/emulation/run.mjs --preset all                     # all 16 presets
```

A `layout shift X over budget` failure now names the shifting elements and when they moved. `--cpu-throttle <n>` slows Chromium n times so a CI-only shift (late hydration, a portalled header arriving after first paint) reproduces locally, deterministically.

Needs Playwright browsers (`npx playwright install chromium webkit`). The runner starts `next dev` itself on a free loopback port. Output: `tmp/emulation/<run>/` (PNGs, `report.json`, `report.md`, gitignored) and `.playbook/emulation-receipt.json` (gitignored).

## The seven manifest sections

| Section | Fitness answer |
|---|---|
| testMode | The `/dev/*` fixture routes exist only in `next dev`; in production they 404 (`src/lib/dev-route-guard.ts`, `src/proxy.ts`; proven by `src/lib/dev-page-guard-runtime.test.ts`). They grant nothing real: no sign-in, no server. |
| stateJump | `/dev/mobile-regression?scenario=<id>` and `/dev/auth-screen-lab?screen=<id>`, indexed by `scripts/qa/visual-fitness-state-registry.mjs`. `scripts/emulation/scenarios.mjs` picks the states the playthrough drives. |
| mockServer | `scripts/emulation/network-guard.mjs`: every request off the dev origin is blocked and fails the case. The few same-origin endpoints in `MOCK_ROUTES` (today: the anonymous `GET /auth/session-keepalive` the app calls on boot) are answered by the guard itself, so a slow first compile on CI cannot make WebKit cancel the fetch and log a `[boot.auth]` error. The dev server runs with a dummy Supabase URL on a closed port. `writesLive: false`. |
| devices | `scripts/emulation/presets.mjs`: iPhone SE/13 mini, iPhone 15/Pro Max, iPad portrait/landscape, Android small/large, desktop 720/900, WebKit iPhone and desktop, standalone iPhone and Android. Plus an OS light-scheme preset (the app is dark-only). |
| playthrough | `scripts/emulation/run.mjs`: one screenshot per step, CLS budget 0.1, console and page errors, failed requests, overflow, off-screen elements. Keyboard-open steps shrink the layout viewport by the soft-keyboard height. |
| receipt | `scripts/emulation/run-receipt.mjs` writes `emulation-receipt.v1`. `playbook.config.json` sets `requireReceipt`, so `npm run verify` fails with `receipt-missing` or `receipt-stale` until a playthrough ran on the head commit. |

## Known limits (emulation, not a phone)

- WebKit has no safe-area override: insets are emulated on Chromium only and reported as a SKIP on WebKit.
- The soft keyboard is a viewport shrink, not a real keyboard (no iOS accessory bar, no visualViewport quirks of a real device).
- Standalone mode is faked with `navigator.standalone` and `display-mode` matchMedia.
- Allowed noise, each justified in `run.mjs`: the app's `[boot.auth]` warning (no session in fixtures), the Next dev LCP image advisory, browser self-cancelled requests, and one retry on Windows socket exhaustion.

## CI

The `Playbook clean-environment validation` job (ci.yml) and the `contract-check` job (atlas-contracts.yml, runs `npm run verify`) each install the browsers, run the playthrough and then `playbook verify`, both pinned to ubuntu-24.04 (Playwright does not support ubuntu-latest 26.04); the receipt must be produced in the same job because `.playbook/` is gitignored.

Engine noise: `ENGINE_NOISE` in `scripts/emulation/run.mjs` is an engine-scoped allow-list kept as data. Today it covers one WebKit-only case: React strict mode (next dev) aborts the boot keepalive fetch and CI Linux WebKit reports it as a `[boot.auth]` console error plus a pageerror. An entry is allowed only while the keepalive endpoint was never answered in that case, and every allowed hit is listed in the case skips, so nothing is hidden. The app now classifies its own aborted signal as an abort (warn level), so the list should stay empty of hits.

Warm-up: besides fetching every route once, the runner opens each picked route once per engine in an unrecorded browser context before measuring. The first real browser hit makes the dev server compile client chunks, and CI measured a 0.101 layout shift (budget 0.1) on the first measured case of a cold run that never reproduces warm. The CLS budget is therefore gated warm on the dev server (a cold `next dev` compile is not measured).
