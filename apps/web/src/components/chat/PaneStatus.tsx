import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { parseThreadKey } from "@t3tools/client-runtime/state/entities";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { useGT } from "gt-react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  CircleXIcon,
} from "lucide-react";
import { createContext, use, useState, useSyncExternalStore } from "react";
import { useChatSplitStore } from "../../chatSplitStore";
import { getDocumentActivity, subscribeDocumentActivity } from "../../lib/documentActivity";
import { cn } from "../../lib/utils";
import { useThreadShell } from "../../state/entities";
import { useUiStateStore } from "../../uiStateStore";
import { resolveBackgroundThreadRunStatus } from "../backgroundThreadAnnouncement";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const PaneContext = createContext<{
  id: string;
  zoom: number;
  threadKey: string | null;
  active: boolean;
  activityTarget: HTMLDivElement | null;
  setActivityTarget: (node: HTMLDivElement | null) => void;
  meter: HTMLSpanElement | null;
  setMeter: (node: HTMLSpanElement | null) => void;
} | null>(null);

type PaneActivity = {
  status: "idle" | "working" | "needs-user" | "done" | "error";
  event?: string | undefined;
  since?: number;
};

function usePaneActivity(key: string | null): PaneActivity | null {
  const ref = key ? parseThreadKey(key) : null;
  const thread = useThreadShell(ref);
  const localVisit = useUiStateStore((state) =>
    ref ? state.threadLastVisitedAtById[scopedThreadKey(ref)] : undefined,
  );
  return paneActivity(thread, localVisit);
}

export function paneActivity(
  thread: EnvironmentThreadShell | null,
  localVisit: string | undefined,
): PaneActivity | null {
  if (!thread || thread.deletedAt || thread.archivedAt) return null;
  const status = resolveThreadListStatus(thread);
  if (status === "approval" || status === "input" || status === "request") {
    const request = thread.source.pendingRuntimeRequest;
    return {
      status: "needs-user",
      event: request?.id ?? status,
      since:
        request?.createdAt.epochMilliseconds ??
        Date.parse(thread.pendingUserInputAt ?? thread.updatedAt),
    };
  }
  if (
    status === "working" ||
    status === "preparing" ||
    status === "waiting" ||
    status === "connecting" ||
    status === "reconnecting"
  )
    return { status: "working" };
  const outcome = resolveBackgroundThreadRunStatus(thread);
  if (status === "failed" || status === "limited" || status === "offline" || outcome === "failed")
    return { status: "error" };
  const completed = thread.latestRun?.completedAt;
  if (outcome === "completed" && completed) {
    const visit = thread.lastVisitedAt === undefined ? localVisit : thread.lastVisitedAt;
    return {
      status: !visit || Date.parse(completed) > Date.parse(visit) ? "done" : "idle",
      event: thread.latestRun?.runId,
    };
  }
  return { status: "idle" };
}

const indicators = {
  working: [CircleDotIcon, "text-info-foreground"],
  "needs-user": [CircleAlertIcon, "text-warning-foreground"],
  done: [CircleCheckIcon, "text-success-foreground"],
  error: [CircleXIcon, "text-error-foreground"],
  idle: [CircleIcon, "text-muted-foreground"],
} as const;

export function PaneIndicator({
  threadKey,
  number,
}: {
  threadKey: string | null;
  number?: number;
}) {
  const gt = useGT();
  const status = usePaneActivity(threadKey)?.status ?? "idle";
  const [Icon, color] = indicators[status];
  const label = {
    working: gt`Working`,
    "needs-user": gt`Input or approval needed`,
    done: gt`Thread completed`,
    error: gt`Thread failed`,
    idle: gt`Idle`,
  }[status];
  const title = number ? gt`Chat pane ${{ number }} · ${{ status: label }}` : label;
  return (
    <SharedTooltipTrigger
      label={title}
      side="bottom"
      render={
        <span
          role="img"
          aria-label={title}
          className={cn(
            "inline-flex shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]",
            color,
            number && "h-4 rounded bg-current/10 px-1 text-3xs font-medium tabular-nums",
          )}
        >
          <Icon aria-hidden className={number ? "size-3" : "size-3.5"} strokeWidth={2.5} />
          {number}
        </span>
      }
    />
  );
}

export function PaneHeaderStatus() {
  const pane = use(PaneContext);
  const gt = useGT();
  if (!pane) return null;
  return (
    <>
      <PaneIndicator threadKey={pane.threadKey} />
      <span ref={pane.setMeter} className="flex shrink-0 empty:hidden" />
      {pane.zoom !== 100 && (
        <Button
          size="xs"
          variant="outline"
          className="shrink-0 [-webkit-app-region:no-drag]"
          aria-label={gt`Reset pane zoom`}
          onClick={() => useChatSplitStore.getState().setZoom(pane.id, 100)}
        >
          {pane.zoom}%
        </Button>
      )}
    </>
  );
}

export function PaneEffects({
  threadKey,
  focused,
}: {
  threadKey: string | null;
  focused: boolean;
}) {
  const activity = usePaneActivity(threadKey);
  return activity ? <LivePaneEffects activity={activity} focused={focused} /> : null;
}

function LivePaneEffects({ activity, focused }: { activity: PaneActivity; focused: boolean }) {
  const windowState = useSyncExternalStore(subscribeDocumentActivity, getDocumentActivity);
  const viewed = focused && windowState.visible && windowState.focused;
  const waiting = activity.status === "needs-user";
  const completion =
    activity.status === "done" || activity.status === "idle" ? activity.event : undefined;
  const [previous, setPrevious] = useState({
    event: activity.event,
    viewed,
    since: activity.since,
    flash: false,
  });
  if (activity.event !== previous.event) {
    setPrevious({
      event: activity.event,
      viewed,
      since: activity.since,
      flash: Boolean(completion),
    });
  } else if (viewed && !previous.viewed) {
    setPrevious({ ...previous, viewed: true });
  }
  return (
    <>
      {waiting && (
        <span
          data-pane-waiting={previous.since}
          hidden={previous.viewed}
          className="pane-pulse pointer-events-none absolute inset-0 z-20 rounded-[inherit] ring-2 ring-warning ring-inset inset-shadow-pane inset-shadow-warning/50"
        />
      )}
      {activity.status === "working" && (
        <span className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-info/20">
          <span className="pane-progress block h-full bg-info" />
        </span>
      )}
      {previous.flash && (
        <span
          key={completion}
          onAnimationEnd={() => setPrevious({ ...previous, flash: false })}
          className="pane-flash pointer-events-none absolute inset-0 z-20 rounded-[inherit] ring-2 ring-success ring-inset"
        />
      )}
    </>
  );
}

export function usePaneViewed() {
  const pane = use(PaneContext);
  const focused = useChatSplitStore((state) => state.focusedPaneId === pane?.id);
  return !pane || (pane.active && focused);
}
