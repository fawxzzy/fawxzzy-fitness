"use client";

import type { ReactNode } from "react";
import { BOTTOM_ACTION_SHELL_CLASSNAME, BOTTOM_ACTION_SURFACE_OUTER_CLASSNAME } from "@/components/layout/CanonicalBottomActions";
import { ContentRail } from "@/components/layout/ContentRail";
import { MobileScreenScaffold } from "@/components/layout/MobileScreenScaffold";
import { AppShell } from "@/components/ui/app/AppShell";
import { ScreenScaffold } from "@/components/ui/app/ScreenScaffold";

/**
 * The shared frame for the start screen, the question screens and the checkpoint: the app shell with no top nav,
 * a floating header, an optional bottom dock and one centred content rail. Same shells as every other screen.
 */
/** A visible keyboard focus ring for the setup screens' own buttons (the docked buttons and the header back button have their own). */
export const FLOW_FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--ds-accent-text-rgb))]";

export function FlowFrame({ header, dock, children }: { header?: ReactNode; dock?: ReactNode; children: ReactNode }) {
  return (
    <AppShell topNavMode="none" className="h-[100dvh]" ambientPreset="editDay">
      <MobileScreenScaffold
        floatingHeader={header}
        bottomDock={
          dock ? (
            <div className={`${BOTTOM_ACTION_SURFACE_OUTER_CLASSNAME} pointer-events-auto`}>
              <div className={BOTTOM_ACTION_SHELL_CLASSNAME}>{dock}</div>
            </div>
          ) : undefined
        }
      >
        <ContentRail className="pb-6 pt-2">
          <ScreenScaffold recipe="editDay" className="mx-auto w-full max-w-[720px] space-y-3">
            {children}
          </ScreenScaffold>
        </ContentRail>
      </MobileScreenScaffold>
    </AppShell>
  );
}
