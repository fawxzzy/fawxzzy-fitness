"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ScreenTransition } from "@/components/ui/ScreenTransition";
import { getScreenDepth, getTransitionKind } from "@/lib/screen-depth";

// The depth of the screen the person was on, kept between navigations in this tab. It is only written in an effect, so
// the server (and the first screen of a visit) reads null and renders in place with no animation.
let lastScreenDepth: number | null = null;

export default function RootTemplate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const depth = getScreenDepth(pathname);

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      <ScreenTransition
        key={pathname}
        kind={getTransitionKind(lastScreenDepth, depth)}
        className="absolute inset-0 flex min-h-0 flex-col"
        onEntered={() => {
          lastScreenDepth = depth;
        }}
      >
        {children}
      </ScreenTransition>
    </div>
  );
}
