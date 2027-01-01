import { mergeAppBootPreferences, resolveAppBootPreferences } from "@/lib/app-boot-preferences";
import { dsHaptics, type DsHapticName } from "@/styles/tokens";

/**
 * Haptic feedback (v6 PR 11, handoff section 1).
 *
 * `haptic(name)` calls `navigator.vibrate` with the pattern from `dsHaptics` (src/styles/tokens.ts) and does nothing
 * anywhere else: iOS Safari has no `vibrate`, so it stays silent there and is never faked (no sound, no visual stand-in,
 * no edge glow; the preview's glow only existed to show haptics on a desktop). The Settings switch "Haptic feedback"
 * (default ON) lives in the boot preferences next to the theme, so it is read before the first paint and survives a
 * sign-out on the same device.
 *
 * Haptics are not visual motion, so `prefers-reduced-motion` does not silence them; their own switch does.
 */
export const HAPTICS_CHANGE_EVENT = "fitness:haptics-change";

type VibrateNavigator = { vibrate?: (pattern: number | number[]) => boolean };

/** ON unless the person switched it off (an absent value is ON: the default). */
export function resolveHapticsEnabled(preferences: { haptics?: boolean | null } | null | undefined): boolean {
  return preferences?.haptics !== false;
}

export function readHapticsEnabled(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  try {
    return resolveHapticsEnabled(resolveAppBootPreferences({ cookieString: typeof document === "undefined" ? null : document.cookie }));
  } catch {
    return true;
  }
}

/** Stores the switch and tells open screens (the Settings switch and any listener) in this tab. */
export function writeHapticsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  mergeAppBootPreferences({ haptics: enabled });
  window.dispatchEvent(new CustomEvent(HAPTICS_CHANGE_EVENT));
}

/** True when this browser can vibrate (Android Chrome, most desktop Chromium). False on iOS Safari and in WebKit. */
export function canVibrate(nav: VibrateNavigator | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  return typeof nav?.vibrate === "function";
}

/** The pattern for a haptic name, in the form `navigator.vibrate` takes (a number or a fresh array). */
export function hapticPattern(name: DsHapticName): number | number[] {
  const pattern = dsHaptics[name];
  return typeof pattern === "number" ? pattern : [...pattern];
}

/**
 * Plays one haptic. Returns true only when the browser was asked to vibrate: false when the switch is off, when there is
 * no `vibrate` (iOS), or when the browser refused (it may, before the first tap on the page).
 */
export function haptic(
  name: DsHapticName,
  options: { enabled?: boolean; nav?: VibrateNavigator } = {},
): boolean {
  const nav = options.nav ?? (typeof navigator === "undefined" ? undefined : navigator);
  const enabled = options.enabled ?? readHapticsEnabled();
  if (!enabled || !nav || typeof nav.vibrate !== "function") {
    return false;
  }
  try {
    return nav.vibrate(hapticPattern(name)) !== false;
  } catch {
    return false;
  }
}

export function isHapticName(value: unknown): value is DsHapticName {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(dsHaptics, value);
}

/**
 * Which controls buzz on tap, in ONE place (handoff: light for steppers, ratings, choices, menu, week strip, jump; medium
 * for start, finish, skip; ok for log set, save, accept). The first matching selector wins, so the most specific goes first.
 * A control with no stable hook opts in or out with `data-haptic="<name>"` (`data-haptic="none"` opts out), which beats
 * this list. Moments that are not a tap (a set that failed to save, rest ending, a new best) call `haptic()` directly.
 */
export const HAPTIC_TAP_TARGETS: ReadonlyArray<{ selector: string; haptic: DsHapticName }> = [
  { selector: "[data-stepper-button]", haptic: "light" },
  { selector: "[data-set-feel-option], [data-set-flag-option], [data-set-flag-toggle]", haptic: "light" },
  { selector: "[data-app-menu-item], [data-app-menu-toggle]", haptic: "light" },
  { selector: "[data-today-week-day]", haptic: "light" },
  { selector: "[data-flow-screen=\"question\"] [role=\"radio\"], [data-flow-screen=\"question\"] [role=\"checkbox\"], [data-flow-screen=\"question\"] [aria-pressed]", haptic: "light" },
  { selector: "[data-more-row=\"skip\"]", haptic: "medium" },
  { selector: "[data-logger-primary]", haptic: "ok" },
  { selector: "[data-done-save]", haptic: "ok" },
];

/** The haptic a tap on `target` should play, or null for none. Pure: takes the element, reads only attributes. */
export function resolveHapticForTarget(target: Element | null): DsHapticName | null {
  if (!target) {
    return null;
  }
  const marked = target.closest("[data-haptic]");
  if (marked) {
    const value = marked.getAttribute("data-haptic");
    return isHapticName(value) ? value : null;
  }
  for (const entry of HAPTIC_TAP_TARGETS) {
    if (target.closest(entry.selector)) {
      return entry.haptic;
    }
  }
  return null;
}
