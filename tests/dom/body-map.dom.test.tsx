import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { useState } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { BodyMap, BODY_MAP_FLIP_MS } from "../../src/components/body-map/BodyMap.tsx";
import { BodyMapPanel } from "../../src/components/body-map/BodyMapPanel.tsx";
import {
  BODY_MAP_MUSCLE_KEYS,
  BODY_MAP_MUSCLE_LABELS,
  bodyMapStatesFromHeat,
  bodyMapStatesFromMuscles,
  type BodyMapMuscleKey,
} from "../../src/lib/body-map-muscles.ts";

afterEach(() => cleanup());

type AnimateCall = { frames: Array<Record<string, unknown>>; options: { duration?: number } };

function stubAnimate() {
  const calls: AnimateCall[] = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: (frames: Array<Record<string, unknown>>, options: { duration?: number }) => {
      calls.push({ frames, options });
      return {};
    },
  });
  return calls;
}

function setReducedMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: reduce && query.includes("prefers-reduced-motion"), media: query, addEventListener() {}, removeEventListener() {} }),
  });
}

function muscleGroup(container: HTMLElement, key: string) {
  const group = container.querySelector(`g[data-muscle="${key}"]`);
  assert.ok(group, `muscle ${key} is drawn`);
  return group as SVGGElement;
}

function classesOf(group: Element) {
  return Array.from(group.querySelectorAll("path")).map((path) => path.getAttribute("class") ?? "");
}

test("the figure is an SVG with a 200x420 viewBox, and front plus back draw all 14 muscle groups", () => {
  const front = render(<BodyMap view="front" />);
  const svg = front.container.querySelector("svg");
  assert.equal(svg?.getAttribute("viewBox"), "0 0 200 420");
  const seen = new Set(Array.from(front.container.querySelectorAll("g[data-muscle]")).map((g) => g.getAttribute("data-muscle")));
  front.unmount();
  const back = render(<BodyMap view="back" />);
  for (const g of Array.from(back.container.querySelectorAll("g[data-muscle]"))) seen.add(g.getAttribute("data-muscle"));
  assert.deepEqual([...seen].sort(), [...BODY_MAP_MUSCLE_KEYS].sort());
});

test("a muscle drawn in two halves is ONE group (left half mirrored to the right)", () => {
  const { container } = render(<BodyMap view="front" />);
  assert.equal(muscleGroup(container, "chest").querySelectorAll("path").length, 2);
  assert.equal(muscleGroup(container, "abs").querySelectorAll("path").length >= 2, true);
});

test("idle: currentColor fill at 17% and no glow", () => {
  const { container } = render(<BodyMap view="front" />);
  const group = muscleGroup(container, "chest");
  assert.equal(group.getAttribute("data-state"), "idle");
  for (const cls of classesOf(group)) {
    assert.ok(cls.includes("fill-current"), cls);
    assert.ok(cls.includes("[fill-opacity:0.17]"), cls);
    assert.equal(cls.includes("drop-shadow"), false, "idle has no glow");
  }
});

test("on: the accent colour at full strength with a soft glow", () => {
  const { container } = render(<BodyMap view="front" muscles={bodyMapStatesFromMuscles(["chest"])} />);
  const group = muscleGroup(container, "chest");
  assert.equal(group.getAttribute("data-state"), "on");
  for (const cls of classesOf(group)) {
    assert.ok(cls.includes("fill-[rgb(var(--accent))]"), cls);
    assert.ok(cls.includes("drop-shadow"), cls);
    assert.equal(cls.includes("fill-current"), false);
  }
  assert.equal(muscleGroup(container, "quads").getAttribute("data-state"), "idle", "a muscle that is not listed stays idle");
});

test("heat levels 1 to 4 step up in strength on the accent colour", () => {
  const states = bodyMapStatesFromHeat({ chest: 1, shoulders: 2, biceps: 3, abs: 4 });
  const { container } = render(<BodyMap view="front" muscles={states} />);
  const strength: Record<string, string> = { chest: "0.32", shoulders: "0.55", biceps: "0.8", abs: "1" };
  const level: Record<string, string> = { chest: "heat1", shoulders: "heat2", biceps: "heat3", abs: "heat4" };
  for (const [key, opacity] of Object.entries(strength)) {
    const group = muscleGroup(container, key);
    assert.equal(group.getAttribute("data-state"), level[key]);
    for (const cls of classesOf(group)) {
      assert.ok(cls.includes("fill-[rgb(var(--accent))]"), `${key} ${cls}`);
      assert.ok(cls.includes(`[fill-opacity:${opacity}]`), `${key} ${cls}`);
    }
  }
});

