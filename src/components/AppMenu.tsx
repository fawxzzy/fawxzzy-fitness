"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createAppMenu, MENU_ITEM_SELECTOR, type AppMenuController } from "@fawxzzy/app-kit/menu";
import type { CSSProperties, JSX, ReactNode, SVGProps } from "react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  APP_TAB_DESTINATIONS,
  isDevPath,
  resolveActiveTabHref,
  resolveAppMenuPath,
  resolveAppMenuVisibility,
} from "@/lib/app-tabs";
import { cn } from "@/lib/cn";

// The header drop-down main menu (docs/mobile-shell-contract.md "Header drop-down menu", DESIGN-CONTRACT.md 15.6).
// Behaviour and geometry come from the shared kit (`@fawxzzy/app-kit/menu`: createAppMenu + menu.css, the DOM port of
// Mazer "Menu A"); this file only supplies Fitness's rows and the route rule. WHERE the button shows is decided only
// by `resolveAppMenuVisibility` (src/lib/app-tabs.ts). The kit CSS is imported in the root layout and the Fitness
// values (176px panel, opaque panel, 62% keyline, row stagger) live in src/app/app-menu.css.

type MenuIcon = (props: SVGProps<SVGSVGElement>) => JSX.Element;

const MENU_ICONS: Record<string, MenuIcon> = {
  "/today": (props) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 8.25L12 3l9 5.25" />
      <path d="M5.25 9.75V21h13.5V9.75" />
    </svg>
  ),
  "/routines": (props) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M8 9h8" />
      <path d="M8 13h5" />
    </svg>
  ),
  "/history": (props) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4h4" />
      <path d="M12 8v4l2.5 1.5" />
    </svg>
  ),
  "/settings": (props) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.75v2.5" />
      <path d="M12 18.75v2.5" />
      <path d="M21.25 12h-2.5" />
      <path d="M5.25 12h-2.5" />
      <path d="m18.54 5.46-1.77 1.77" />
      <path d="m7.23 16.77-1.77 1.77" />
      <path d="m18.54 18.54-1.77-1.77" />
      <path d="m7.23 7.23-1.77-1.77" />
    </svg>
  ),
};

export type AppMenuItem = { href: string; label: string; icon: ReactNode };

const MENU_ITEMS: AppMenuItem[] = APP_TAB_DESTINATIONS.map((destination) => {
  const Icon = MENU_ICONS[destination.href];
  if (!Icon) {
    throw new Error(`AppMenu: no icon for ${destination.href}`);
  }
  return { href: destination.href, label: destination.label, icon: <Icon aria-hidden="true" className="fx-menu-icon" /> };
});

/** Taps this soon after an outside tap closed the menu are swallowed (the closing tap must not also activate). */
export const MENU_SWALLOW_WINDOW_MS = 500;

// --- Small external store: in-route editors that hide the menu, and the /dev preview path. ---

type MenuStoreState = { suppressors: number; previewPathname: string | null };

let storeState: MenuStoreState = { suppressors: 0, previewPathname: null };
const SERVER_STATE: MenuStoreState = { suppressors: 0, previewPathname: null };
const listeners = new Set<() => void>();

