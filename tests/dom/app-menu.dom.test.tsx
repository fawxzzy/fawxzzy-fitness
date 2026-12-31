import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppProviders, createRouterSpy } from "./providers.tsx";
import { AppMenu, AppMenuPreview, MENU_SWALLOW_WINDOW_MS, useHideAppMenu } from "../../src/components/AppMenu.tsx";
import { WorkoutRunningPill } from "../../src/components/WorkoutRunningPill.tsx";
import { ScreenHeader } from "../../src/components/ui/app/ScreenHeader.tsx";
import { APP_TAB_DESTINATIONS } from "../../src/lib/app-tabs.ts";
import { clearActiveSessionHint, writeActiveSessionHint } from "../../src/lib/session-state-sync.ts";

afterEach(() => {
  cleanup();
  clearActiveSessionHint();
  document.documentElement.removeAttribute("data-fx-menu");
});

const toggle = () => document.querySelector("[data-app-menu-toggle]") as HTMLButtonElement | null;
const panel = () => document.querySelector("[data-app-menu-panel]") as HTMLElement | null;
const rows = () => [...(panel()?.querySelectorAll<HTMLAnchorElement>("a[data-app-menu-item]") ?? [])];

function renderMenu(pathname: string, extra: React.ReactNode = null) {
  const spy = createRouterSpy();
  render(
    <AppProviders router={spy.router} pathname={pathname}>
      {extra}
      <ScreenHeader kind="tab" title="Header" />
      <button type="button" data-testid="behind">
        Behind
      </button>
    </AppProviders>,
  );
  return spy;
}

test("Menu: one 44px button on the header after the title, panel closed with four rows from the destination list", () => {
  renderMenu("/today");
  const header = document.querySelector("[data-screen-header]") as HTMLElement;
  const button = within(header).getByRole("button", { name: "Open menu" });
  assert.equal(button, toggle());
  assert.ok(button.closest("[data-screen-header-menu]"), "the button sits in the header's menu slot");
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(button.getAttribute("aria-controls"), panel()?.id);
  assert.equal(panel()?.getAttribute("data-state"), "closed");
  assert.equal(panel()?.getAttribute("aria-hidden"), "true");
  assert.equal(panel()?.parentElement, document.body, "the panel is portalled out of the header");
  assert.deepEqual(
    rows().map((row) => ({ href: row.getAttribute("href"), label: row.textContent })),
    APP_TAB_DESTINATIONS.map(({ href, label }) => ({ href, label })),
  );
  for (const row of rows()) {
    assert.ok(row.querySelector("svg[aria-hidden='true']"), "icon is decorative; the label names the row");
  }
  assert.deepEqual(
    rows().map((row) => row.style.getPropertyValue("--app-menu-row")),
    ["0", "1", "2", "3"],
    "row index feeds the 40 + i x 35 ms stagger",
  );
});

test("Menu: the current row is marked on tab roots and children; /account marks Settings", () => {
  for (const [pathname, current] of [
    ["/today", "Today"],
    ["/routines", "Routines"],
    ["/history", "History"],
    ["/settings", "Settings"],
    ["/history/abc", "History"],
    ["/routines/r-1", "Routines"],
    ["/account", "Settings"],
  ] as const) {
    renderMenu(pathname);
    const marked = rows().filter((row) => row.getAttribute("aria-current") === "page");
    assert.deepEqual(marked.map((row) => row.textContent), [current], pathname);
    cleanup();
  }
});

test("Menu: no button in the live workout, editors and pickers, auth, and /dev without a preview", () => {
  for (const pathname of [
    "/session/s-1",
    "/routines/new",
    "/routines/r-1/edit",
    "/routines/r-1/edit/day/d-1/add-exercise",
    "/login",
    "/dev/mobile-regression",
  ]) {
    renderMenu(pathname);
    assert.equal(toggle(), null, `${pathname} has no button`);
    assert.equal(panel(), null, `${pathname} has no panel`);
    cleanup();
  }
});

test("Menu: a /dev fixture previews its product route; an editor hides the button while it edits", () => {
  renderMenu("/dev/mobile-regression", <AppMenuPreview pathname="/history" />);
  assert.ok(toggle(), "preview of a tab root shows the button");
  assert.equal(rows().find((row) => row.getAttribute("aria-current") === "page")?.textContent, "History");
  cleanup();
  renderMenu("/dev/mobile-regression", <AppMenuPreview pathname="/session/fixture" />);
  assert.equal(toggle(), null, "preview of the workout keeps it hidden");
  cleanup();

  function EditingSwitch({ editing }: { editing: boolean }) {
    useHideAppMenu(editing);
    return null;
  }
  const spy = createRouterSpy();
  const tree = (editing: boolean) => (
    <AppProviders router={spy.router} pathname="/history/abc">
      <EditingSwitch editing={editing} />
      <AppMenu />
    </AppProviders>
  );
  const view = render(tree(false));
  assert.ok(toggle());
  view.rerender(tree(true));
  assert.equal(toggle(), null);
  view.rerender(tree(false));
  assert.ok(toggle());
});

test("Menu: a sheet header opts out with appMenu={false}", () => {
  const { router } = createRouterSpy();
  render(
    <AppProviders router={router} pathname="/today">
      <ScreenHeader kind="detail" title="Sheet" appMenu={false} back={<button type="button">Back</button>} />
    </AppProviders>,
  );
  assert.equal(toggle(), null);
});