test("hover and focus outlines exist only on a figure that is selectable", () => {
  const plain = render(<BodyMap view="front" />);
  for (const cls of classesOf(muscleGroup(plain.container, "chest"))) assert.equal(cls.includes("group-hover/mu"), false);
  plain.unmount();
  const tappable = render(<BodyMap view="front" selectable onToggle={() => undefined} />);
  const group = muscleGroup(tappable.container, "chest");
  assert.ok(group.getAttribute("class")?.includes("group/mu"));
  for (const cls of classesOf(group)) {
    assert.ok(cls.includes("group-hover/mu:[stroke:"), cls);
    assert.ok(cls.includes("group-focus-visible/mu:[stroke:"), cls);
    assert.ok(cls.includes("group-focus-visible/mu:[stroke-width:2.5]"), cls);
  }
});

test("not selectable: no muscle is a button, the figure is one image with a spoken description", () => {
  const { container } = render(<BodyMap view="front" muscles={bodyMapStatesFromMuscles(["chest", "triceps"])} />);
  assert.equal(container.querySelectorAll('[role="button"]').length, 0);
  const svg = container.querySelector("svg")!;
  assert.equal(svg.getAttribute("role"), "img");
  assert.equal(svg.getAttribute("aria-label"), "Front of body, highlighting chest, triceps");
});

test("selectable: each muscle is a focusable button with aria-pressed that follows its state", () => {
  const { container } = render(<BodyMap view="front" selectable muscles={bodyMapStatesFromMuscles(["chest"])} onToggle={() => undefined} />);
  const buttons = Array.from(container.querySelectorAll('g[role="button"]'));
  assert.equal(buttons.length, new Set(buttons.map((b) => b.getAttribute("data-muscle"))).size, "one button per muscle, not per half");
  for (const button of buttons) assert.equal(button.getAttribute("tabindex"), "0");
  assert.equal(muscleGroup(container, "chest").getAttribute("aria-pressed"), "true");
  assert.equal(muscleGroup(container, "chest").getAttribute("aria-label"), "Chest");
  assert.equal(muscleGroup(container, "abs").getAttribute("aria-pressed"), "false");
});

test("selectable: a tap, Enter and Space each toggle once; other keys do nothing", () => {
  const calls: BodyMapMuscleKey[] = [];
  const { container } = render(<BodyMap view="front" selectable onToggle={(key) => calls.push(key)} />);
  const chest = muscleGroup(container, "chest");
  fireEvent.click(chest);
  fireEvent.keyDown(chest, { key: "Enter" });
  fireEvent.keyDown(chest, { key: " " });
  assert.deepEqual(calls, ["chest", "chest", "chest"]);
  fireEvent.keyDown(chest, { key: "a" });
  fireEvent.keyDown(chest, { key: "Tab" });
  fireEvent.keyDown(chest, { key: "Escape" });
  assert.equal(calls.length, 3);
});

test("selectable: Enter and Space are handled, so the page does not also scroll", () => {
  const { container } = render(<BodyMap view="front" selectable onToggle={() => undefined} />);
  const chest = muscleGroup(container, "chest");
  assert.equal(fireEvent.keyDown(chest, { key: " " }), false, "default prevented for Space");
  assert.equal(fireEvent.keyDown(chest, { key: "Enter" }), false, "default prevented for Enter");
  assert.equal(fireEvent.keyDown(chest, { key: "ArrowDown" }), true, "other keys keep their default");
});

test("selectable: a muscle can be lit from the keyboard through a parent that owns the list", () => {
  function Host() {
    const [picked, setPicked] = useState<BodyMapMuscleKey[]>([]);
    return (
      <BodyMapPanel
        selectable
        muscles={picked}
        defaultView="front"
        onToggle={(key) => setPicked((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]))}
      />
    );
  }
  const { container } = render(<Host />);
  const chest = () => muscleGroup(container, "chest");
  assert.equal(chest().getAttribute("aria-pressed"), "false");
  fireEvent.keyDown(chest(), { key: "Enter" });
  assert.equal(chest().getAttribute("aria-pressed"), "true");
  fireEvent.keyDown(muscleGroup(container, "biceps"), { key: " " });
  const tags = Array.from(container.querySelectorAll('ul[aria-label="Muscles"] li')).map((li) => li.getAttribute("data-main"));
  assert.deepEqual(tags, ["true", null], "the first muscle picked is the main one");
  fireEvent.keyDown(chest(), { key: "Enter" });
  assert.equal(chest().getAttribute("aria-pressed"), "false");
});

test("the panel flips with a button that names the other side", () => {
  const { container, getByRole } = render(<BodyMapPanel muscles={["chest", "biceps"]} />);
  const figure = () => container.querySelector("svg[data-body-map-view]")!;
  assert.equal(figure().getAttribute("data-body-map-view"), "front");
  const button = getByRole("button", { name: "Show the back of the body" });
  assert.equal(button.textContent?.trim(), "Show back");
  fireEvent.click(button);
  assert.equal(figure().getAttribute("data-body-map-view"), "back");
  const again = getByRole("button", { name: "Show the front of the body" });
  assert.equal(again.textContent?.trim(), "Show front");
  fireEvent.click(again);
  assert.equal(figure().getAttribute("data-body-map-view"), "front");
});

