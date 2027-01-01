import type { Metadata } from "next";
import { StartScreen } from "@/features/curated-onboarding/components/StartScreen";

export const metadata: Metadata = { title: "Build your plan" };

/** Where Start goes: sign in on account.fawxzzy.com, then land on the first question of the setup. */
const WELCOME_START_HREF = "/login?returnTo=%2Fcurated-onboarding";

/**
 * The public start screen (v6). A new visitor sees the promise, the three steps and one Start button; Start signs
 * them in and opens the setup. The app's own entry routing is not changed by this page.
 */
export default function WelcomePage() {
  return <StartScreen startHref={WELCOME_START_HREF} sampleHref={null} />;
}
