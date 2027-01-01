"use client";

import { useEffect, useState } from "react";
import { CardHeader, CardMeta, CardSurface } from "@/components/ui/card-system";
import { loadCuratedShortPathUsed } from "@/features/curated-onboarding/storage.ts";

/** Where the row goes: the setup, opened on the first question that was skipped on the short path. */
export const ANSWER_REST_OF_QUESTIONS_HREF = "/curated-onboarding?rest=1";

/**
 * Settings row for people who built their plan on the short question path. The depth lives in the saved setup on this
 * device, so the row appears after the page loads and stays hidden for everyone who answered everything.
 * `initiallyUsed` lets fixtures show it without a saved setup.
 */
export function AnswerRestOfQuestionsRow({ userId, initiallyUsed = false }: { userId: string; initiallyUsed?: boolean }) {
  const [used, setUsed] = useState(initiallyUsed);
  useEffect(() => {
    if (initiallyUsed) return;
    setUsed(loadCuratedShortPathUsed(userId));
  }, [initiallyUsed, userId]);

  if (!used) return null;
  return (
    <CardSurface tone="neutral" data-settings-answer-rest="true">
      <CardHeader
        title="Answer the rest of the questions"
        meta={<CardMeta items={["Style, schedule, lifts and food, to fine tune your plan"]} />}
        headingLevel={2}
        interaction={{ kind: "link", href: ANSWER_REST_OF_QUESTIONS_HREF }}
      />
    </CardSurface>
  );
}
