import type { AmbientPreset } from "@/lib/ambient/tuning";

const LOCAL_CHROME_PATH_PREFIX = "/dev/mobile-regression";

function isExerciseChooserPath(pathname: string | null) {
  if (!pathname) return false;
  return pathname.startsWith("/session/") && pathname.includes("/add-exercise")
    || (pathname.startsWith("/routines/") && pathname.includes("/edit/day/") && pathname.includes("/add-exercise"));
}

function isBareSessionPath(pathname: string | null) {
  if (!pathname) return false;
  return /^\/session\/[^/]+$/.test(pathname);
}

export function resolveAmbientPresetForPathname(pathname: string | null): AmbientPreset | null {
  if (pathname?.startsWith(LOCAL_CHROME_PATH_PREFIX)) {
    return null;
  }

  if (!pathname || pathname === "/" || pathname.startsWith("/entry")) {
    return "modal";
  }

  if (
    pathname.startsWith("/install")
    || pathname.startsWith("/welcome")
    || pathname.startsWith("/login")
    || pathname.startsWith("/signup")
    || pathname.startsWith("/forgot-password")
    || pathname.startsWith("/reset-password")
    || pathname.startsWith("/auth")
  ) {
    return "modal";
  }

  if (pathname.startsWith("/curated-onboarding")) {
    return "today";
  }

  if (pathname.startsWith("/today")) {
    return "today";
  }

  if (pathname.startsWith("/history")) {
    return "history";
  }

  if (pathname.startsWith("/settings")) {
    return "today";
  }

  if (isBareSessionPath(pathname)) {
    return "today";
  }

  if (pathname.startsWith("/session/")) {
    return "logSet";
  }

  if (pathname.startsWith("/routines/") && pathname.includes("/edit/day/")) {
    return pathname.includes("/add-exercise") ? "logSet" : "editDay";
  }

  if (pathname.startsWith("/routines")) {
    return "viewDay";
  }

  return "viewDay";
}

export function shouldRenderLocalAppChrome(pathname: string | null) {
  return Boolean(pathname?.startsWith(LOCAL_CHROME_PATH_PREFIX));
}

export function shouldRenderPersistentEdgeFrame(pathname: string | null) {
  return !isExerciseChooserPath(pathname);
}
