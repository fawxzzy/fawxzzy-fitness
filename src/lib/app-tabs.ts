// Pure rules for the header drop-down main menu (docs/mobile-shell-contract.md "Header drop-down menu",
// DESIGN-CONTRACT.md 15.6). No React here: the destinations, the current row, WHERE the menu button shows and where
// the "workout running" pill shows are unit tested on their own (src/lib/app-tabs.test.ts). `AppMenu` and
// `WorkoutRunningPill` only render what these functions decide. (The file keeps its name: it replaced the bottom tab
// bar's rules in v6 and the four destinations are the same.)

export type AppTabDestination = {
  href: string;
  label: string;
};

// The four destinations, in menu order. Nothing in the menu leaves the app.
export const APP_TAB_DESTINATIONS: readonly AppTabDestination[] = [
  { href: "/today", label: "Today" },
  { href: "/routines", label: "Routines" },
  { href: "/history", label: "History" },
  { href: "/settings", label: "Settings" },
] as const;

// `/account` is a pushed detail screen of Settings, so the Settings tab stays highlighted there.
export const SETTINGS_ALIASES = ["/account"] as const;

function matchesPrefix(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Path without query, hash or trailing slash ("/today/?x=1" -> "/today"); "" for nothing. */
export function normalizeAppPath(pathname: string | null | undefined): string {
  if (!pathname) return "";
  const bare = pathname.split(/[?#]/u)[0] ?? "";
  if (bare === "/") return "/";
  return bare.replace(/\/+$/u, "");
}

/** The row that should read as "you are here" (aria-current), or null on a screen that belongs to none of the four. */
export function resolveActiveTabHref(
  pathname: string | null | undefined,
  destinations: readonly AppTabDestination[] = APP_TAB_DESTINATIONS,
): string | null {
  const path = normalizeAppPath(pathname);
  if (!path) return null;

  for (const destination of destinations) {
    if (matchesPrefix(path, destination.href)) {
      return destination.href;
    }
  }

  if (SETTINGS_ALIASES.some((alias) => matchesPrefix(path, alias))) {
    return destinations.some((destination) => destination.href === "/settings") ? "/settings" : null;
  }

  return null;
}

/**
 * What kind of screen a route is, for the menu:
 * - "tab": one of the four roots.
 * - "child": a read-only screen pushed from a root (routine home, Days library, a History sub-view or session,
 *   Account). The menu button stays so the user can always jump section.
 * - "workout": the live workout (`/session/*`). It owns the whole screen: no menu button, a Pause pill instead.
 * - "flow": an editor, form or picker with its own bottom dock (create / edit routine, edit day, add exercise,
 *   new day). Leaving it by the menu would drop unsaved input, so there is no menu button.
 * - "outside": everything else, signed out or full screen: auth, entry, install, onboarding, legal pages, the
 *   offline page, `/dev/*` and unknown routes. Unknown routes fail closed (no menu button).
 */
export type AppRouteKind = "tab" | "child" | "workout" | "flow" | "outside";

const TAB_ROOTS = new Set(APP_TAB_DESTINATIONS.map((destination) => destination.href));
const ROUTINE_FLOW_CHILDREN = new Set(["new"]);
const ROUTINE_HOME_FLOW_SEGMENTS = new Set(["edit", "new-day", "new-workout-plan", "days"]);

export function classifyAppRoute(pathname: string | null | undefined): AppRouteKind {
  const path = normalizeAppPath(pathname);
  if (!path) return "outside";
  if (TAB_ROOTS.has(path)) return "tab";

  const segments = path.split("/").filter(Boolean);
  const [section, child, grandchild] = segments;

  if (section === "session") return "workout";

  if (section === "account" && segments.length === 1) return "child";

  if (section === "history" && segments.length === 2) {
    // /history/exercises, /history/progression and /history/<sessionId> are all read views.
    return "child";
  }

  if (section === "routines" && child) {
    if (segments.length === 2) {
      return ROUTINE_FLOW_CHILDREN.has(child) ? "flow" : "child";
    }
    if (grandchild && ROUTINE_HOME_FLOW_SEGMENTS.has(grandchild)) {
      return "flow";
    }
  }

  return "outside";
}

export type AppMenuVisibilityInput = {
  pathname: string | null | undefined;
  /**
   * A screen that stays on its route but switches into an editor (History session "Edit": Cancel / Save dock)
   * hides the menu button while it edits, the same as a flow route.
   */
  suppressed?: boolean;
};

/** THE menu-button rule: shown on tab roots and their read-only children, hidden everywhere else. */
export function resolveAppMenuVisibility({ pathname, suppressed = false }: AppMenuVisibilityInput): boolean {
  if (suppressed) return false;
  const kind = classifyAppRoute(pathname);
  return kind === "tab" || kind === "child";
}

export type WorkoutRunningPillInput = AppMenuVisibilityInput & {
  /** A workout is open on this device (`readActiveSessionHint`, src/lib/session-state-sync.ts). */
  hasActiveSession: boolean;
};

/**
 * The bottom "workout running" pill: on the main screens (the menu's own rule) while a workout is open, except on
 * Today itself, which already shows its own "Resume workout" button.
 */
export function resolveWorkoutRunningPillVisibility({ pathname, suppressed = false, hasActiveSession }: WorkoutRunningPillInput): boolean {
  if (!hasActiveSession) return false;
  if (normalizeAppPath(pathname) === "/today") return false;
  return resolveAppMenuVisibility({ pathname, suppressed });
}

/** `/dev/*` routes never show the real menu unless a fixture asks for a preview (see `resolveAppMenuPath`). */
export function isDevPath(pathname: string | null | undefined): boolean {
  const path = normalizeAppPath(pathname);
  return path === "/dev" || path.startsWith("/dev/");
}

/**
 * The path the menu decides on. A `/dev` fixture can stand in for a product route (the mobile-regression screens
 * preview the menu exactly as its product route would show it); a preview never applies outside `/dev`.
 */
export function resolveAppMenuPath(pathname: string | null | undefined, previewPathname: string | null | undefined): string {
  const path = normalizeAppPath(pathname);
  if (previewPathname && isDevPath(path)) {
    return normalizeAppPath(previewPathname);
  }
  return path;
}
