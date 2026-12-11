import type { Metadata } from "next";
import { assertDevPageAvailable } from "@/lib/dev-route-guard-page";
import { EditDayTimerFixture } from "@/app/dev/edit-day-timer/EditDayTimerFixture";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

/**
 * Dev-only fixture of the edit-day exercise list with the Exercise Timer setup in each card's More options
 * (2026-12-11 timer follow-up). The real `EditableRoutineDayExerciseList` with fake actions: `?save=fail` makes every
 * save fail so the toast path can be seen. Static fixture data only: no Supabase client, no session. Availability is
 * the shared dev-route guard (see `src/lib/dev-route-guard.ts`); the first statement repeats it because a layout alone
 * cannot stop its page.
 */
export default async function DevEditDayTimerPage(
  props: {
    searchParams?: Promise<Record<string, string | string[] | undefined>>;
  }
) {
  await assertDevPageAvailable();
  const searchParams = await props.searchParams;
  const save = searchParams?.save;
  return <EditDayTimerFixture failSaves={(Array.isArray(save) ? save[0] : save) === "fail"} />;
}
