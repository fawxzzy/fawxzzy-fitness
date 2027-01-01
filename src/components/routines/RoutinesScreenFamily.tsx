import type { ComponentProps, ReactNode } from "react";
import { ExerciseCard } from "@/components/ExerciseCard";
import { RiseIn } from "@/components/ui/RiseIn";
import { SharedSectionShell } from "@/components/ui/app/SharedSectionShell";
import { appTokens } from "@/components/ui/app/tokens";
import { SubtitleText } from "@/components/ui/text-roles";
import { cn } from "@/lib/cn";

type RoutinesPageScaffoldProps = {
  children: ReactNode;
};

export function RoutinesPageScaffold({ children }: RoutinesPageScaffoldProps) {
  return <div className={appTokens.routinesOverviewPageStack}>{children}</div>;
}

export function RoutinesSectionCard({
  title,
  meta,
  action,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SharedSectionShell
      recipe="routinesOverview"
      label={title}
      context={meta}
      action={action}
      className={appTokens.routinesOverviewSectionStack}
      bodyClassName={appTokens.routinesOverviewSectionStack}
    >
      {children}
    </SharedSectionShell>
  );
}

export function RoutinesCardList({ children }: { children: ReactNode }) {
  return <ul className={cn(appTokens.dayListStack, "space-y-[0.375rem] sm:space-y-[0.375rem]")}>{children}</ul>;
}

/** One routine row. Pass `index` to have it rise in with the list (v6 PR 11); without it the row is a plain `<li>`. */
export function RoutinesListItem({ children, index }: { children: ReactNode; index?: number }) {
  return index === undefined ? <li>{children}</li> : <RiseIn index={index}>{children}</RiseIn>;
}

export function RoutinesListEmpty({ children }: { children: ReactNode }) {
  return <SubtitleText className={appTokens.routinesOverviewListEmpty}>{children}</SubtitleText>;
}

export function SharedDayListSection({
  children,
}: {
  children: ReactNode;
}) {
  return <div className={appTokens.dayListStack}>{children}</div>;
}

export function RoutinesListItemCard(props: ComponentProps<typeof ExerciseCard>) {
  return (
    <ExerciseCard
      {...props}
      className={cn(appTokens.routinesOverviewCardFlat, props.className)}
      variant={props.variant ?? "compact"}
    />
  );
}
