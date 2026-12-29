import { tabHeaderWithSubtitleReserve } from "@/components/ui/app/headerTokens";

/**
 * The slot the Today day picker portals its "Today" header into once it has hydrated (its subtitle follows the selected
 * day). It reserves the header's height up front: an empty slot is 0px, so on a slow phone the content painted first and
 * the header then pushed it down by 76px (measured CLS 0.101 on the CI emulation run, 2026-12-29).
 */
export function TodayFloatingHeaderSlot() {
  return <div id="today-floating-header-slot" data-today-floating-header-slot="true" className={tabHeaderWithSubtitleReserve} />;
}
