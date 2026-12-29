# 2026-12-29 - Emulation harness, manifest and receipt (PLAYBOOK_SPEC build step 8)

- WHAT changed:
  - `scripts/emulation/` is a phone-first playthrough runner over the existing `/dev/*` fixture routes: it drives the repo's own visual state registry (`scripts/qa/visual-fitness-state-registry.mjs`), runs 16 device presets in the 7 harness categories (iPhone small/large, iPad, Android, desktop, WebKit, standalone PWA, plus an OS-light-scheme check), saves a screenshot per step, and checks layout shift, console errors, page errors, failed requests, live-network attempts, horizontal overflow and off-screen elements.
  - `docs/emulation-harness.json` is the manifest; `playbook.config.json` opts in to `requireEmulationHarness` with `requireReceipt`, so `npm run verify` fails without a fresh `.playbook/emulation-receipt.json`.
  - CI: the clean-environment job installs Playwright chromium + webkit, runs `npm run emulation:playthrough` before the Playbook command ladder, and checks out full history (the receipt freshness rule walks `appSha` ancestry).
  - Found and fixed by the first run: `src/app/dev/mobile-regression/DevMobileRegressionRoute.tsx` passed an inline `unitsAction` function from a server component to a client component, so the `settings-*` fixture scenarios rendered the error boundary. A source guard test now forbids inline function props in that file.
- WHY it changed: Zac's standing emulation-harness rule (2026-12-28): every app is fully emulatable by Claude on any device, and Playbook verify must prove it (receipt, not prose). Fitness is step 8 after Mazer (#954).
- Rule: A UI change is not done until `npm run emulation:playthrough` is green on the exact head; verify reads the receipt it writes. The receipt is gitignored, so run both in the same workspace.
- Pattern: State jumps come from the repo's one registry; the mock server is a guard that fails the run on any request that leaves the dev origin, so a fixture can never write live data.
- Failure Mode: A server-component fixture that passes an inline function to a client component throws at render time and shows the error boundary instead of the screen; only a real render (not typecheck, not lint) sees it.
- Decision: Fitness is dark-only, so "light" is an OS-scheme preset proving the app stays dark. WebKit has no safe-area override, so WebKit cases report a SKIP for insets. Keyboard-open is emulated by shrinking the layout viewport; nothing here is a real phone.
- Evidence: `node scripts/emulation/run.mjs` default preset report (tmp/emulation, gitignored), `npm run verify` failing with receipt-missing and then passing, `node --test scripts/emulation/run-receipt.test.mjs`.
- Status: source only. No real-device check.
