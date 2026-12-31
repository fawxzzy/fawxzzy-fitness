import { ContentRail } from "@/components/layout/ContentRail";
import { BodyMapGallery } from "@/app/dev/body-map/BodyMapGallery";
import { assertDevPageAvailable } from "@/lib/dev-route-guard-page";

// Fixture route for the shared BodyMap (emulation harness state `dev:body-map`): every state on one page, plus a
// selectable demo with the flip button. Renders from in-repo data only; in production /dev answers 404.
export default async function DevBodyMapPage() {
  await assertDevPageAvailable();

  return (
    <main className="app-page-scroll min-h-[100dvh] bg-[rgb(var(--bg))] pb-12 pt-[calc(max(var(--app-safe-top),var(--vv-top,0px))+0.75rem)]">
      <ContentRail className="flex flex-col gap-4">
        <BodyMapGallery />
      </ContentRail>
    </main>
  );
}