test("the panel starts on the side that holds the muscles, unless told otherwise", () => {
  const back = render(<BodyMapPanel muscles={["back", "triceps"]} />);
  assert.equal(back.container.querySelector("svg[data-body-map-view]")!.getAttribute("data-body-map-view"), "back");
  back.unmount();
  const forced = render(<BodyMapPanel muscles={["back", "triceps"]} defaultView="front" />);
  assert.equal(forced.container.querySelector("svg[data-body-map-view]")!.getAttribute("data-body-map-view"), "front");
});

test("a controlled panel follows its parent and reports the flip", () => {
  const seen: string[] = [];
  const { container, getByRole, rerender } = render(<BodyMapPanel muscles={["chest"]} view="front" onViewChange={(v) => seen.push(v)} />);
  fireEvent.click(getByRole("button", { name: "Show the back of the body" }));
  assert.deepEqual(seen, ["back"]);
  assert.equal(container.querySelector("svg[data-body-map-view]")!.getAttribute("data-body-map-view"), "front", "the parent has not changed the view yet");
  rerender(<BodyMapPanel muscles={["chest"]} view="back" onViewChange={(v) => seen.push(v)} />);
  assert.equal(container.querySelector("svg[data-body-map-view]")!.getAttribute("data-body-map-view"), "back");
});

test("tags sit under the figure, the first one is marked as the main muscle", () => {
  const { container, getByRole } = render(<BodyMapPanel muscles={["chest", "triceps", "lowerback"]} />);
  const list = getByRole("list", { name: "Muscles" });
  const items = Array.from(list.querySelectorAll("li"));
  assert.deepEqual(items.map((li) => li.textContent), ["Chest (main)", "Triceps", "Lower back"]);
  assert.deepEqual(items.map((li) => li.getAttribute("data-main")), ["true", null, null]);
  const figure = container.querySelector("svg[data-body-map-view]")!;
  assert.ok(figure.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING, "the tags come after the figure");
  assert.deepEqual(
    items.map((li) => li.textContent?.replace(" (main)", "")),
    ["chest", "triceps", "lowerback"].map((key) => BODY_MAP_MUSCLE_LABELS[key as BodyMapMuscleKey]),
  );
});

test("an empty list shows the figure with no tags", () => {
  const { container } = render(<BodyMapPanel muscles={[]} />);
  assert.equal(container.querySelectorAll("ul").length, 0);
  assert.ok(container.querySelector("svg"));
});

test("the flip button is a comfortable tap target", () => {
  const { getByRole } = render(<BodyMapPanel muscles={["chest"]} />);
  assert.ok(getByRole("button", { name: "Show the back of the body" }).className.includes("min-h-11"));
});

test("the flip turns the figure over 460 ms; the first draw does not animate", () => {
  setReducedMotion(false);
  const calls = stubAnimate();
  const { getByRole } = render(<BodyMapPanel muscles={["chest"]} />);
  assert.equal(calls.length, 0, "no animation on first draw");
  assert.equal(BODY_MAP_FLIP_MS, 460);
  act(() => {
    fireEvent.click(getByRole("button", { name: "Show the back of the body" }));
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.options.duration, 460);
  assert.match(String(calls[0]!.frames[0]!.transform), /rotateY\(-90deg\)/);
  assert.equal(calls[0]!.frames[1]!.transform, "none");
});

test("under reduced motion the figure changes with no animation", () => {
  setReducedMotion(true);
  const calls = stubAnimate();
  const { container, getByRole } = render(<BodyMapPanel muscles={["chest"]} />);
  act(() => {
    fireEvent.click(getByRole("button", { name: "Show the back of the body" }));
  });
  assert.equal(calls.length, 0);
  assert.equal(container.querySelector("svg[data-body-map-view]")!.getAttribute("data-body-map-view"), "back", "the figure still flips");
  setReducedMotion(false);
});

test("animateFlip off turns the animation off", () => {
  setReducedMotion(false);
  const calls = stubAnimate();
  const { rerender } = render(<BodyMap view="front" animateFlip={false} />);
  rerender(<BodyMap view="back" animateFlip={false} />);
  assert.equal(calls.length, 0);
});

test("copy: no jargon, sentence case, no uppercase tracked labels", () => {
  const { container } = render(<BodyMapPanel muscles={["chest", "triceps", "lowerback", "glutes"]} selectable onToggle={() => undefined} />);
  const words = [container.textContent ?? "", ...Array.from(container.querySelectorAll("[aria-label]")).map((el) => el.getAttribute("aria-label") ?? "")].join(" | ");
  for (const banned of [/\b1\s?rm\b/i, /\bvolume\b/i, /back-?off/i, /to failure/i, /\bsplit\b/i, /calibration/i, /cycle review/i]) {
    assert.equal(banned.test(words), false, `${banned} must not be shown: ${words}`);
  }
  assert.equal(/uppercase|tracking-/.test(container.innerHTML), false, "no uppercase tracked labels");
  assert.equal(words === words.toUpperCase(), false);
});
