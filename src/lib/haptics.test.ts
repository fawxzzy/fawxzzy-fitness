import test from "node:test";
import assert from "node:assert/strict";
import {
  HAPTIC_TAP_TARGETS,
  canVibrate,
  haptic,
  hapticPattern,
  isHapticName,
  resolveHapticForTarget,
  resolveHapticsEnabled,
} from "@/lib/haptics";
import { dsHaptics } from "@/styles/tokens";

function recorder(result = true) {
  const calls: Array<number | number[]> = [];
  return {
    calls,
    nav: {
      vibrate(pattern: number | number[]) {
        calls.push(pattern);
        return result;
      },
    },
  };
}

/** A minimal element: `closest` answers from the attribute/selector sets it was built with. */
function fakeElement(matches: string[], attrs: Record<string, string> = {}): Element {
  const self = {
    closest(selector: string) {
      if (selector === "[data-haptic]") {
        return "data-haptic" in attrs ? { getAttribute: (name: string) => attrs[name] ?? null } : null;
      }
      return matches.includes(selector) ? self : null;
    },
  };
  return self as unknown as Element;
}

test("haptic vibrates with the token pattern for every name", () => {
  for (const name of Object.keys(dsHaptics) as Array<keyof typeof dsHaptics>) {
    const { calls, nav } = recorder();
    assert.equal(haptic(name, { enabled: true, nav }), true);
    assert.deepEqual(calls, [hapticPattern(name)]);
  }
  assert.equal(hapticPattern("light"), 8);
  assert.equal(hapticPattern("medium"), 14);
  assert.deepEqual(hapticPattern("ok"), [10, 50, 16]);
  assert.deepEqual(hapticPattern("pr"), [12, 40, 12, 40, 28]);
  assert.deepEqual(hapticPattern("warn"), [30, 60, 30]);
});

test("haptic never hands out the shared token array", () => {
  const pattern = hapticPattern("pr") as number[];
  pattern.push(1);
  assert.deepEqual(hapticPattern("pr"), [12, 40, 12, 40, 28]);
});

test("haptic does nothing when the Settings switch is off", () => {
  const { calls, nav } = recorder();
  assert.equal(haptic("ok", { enabled: false, nav }), false);
  assert.deepEqual(calls, []);
});

test("haptic is a silent no-op where vibrate is absent (iOS) and is never faked", () => {
  assert.equal(canVibrate({}), false);
  assert.equal(canVibrate(undefined), false);
  assert.equal(haptic("warn", { enabled: true, nav: {} }), false);
});

test("haptic reports a refused or throwing vibrate as not played", () => {
  assert.equal(haptic("light", { enabled: true, nav: recorder(false).nav }), false);
  const throwing = {
    vibrate() {
      throw new Error("blocked");
    },
  };
  assert.equal(haptic("light", { enabled: true, nav: throwing }), false);
});

test("the switch defaults ON and only an explicit false turns it off", () => {
  assert.equal(resolveHapticsEnabled(null), true);
  assert.equal(resolveHapticsEnabled({}), true);
  assert.equal(resolveHapticsEnabled({ haptics: null }), true);
  assert.equal(resolveHapticsEnabled({ haptics: true }), true);
  assert.equal(resolveHapticsEnabled({ haptics: false }), false);
});

test("tap targets resolve to the handoff haptic and data-haptic wins", () => {
  const byName = new Map(HAPTIC_TAP_TARGETS.map((entry) => [entry.selector, entry.haptic]));
  assert.equal(byName.get("[data-stepper-button]"), "light");
  assert.equal(byName.get("[data-more-row=\"skip\"]"), "medium");
  assert.equal(byName.get("[data-logger-primary]"), "ok");
  assert.equal(resolveHapticForTarget(fakeElement(["[data-stepper-button]"])), "light");
  assert.equal(resolveHapticForTarget(fakeElement(["[data-logger-primary]"])), "ok");
  assert.equal(resolveHapticForTarget(fakeElement([])), null);
  assert.equal(resolveHapticForTarget(null), null);
  assert.equal(resolveHapticForTarget(fakeElement(["[data-logger-primary]"], { "data-haptic": "medium" })), "medium");
  assert.equal(resolveHapticForTarget(fakeElement(["[data-logger-primary]"], { "data-haptic": "none" })), null);
});

test("every tap-target haptic is a real token name", () => {
  for (const entry of HAPTIC_TAP_TARGETS) {
    assert.equal(isHapticName(entry.haptic), true, entry.selector);
  }
  assert.equal(isHapticName("edge-glow"), false);
});