test("Menu keyboard: open focuses the current row; Up/Down/Home/End move; Tab cycles; Escape returns focus", () => {
  renderMenu("/history");
  const button = toggle() as HTMLButtonElement;
  act(() => {
    button.focus();
  });
  fireEvent.click(button);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.equal(button.getAttribute("aria-label"), "Close menu");
  assert.equal(panel()?.getAttribute("data-state"), "open");
  assert.equal(document.activeElement, rows()[2], "focus lands on the current row (History)");

  const key = (name: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...init });
  key("ArrowDown");
  assert.equal(document.activeElement, rows()[3]);
  key("ArrowDown");
  assert.equal(document.activeElement, rows()[0], "Down wraps");
  key("ArrowUp");
  assert.equal(document.activeElement, rows()[3], "Up wraps");
  key("Home");
  assert.equal(document.activeElement, rows()[0]);
  key("End");
  assert.equal(document.activeElement, rows()[3]);

  // Tab stays inside button + rows: past the last row it goes to the button, Shift+Tab from the button goes back.
  key("Tab");
  assert.equal(document.activeElement, button, "Tab from the last row cycles to the button");
  key("Tab", { shiftKey: true });
  assert.equal(document.activeElement, rows()[3], "Shift+Tab from the button cycles to the last row");

  key("Escape");
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(panel()?.getAttribute("data-state"), "closed");
  assert.equal(document.activeElement, button, "Escape returns focus to the button");
});

test("Menu keyboard: forward Tab from the button enters the panel (row 0), Shift+Tab from row 0 returns to the button, never the page behind", () => {
  renderMenu("/history");
  const button = toggle() as HTMLButtonElement;
  act(() => {
    button.focus();
  });
  fireEvent.click(button);
  const key = (name: string, init: KeyboardEventInit = {}) => {
    const target = document.activeElement ?? document.body;
    // fireEvent returns false when the handler called preventDefault: the browser's own Tab move (to the page content) is cancelled.
    return fireEvent.keyDown(target, { key: name, cancelable: true, ...init });
  };
  act(() => {
    button.focus();
  });
  assert.equal(key("Tab"), false, "forward Tab from the button is taken over by the menu");
  assert.equal(document.activeElement, rows()[0], "forward Tab from the button lands on row 0, not the page content");
  act(() => {
    rows()[0]?.focus();
  });
  assert.equal(key("Tab", { shiftKey: true }), false, "Shift+Tab from row 0 is taken over by the menu");
  assert.equal(document.activeElement, button, "Shift+Tab from row 0 returns to the button, not the page behind");
  assert.notEqual(document.activeElement, document.querySelector("[data-testid='behind']"));
});

test("Menu: the button turns into an X (toggle closes), picking a row closes and navigates via its link", () => {
  renderMenu("/today");
  fireEvent.click(toggle() as HTMLElement);
  assert.equal(toggle()?.getAttribute("aria-expanded"), "true");
  fireEvent.click(toggle() as HTMLElement);
  assert.equal(toggle()?.getAttribute("aria-expanded"), "false");
  fireEvent.click(toggle() as HTMLElement);
  const routines = rows()[1];
  assert.equal(routines.getAttribute("href"), "/routines");
  fireEvent.click(routines);
  assert.equal(toggle()?.getAttribute("aria-expanded"), "false", "a pick closes the menu");
});

test("Menu: an outside tap closes the menu and the click that follows is swallowed", () => {
  renderMenu("/today");
  const behind = screen.getByTestId("behind");
  let behindClicks = 0;
  behind.addEventListener("click", () => {
    behindClicks += 1;
  });
  fireEvent.click(toggle() as HTMLElement);
  assert.equal(panel()?.getAttribute("data-state"), "open");

  fireEvent.pointerDown(behind);
  assert.equal(panel()?.getAttribute("data-state"), "closed", "the outside tap closes the menu");
  fireEvent.click(behind);
  assert.equal(behindClicks, 0, "the click that finishes the closing tap never reaches the control under it");

  // The swallow is one shot: the next tap works.
  fireEvent.click(behind);
  assert.equal(behindClicks, 1);
  assert.ok(MENU_SWALLOW_WINDOW_MS > 0 && MENU_SWALLOW_WINDOW_MS <= 1000);
});

test("Menu: a tap outside while the menu is closed is untouched", () => {
  renderMenu("/today");
  const behind = screen.getByTestId("behind");
  let behindClicks = 0;
  behind.addEventListener("click", () => {
    behindClicks += 1;
  });
  fireEvent.pointerDown(behind);
  fireEvent.click(behind);
  assert.equal(behindClicks, 1);
});

test("Running pill: only with a workout open, only on main screens other than Today, and it resumes the workout", () => {
  const spy = createRouterSpy();
  const pill = () => document.querySelector("[data-app-running-pill]");
  const tree = (pathname: string) => (
    <AppProviders router={spy.router} pathname={pathname}>
      <WorkoutRunningPill />
    </AppProviders>
  );

  const view = render(tree("/history"));
  assert.equal(pill(), null, "no workout open: no pill");

  act(() => {
    writeActiveSessionHint("s-9");
  });
  assert.ok(pill(), "a workout is open: the pill shows on History");
  const button = within(pill() as HTMLElement).getByRole("button", { name: /Workout running/ });
  fireEvent.click(button);
  assert.deepEqual(spy.calls.push, ["/session/s-9?returnTo=%2Ftoday"]);

  for (const pathname of ["/today", "/session/s-9", "/routines/new", "/login"]) {
    view.rerender(tree(pathname));
    assert.equal(pill(), null, `${pathname} has no pill`);
  }
  for (const pathname of ["/routines", "/settings", "/history/abc"]) {
    view.rerender(tree(pathname));
    assert.ok(pill(), `${pathname} shows the pill`);
  }
});
