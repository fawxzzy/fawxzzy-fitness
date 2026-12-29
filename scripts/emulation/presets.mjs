/**
 * Device presets for scripts/emulation/run.mjs: ONE data file (the `devices` of docs/emulation-harness.json point here).
 * `category` is one of the seven emulation-harness categories; `engine` is the Playwright browser; `insets` are CSS
 * safe-area insets in px (a notch or home bar), emulated on Chromium through CDP `Emulation.setSafeAreaInsetsOverride`
 * so `env(safe-area-inset-*)` resolves (WebKit has no such override: documented limit, reported as a SKIP).
 * `colorScheme` is the OS preference the context reports. Fitness ships ONE dark theme (`color-scheme: dark` in
 * src/app/globals.css), so the `-light-os` preset proves the app stays dark when the OS asks for light.
 * `keyboard` is the height the soft keyboard takes from the layout viewport in the keyboard-open step.
 * Nothing here is a real device: it is an emulation of size, pixel ratio, touch, engine and standalone mode.
 */
export const PRESET_CATEGORIES = ['iphone-small', 'iphone-large', 'ipad', 'android', 'desktop', 'safari-webkit', 'standalone'];

const none = { top: 0, right: 0, bottom: 0, left: 0 };

export const PRESETS = [
  { id: 'iphone-se', category: 'iphone-small', engine: 'chromium', width: 375, height: 667, dpr: 2, touch: true, mobile: true, colorScheme: 'dark', keyboard: 260, insets: { top: 20, right: 0, bottom: 0, left: 0 } },
  { id: 'iphone-13-mini', category: 'iphone-small', engine: 'chromium', width: 375, height: 812, dpr: 3, touch: true, mobile: true, colorScheme: 'dark', keyboard: 336, insets: { top: 50, right: 0, bottom: 34, left: 0 } },
  { id: 'iphone-15', category: 'iphone-large', engine: 'chromium', width: 393, height: 852, dpr: 3, touch: true, mobile: true, colorScheme: 'dark', keyboard: 336, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'iphone-pro-max', category: 'iphone-large', engine: 'chromium', width: 430, height: 932, dpr: 3, touch: true, mobile: true, colorScheme: 'dark', keyboard: 346, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'iphone-15-light-os', category: 'iphone-large', engine: 'chromium', width: 393, height: 852, dpr: 3, touch: true, mobile: true, colorScheme: 'light', keyboard: 336, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'ipad-portrait', category: 'ipad', engine: 'chromium', width: 820, height: 1180, dpr: 2, touch: true, mobile: true, colorScheme: 'dark', keyboard: 400, insets: { top: 24, right: 0, bottom: 20, left: 0 } },
  { id: 'ipad-landscape', category: 'ipad', engine: 'chromium', width: 1180, height: 820, dpr: 2, touch: true, mobile: true, colorScheme: 'dark', keyboard: 380, insets: { top: 24, right: 0, bottom: 20, left: 0 } },
  { id: 'android-small', category: 'android', engine: 'chromium', width: 360, height: 800, dpr: 3, touch: true, mobile: true, colorScheme: 'dark', keyboard: 300, insets: { top: 24, right: 0, bottom: 0, left: 0 } },
  { id: 'android-large', category: 'android', engine: 'chromium', width: 412, height: 915, dpr: 2.625, touch: true, mobile: true, colorScheme: 'dark', keyboard: 320, insets: { top: 24, right: 0, bottom: 0, left: 0 } },
  { id: 'desktop-720', category: 'desktop', engine: 'chromium', width: 1280, height: 720, dpr: 1, touch: false, mobile: false, colorScheme: 'dark', keyboard: 0, insets: none },
  { id: 'desktop-900', category: 'desktop', engine: 'chromium', width: 1440, height: 900, dpr: 1, touch: false, mobile: false, colorScheme: 'dark', keyboard: 0, insets: none },
  { id: 'iphone-15-webkit', category: 'safari-webkit', engine: 'webkit', width: 393, height: 852, dpr: 3, touch: true, mobile: true, colorScheme: 'dark', keyboard: 336, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'desktop-webkit', category: 'safari-webkit', engine: 'webkit', width: 1280, height: 720, dpr: 1, touch: false, mobile: false, colorScheme: 'dark', keyboard: 0, insets: none },
  { id: 'iphone-15-standalone', category: 'standalone', engine: 'chromium', width: 393, height: 852, dpr: 3, touch: true, mobile: true, standalone: true, colorScheme: 'dark', keyboard: 336, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'android-standalone', category: 'standalone', engine: 'chromium', width: 412, height: 915, dpr: 2.625, touch: true, mobile: true, standalone: true, colorScheme: 'dark', keyboard: 320, insets: { top: 24, right: 0, bottom: 0, left: 0 } }
];

/** The default `--preset` (one per category plus the light-OS check, fast): `all` runs every row. */
export const DEFAULT_PRESET_IDS = ['iphone-se', 'iphone-15', 'iphone-15-light-os', 'ipad-portrait', 'android-small', 'desktop-720', 'iphone-15-webkit', 'iphone-15-standalone'];

export const findPreset = (id) => PRESETS.find((p) => p.id === id) ?? null;
