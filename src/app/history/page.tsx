import { HistoryLoadErrorState } from "@/components/history/HistoryLoadErrorState";
import { isNotFoundError, isRedirectError } from "@/lib/next-navigation-errors";
import { cookies } from "next/headers";
import { HistoryRouteScaffold } from "@/components/history/HistoryRouteScaffold";
import { LoadingDiagnosticsClientBridge } from "@/components/shared/LoadingDiagnosticsClientBridge";
import { HistoryOfflineBridge } from "./HistoryOfflineBridge";
import { HistoryOfflineShell } from "./HistoryOfflineShell";
import { OfflineSyncBadge } from "@/components/OfflineSyncBadge";
import { requireUser } from "@/lib/auth";
import {
  getHistoryPreviewSessionsPageData,
} from "@/lib/history-preview-fixtures";
import { isHistoryPreviewActiveForRequest } from "@/lib/history-preview.server";
import {
  type HistorySessionsPageData,
  loadHistorySessionsPageData,
  resolveHistorySessionsRouteState,
  type HistorySearchParams,
} from "@/lib/history-sessions-page-loader";
import { LoadingDiagnosticsCollector } from "@/lib/loading-diagnostics";
import { HISTORY_CACHE_SCHEMA_VERSION, type HistoryCacheSnapshot } from "@/lib/offline/history-cache";
import { QA_LLEL_VISIBILITY_COOKIE, resolveQaLlelVisibilityOverride } from "@/lib/qa-data-visibility";
import { supabaseServer } from "@/lib/supabase/server";
import { HistorySessionsClient } from "./HistorySessionsClient";
import { HistoryOverviewV6 } from "@/components/history/HistoryOverviewV6";
import { buildHistoryOverviewV6, type HistoryOverviewV6 as HistoryOverviewData } from "@/lib/history-overview-v6";
import { loadHistoryOverviewSessions } from "@/lib/history-overview-v6-loader";

export const dynamic = "force-dynamic";

function getSingleSearchParam(value: string | string[] | null | undefined) {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }

  return typeof value === "string" ? value : undefined;
}

function getHistoryDaySearchParam(value: string | string[] | null | undefined) {
  const dayValue = getSingleSearchParam(value)?.trim();
  return dayValue && /^\d{4}-\d{2}-\d{2}$/.test(dayValue) ? dayValue : undefined;
}