function setStoreState(next: MenuStoreState) {
  storeState = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppMenuStore() {
  return useSyncExternalStore(subscribe, () => storeState, () => SERVER_STATE);
}

/**
 * Hides the menu button (and the running pill) while `active` is true, for a screen that stays on its route but turns
 * into an editor (History session Edit with its Cancel / Save dock). The visibility rule itself stays in
 * `resolveAppMenuVisibility`.
 */
export function useHideAppMenu(active: boolean) {
  useEffect(() => {
    if (!active) return;
    setStoreState({ ...storeState, suppressors: storeState.suppressors + 1 });
    return () => {
      setStoreState({ ...storeState, suppressors: Math.max(0, storeState.suppressors - 1) });
    };
  }, [active]);
}

/** `/dev` fixtures only: show the menu exactly as the product route `pathname` would. Ignored outside `/dev`. */
export function AppMenuPreview({ pathname }: { pathname: string | null }) {
  useEffect(() => {
    if (!pathname) return;
    setStoreState({ ...storeState, previewPathname: pathname });
    return () => {
      if (storeState.previewPathname === pathname) {
        setStoreState({ ...storeState, previewPathname: null });
      }
    };
  }, [pathname]);
  return null;
}

// --- The generic control: items + current row in, the kit's menu behaviour out. No Fitness code inside. ---

export type AppMenuControlProps = {
  items: readonly AppMenuItem[];
  /** The `href` of the row that reads "you are here" (`aria-current="page"`), or null. */
  currentHref: string | null;
  /** Called with the row's href when a row is picked (the link itself navigates). */
  onNavigate?: (href: string) => void;
  className?: string;
};

export function AppMenuControl({ items, currentHref, onNavigate, className }: AppMenuControlProps) {
  const panelId = useId();
  const [toggle, setToggle] = useState<HTMLButtonElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const pathname = usePathname();

  // The panel is portalled to <body>: a header ancestor with a transform or its own stacking context could
  // otherwise trap `position: fixed` and clip the drop-down.
  useEffect(() => {
    setHost(document.body);
  }, []);

  const controllerRef = useRef<AppMenuController | null>(null);

  useEffect(() => {
    if (!toggle || !panel) return;
    const doc = toggle.ownerDocument;
    const inside = (target: EventTarget | null) => target instanceof Node && (toggle.contains(target) || panel.contains(target));

    // Registered BEFORE the kit's own listeners so it still sees the menu as open: an outside tap closes the menu on
    // pointerdown, and the click that follows the same tap must not reach what was under it.
    let swallowUntil = 0;
    const onPointerDown = (event: Event) => {
      if (controllerRef.current?.isOpen() && !inside(event.target)) {
        swallowUntil = Date.now() + MENU_SWALLOW_WINDOW_MS;
      }
    };
    const onClick = (event: Event) => {
      if (swallowUntil === 0 || inside(event.target)) return;
      const live = Date.now() < swallowUntil;
      swallowUntil = 0;
      if (live) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // Tab between the button and the first row. The kit's ring is [button, ...rows], but the panel is portalled to the
    // end of <body>, so the browser's own next stop after the button is the page content and the previous stop before
    // the first row is the page content too. Both edges of the button/row-0 seam are handled here, before the kit's
    // listener (registered after this one), and the kit never sees these two presses.
    const onTabKeyDown = (event: Event) => {
      const key = event as KeyboardEvent;
      if (key.key !== "Tab" || !controllerRef.current?.isOpen()) return;
      const rows = [...panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)];
      const first = rows[0];
      if (!first) return;
      const active = doc.activeElement;
      if (!key.shiftKey && active === toggle) {
        key.preventDefault();
        key.stopImmediatePropagation();
        first.focus();
      } else if (key.shiftKey && active === first) {
        key.preventDefault();
        key.stopImmediatePropagation();
        toggle.focus();
      }
    };
    doc.addEventListener("pointerdown", onPointerDown, true);
    doc.addEventListener("click", onClick, true);
    doc.addEventListener("keydown", onTabKeyDown, true);

    const controller = createAppMenu({ toggle, panel });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
      doc.removeEventListener("pointerdown", onPointerDown, true);
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("keydown", onTabKeyDown, true);
    };
  }, [controllerRef, panel, toggle]);

  // A route change (a pick, or browser Back while open) always closes the menu.
  useEffect(() => {
    controllerRef.current?.close({ returnFocus: false });
  }, [controllerRef, pathname]);

  const panelNode = (
    <nav
      ref={setPanel}
      id={panelId}
      aria-label="Main"
      aria-hidden="true"
      data-state="closed"
      data-app-menu-panel=""
      className="fx-menu-panel app-menu-panel"
    >
      {items.map((item, index) => (
        <Link
          key={item.href}
          href={item.href}
          prefetch={isDevPath(pathname) ? false : undefined}
          className="fx-menu-item app-menu-item"
          style={{ "--app-menu-row": index } as CSSProperties}
          aria-current={item.href === currentHref ? "page" : undefined}
          data-app-menu-item={item.href}
          onClick={() => onNavigate?.(item.href)}
        >
          {item.icon}
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      <button
        ref={setToggle}
        type="button"
        aria-label="Open menu"
        aria-haspopup="true"
        aria-expanded="false"
        aria-controls={panelId}
        data-state="closed"
        data-app-menu-toggle=""
        className={cn("fx-menu-toggle app-menu-toggle", className)}
      >
        <span className="fx-menu-bars" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </button>
      {host ? createPortal(panelNode, host) : null}
    </>
  );
}

// --- The Fitness menu: the four destinations, the current row from the route, the route-visibility rule. ---

export function AppMenu() {
  const pathname = usePathname();
  const { suppressors, previewPathname } = useAppMenuStore();
  const decisionPath = resolveAppMenuPath(pathname, previewPathname);
  const visible = resolveAppMenuVisibility({ pathname: decisionPath, suppressed: suppressors > 0 });

  if (!visible) {
    return null;
  }

  return <AppMenuControl items={MENU_ITEMS} currentHref={resolveActiveTabHref(decisionPath)} />;
}
