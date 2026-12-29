# 2026-12-29 - Emulation CLS flake on Today: reserve the portalled header slot

- WHAT changed: `<div id="today-floating-header-slot" />` (empty, 0px) is now `TodayFloatingHeaderSlot`, which reserves the 4.75rem tab header (`tabHeaderWithSubtitleReserve` in `headerTokens.ts`). Used on `/today` and the three mobile-regression fixtures. The emulation runner names the shifting elements on a CLS failure and has `--cpu-throttle <n>`; CI runs one throttled `signed-in:today-default` pass after the main playthrough.
- WHY it changed: main CI went red on #339 (`FAIL iphone-se / signed-in:today-default layout shift 0.101 over budget 0.1`) while the same code was green on the PR head. `TodayDayPicker` portals the "Today" header into the slot only after hydration; on a slow runner the content painted first and moved down 76px (`div.hide-scrollbar.flex-1`, y 20 to 96). Reproduced with 6x CPU throttle (0.1008 iphone-se, 0.0735 iphone-15-standalone). This is real product layout shift on slow phones, not only a harness flake.
- Rule: A portal target that is filled after hydration must reserve the height of what it receives.
- Failure Mode: An empty portal slot passes on a fast machine and shifts layout on a slow one; only CPU-throttled runs or a slow CI runner see it.
- Evidence: throttled run failed before and passes after for both presets; `tests/today-header-slot-reserve.test.mjs`; unthrottled default runs pass.
- Follow-up: same pattern in `edit-day-floating-header-slot` and `today-routine-switch-floating-header-slot` (not in emulation scenarios).
- Status: source only, headless. No real phone.