export default async function HistoryPage(
  props: {
    searchParams?: Promise<HistorySearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const diagnostics = new LoadingDiagnosticsCollector("/history");
  const viewParam = getSingleSearchParam(searchParams?.view);
  const initialViewMode = viewParam === "detailed" ? "detailed" : "compact";
  const initialFiltersOpen = getSingleSearchParam(searchParams?.filters) === "open";
  const initialQuery = getSingleSearchParam(searchParams?.q) ?? "";
  const initialSelectedDayKey = getHistoryDaySearchParam(searchParams?.day) ?? null;
  const initialSelectedTags = (getSingleSearchParam(searchParams?.tags) ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const forceOfflineSnapshot = process.env.NODE_ENV !== "production" && getSingleSearchParam(searchParams?.offlineSnapshot) === "1";

  try {
    const user = await requireUser({
      gate: "history.auth.session",
      route: "/history",
      blockingReason: "Waiting for authenticated session before loading history.",
      timeoutMs: 5000,
      collector: diagnostics,
    });
    const state = await resolveHistorySessionsRouteState({
      fallback: {
        subtitle: "Workout history unavailable",
        errorTitle: "Could not load your workouts right now.",
        errorCaption: "Please try again in a moment.",
      },
      load: async () => {
        if (await isHistoryPreviewActiveForRequest()) {
          return getHistoryPreviewSessionsPageData({
            selected: searchParams?.selected,
          });
        }

        return diagnostics.measure<HistorySessionsPageData>("history.sessions.fetch", async () => loadHistorySessionsPageData({
          supabase: await supabaseServer(),
          userId: user.id,
          searchParams,
          showQaLlelDataOverride: resolveQaLlelVisibilityOverride(
            (await cookies()).get(QA_LLEL_VISIBILITY_COOKIE)?.value,
          ),
        }), {
          blockingReason: "Waiting for history sessions page data.",
          metadata: {
            userId: user.id,
          },
          timeoutMs: 7000,
        });
      },
      shouldPassthroughError: (error) => isRedirectError(error) || isNotFoundError(error),
      onError: (error) => {
        console.error("[history/sessions] failed to load", error);
      },
    });

    if (state.kind === "fallback") {
      return (
        <HistoryRouteScaffold
          mode="overview"
          activeTab="sessions"
          headerStatus={<OfflineSyncBadge userId={user.id} variant="header" label="Offline" />}
        >
          <LoadingDiagnosticsClientBridge entries={diagnostics.snapshot()} />
          <HistoryOfflineShell userId={user.id} />
        </HistoryRouteScaffold>
      );
    }

    // v6 History overview: a bounded second read. Any failure just hides the block; the workout list below still renders.
    const overviewNow = new Date().toISOString();
    let overview: HistoryOverviewData | null = null;
    if (!(await isHistoryPreviewActiveForRequest())) {
      const overviewSessions = await loadHistoryOverviewSessions({ supabase: await supabaseServer(), userId: user.id, now: overviewNow });
      overview = overviewSessions
        ? buildHistoryOverviewV6({ sessions: overviewSessions, now: overviewNow, timeZone: state.data.weeklyProgress.timezone || "America/New_York" })
        : null;
    }

    const historySnapshot: HistoryCacheSnapshot = {
      schemaVersion: HISTORY_CACHE_SCHEMA_VERSION,
      userId: user.id,
      capturedAt: new Date().toISOString(),
      sessionItems: state.data.sessionItems,
      activeRoutineTitle: state.data.activeRoutineTitle,
      scopeSummary: state.data.scopeSummary,
      weeklyProgress: state.data.weeklyProgress,
      weeklyProgressByWeek: state.data.weeklyProgressByWeek,
    };

    if (forceOfflineSnapshot) {
      return (
        <HistoryRouteScaffold
          mode="overview"
          activeTab="sessions"
          headerStatus={<OfflineSyncBadge userId={user.id} variant="header" label="Offline" />}
        >
          <LoadingDiagnosticsClientBridge entries={diagnostics.snapshot()} />
          <HistoryOfflineShell userId={user.id} initialSnapshot={historySnapshot} />
        </HistoryRouteScaffold>
      );
    }

    return (
      <HistoryRouteScaffold
        mode="overview"
        activeTab="sessions"
      >
        <LoadingDiagnosticsClientBridge entries={diagnostics.snapshot()} />
        {overview ? <HistoryOverviewV6 overview={overview} /> : null}
        <HistorySessionsClient
          sessions={state.data.sessionItems}
          filterOptions={state.data.filterOptions}
          currentRoutineSessions={state.data.currentRoutineSessionItems}
          currentCycleSessions={state.data.currentCycleSessionItems}
          plannedSkippedDayKeys={state.data.plannedSkippedDayKeys}
          currentRoutinePlannedSkippedDayKeys={state.data.currentRoutinePlannedSkippedDayKeys}
          currentCyclePlannedSkippedDayKeys={state.data.currentCyclePlannedSkippedDayKeys}
          activeRoutineTitle={state.data.activeRoutineTitle}
          scopeSummary={state.data.scopeSummary}
          currentRoutineScopeSummary={state.data.currentRoutineScopeSummary}
          currentCycleScopeSummary={state.data.currentCycleScopeSummary}
          weeklyProgress={state.data.weeklyProgress}
          currentRoutineWeeklyProgress={state.data.currentRoutineWeeklyProgress}
          currentCycleWeeklyProgress={state.data.currentCycleWeeklyProgress}
          weeklyProgressByWeek={state.data.weeklyProgressByWeek}
          currentRoutineWeeklyProgressByWeek={state.data.currentRoutineWeeklyProgressByWeek}
          currentCycleWeeklyProgressByWeek={state.data.currentCycleWeeklyProgressByWeek}
          selectedSessionId={state.data.selectedSessionId}
          initialViewMode={initialViewMode}
          initialFiltersOpen={initialFiltersOpen}
          initialSelectedDayKey={initialSelectedDayKey}
          initialQuery={initialQuery}
          initialSelectedTags={initialSelectedTags}
        />
        <HistoryOfflineBridge snapshot={historySnapshot} />
      </HistoryRouteScaffold>
    );
  } catch (error) {
    if (isRedirectError(error) || isNotFoundError(error)) {
      throw error;
    }

    console.error("[history/sessions] unexpected render failure", error);

    return (
      <HistoryRouteScaffold
        mode="overview"
        activeTab="sessions"
      >
        <LoadingDiagnosticsClientBridge entries={diagnostics.snapshot()} />
        <HistoryLoadErrorState title="Could not load workouts" />
      </HistoryRouteScaffold>
    );
  }
}
