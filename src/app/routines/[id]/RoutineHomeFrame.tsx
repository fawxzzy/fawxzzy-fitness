import type { ReactNode } from "react";
import { ContentRail } from "@/components/layout/ContentRail";
import { ScrollScreenWithBottomActions } from "@/components/layout/ScrollScreenWithBottomActions";
import { MainTabScreen } from "@/components/ui/app/MainTabScreen";
import { ScreenHeader } from "@/components/ui/app/ScreenHeader";
import { ScreenHeaderBackButton } from "@/components/ui/app/ScreenHeaderBackButton";
import { Chip } from "@/components/ui/Chip";

// The routine home screen frame: a detail screen pushed from Routines (Back 44, one-line title, at most one trailing
// chip, then the menu button; a read-only child, so the menu button stays). Shared by the route and by its
// `/dev/detail-screens?screen=routine-home` fixture, which the emulation harness measures (header numbers on a detail screen).
export function RoutineHomeFrame({ title, isActiveRoutine, children }: { title: string; isActiveRoutine: boolean; children: ReactNode }) {
  return (
    <MainTabScreen topNavMode="none" ambientPreset="viewDay">
      <ScrollScreenWithBottomActions
        floatingHeader={(
          <ScreenHeader
            kind="detail"
            title={title}
            back={<ScreenHeaderBackButton href="/routines" label="Back to routines" historyBehavior="history-first" />}
            trailing={isActiveRoutine ? <Chip tone="success">Active</Chip> : null}
          />
        )}
      >
        <ContentRail className="space-y-3">{children}</ContentRail>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}
