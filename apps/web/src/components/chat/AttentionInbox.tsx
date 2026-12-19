import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ThreadPendingApproval } from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useGT } from "gt-react";
import { ImportIcon, InboxIcon, ListChecksIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { listPaneLeaves, MAIN_PANE_ID, useChatSplitStore } from "../../chatSplitStore";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../rightPanelLayout";
import { useVisibleThreadShells } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { revealThreadPopout } from "../../threadPopoutStore";
import { buildThreadRouteParams, resolveThreadRouteTarget } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { ImportSessions } from "./ImportSessions";
import { ApprovalText } from "./ApprovalText";
import { PaneIndicator, paneActivity } from "./PaneStatus";
import { focusChatPaneContent } from "./SplitChatControl";

function threadRef(shell: EnvironmentThreadShell) {
  return { environmentId: shell.environmentId, threadId: shell.id };
}

interface QueueItem {
  id: string;
  ref: ScopedThreadRef;
  title: string;
  detail: string;
  approval?: ThreadPendingApproval;
  time: number;
}

// Only a mounted queue subscribes to details, and only for threads with their own requests.
const queueAtom = Atom.make((get) => {
  const items: QueueItem[] = [];
  for (const shell of get(environmentThreadShells.visibleThreadShellsAtom)) {
    if (
      shell.archivedAt ||
      shell.deletedAt ||
      !(shell.hasPendingApprovals || shell.hasPendingUserInput)
    )
      continue;
    const ref = threadRef(shell);
    const pending = get(environmentThreadDetails.pendingRequestsAtom(ref));
    const key = threadKey(ref);
    const title = shell.title;
    const start = items.length;
    for (const approval of pending?.approvals ?? []) {
      items.push({
        id: JSON.stringify([key, approval.requestId]),
        title,
        ref,
        approval,
        detail: approval.detail ?? approval.requestKind,
        time: Date.parse(approval.createdAt),
      });
    }
    for (const request of pending?.userInputs ?? []) {
      items.push({
        id: JSON.stringify([key, request.requestId]),
        title,
        ref,
        detail: request.questions.map((q) => q.question).join("\n"),
        time: Date.parse(request.createdAt),
      });
    }
    if (start === items.length)
      items.push({
        id: key,
        title,
        ref,
        detail: "",
        time: Date.parse(shell.pendingUserInputAt ?? shell.updatedAt),
      });
  }
  return items.sort((a, b) => a.time - b.time);
});

type View = "inbox" | "queue";

export function AttentionInbox() {
  const gt = useGT();
  const navigate = useNavigate();
  const route = resolveThreadRouteTarget(useParams({ strict: false }));
  const narrow = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const [view, setView] = useState<View | null>(null);
  const importing = useChatSplitStore((state) => state.panel === "import");
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const threads = useVisibleThreadShells();
  const items = threads
    .flatMap((thread) => {
      const ref = threadRef(thread);
      const visited =
        thread.lastVisitedAt === undefined ? visits[scopedThreadKey(ref)] : thread.lastVisitedAt;
      const activity = paneActivity(thread, visited ?? undefined);
      if (!activity || activity.status === "idle" || activity.status === "working") return [];
      const time = activity.since ?? Date.parse(thread.latestRun?.completedAt ?? thread.updatedAt);
      return [
        {
          ref,
          title: thread.title,
          time,
          status: activity.status,
          unread: !visited || time > Date.parse(visited),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.status === "needs-user") - Number(a.status === "needs-user") || b.time - a.time,
    );
  const unread = items.filter((item) => item.unread).length;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- inbox shortcuts also work with the sidebar collapsed
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        !event.ctrlKey ||
        !event.altKey ||
        event.shiftKey ||
        event.metaKey ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.getModifierState("AltGraph") ||
        isCommandPaletteOpen(window) ||
        document.querySelector('[aria-modal="true"], [data-keybinding-capture]')
      )
        return;
      if (event.code !== "KeyI" && event.code !== "KeyQ" && event.code !== "KeyU") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === "KeyU") {
        useChatSplitStore.getState().showPanel("import");
        return;
      }
      setView(event.code === "KeyI" ? "inbox" : "queue");
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  }, []);
  const openThread = (ref: ScopedThreadRef) => {
    setView(null);
    if (revealThreadPopout(ref)) return;
    const key = threadKey(ref);
    const store = useChatSplitStore.getState();
    const current = route?.kind === "server" && threadKey(route.threadRef) === key;
    const paneId = current
      ? MAIN_PANE_ID
      : !narrow && route
        ? listPaneLeaves(store.root).find((leaf) => leaf.threadKey === key)?.id
        : undefined;
    if (paneId) {
      store.focus(paneId);
      requestAnimationFrame(() => focusChatPaneContent(paneId));
    } else {
      store.focus(MAIN_PANE_ID);
      void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    }
  };
  const inbox = gt`Attention inbox`;
  const queue = gt`Approval queue`;
  return (
    <>
      <div className="flex items-center gap-1 px-1">
        <Button
          size="xs"
          variant="ghost-muted"
          className="min-w-0 flex-1 justify-start"
          onClick={() => setView("inbox")}
        >
          <InboxIcon />
          <span className="truncate">{inbox}</span>
          {unread > 0 && (
            <span className="ml-auto rounded-full bg-info/15 px-1.5 text-2xs text-info-foreground tabular-nums">
              {unread}
            </span>
          )}
        </Button>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          aria-label={queue}
          title={queue}
          onClick={() => setView("queue")}
        >
          <ListChecksIcon />
        </Button>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          aria-label={gt`Import sessions`}
          title={gt`Import sessions`}
          onClick={() => useChatSplitStore.getState().showPanel("import")}
        >
          <ImportIcon />
        </Button>
      </div>
      {importing && <ImportSessions openThread={openThread} />}
      {view && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setView(null);
          }}
        >
          <DialogPopup finalFocus={false}>
            <DialogHeader>
              <DialogTitle>{view === "inbox" ? inbox : queue}</DialogTitle>
              <Button
                size="xs"
                variant="link"
                className="self-start"
                onClick={() => setView(view === "inbox" ? "queue" : "inbox")}
              >
                {view === "inbox" ? queue : inbox}
              </Button>
            </DialogHeader>
            <DialogPanel>
              {view === "queue" ? (
                <ApprovalQueue openThread={openThread} />
              ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground">{gt`Nothing needs your attention.`}</p>
              ) : (
                items.map(({ ref, title, status, unread }) => (
                  <button
                    type="button"
                    key={threadKey(ref)}
                    onClick={() => openThread(ref)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
                  >
                    <PaneIndicator threadKey={threadKey(ref)} />
                    <span className={cn("min-w-0 flex-1 truncate", unread && "font-semibold")}>
                      {title}
                    </span>
                    <span className="max-w-1/2 shrink-0 text-right text-xs text-muted-foreground">
                      {status === "needs-user"
                        ? gt`Input or approval needed`
                        : status === "done"
                          ? gt`Thread completed`
                          : gt`Thread failed`}
                    </span>
                  </button>
                ))
              )}
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
    </>
  );
}

function ApprovalQueue({ openThread }: { openThread: (ref: ScopedThreadRef) => void }) {
  const gt = useGT();
  const items = useAtomValue(queueAtom);
  const [selected, select] = useState<string | null>(null);
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === selected),
  );
  const current = items[index];
  if (!current) return <p className="text-sm text-muted-foreground">{gt`No pending requests.`}</p>;
  return <QueueBody items={items} current={current} onSelect={select} openThread={openThread} />;
}

function QueueBody({
  items,
  current,
  onSelect,
  openThread,
}: {
  items: readonly QueueItem[];
  current: QueueItem;
  onSelect: (key: string) => void;
  openThread: (ref: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const { approval, ref } = current;
  const canOperate = useEnvironmentScope(ref.environmentId, AuthOrchestrationOperateScope);
  const respond = useOrchestrationCommand(threadEnvironment.respondToApproval);
  const [busy, setBusy] = useState(false);
  const allowed = (decision: "accept" | "decline") =>
    !busy &&
    canOperate &&
    approval?.responseCapability === "live" &&
    !!approval.detail &&
    !approval.pushHooks &&
    !approval.fullAccessOverride &&
    (!approval.options ||
      approval.options.some((option) => option.decision === decision && !option.warning));
  const decide = async (decision: "accept" | "decline") => {
    if (!approval || !allowed(decision)) return;
    setBusy(true);
    try {
      await respond({
        environmentId: ref.environmentId,
        input: { threadId: ref.threadId, requestId: approval.requestId, decision },
      });
    } finally {
      setBusy(false);
    }
  };
  const move = (step: number) => {
    const next = (items.indexOf(current) + step + items.length) % items.length;
    onSelect(items[next]!.id);
    document
      .querySelector<HTMLElement>(`[data-queue-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- handle shortcuts anywhere in this modal even when its title has focus
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      )
        return;
      const key = event.key.toLowerCase();
      if (!["j", "k", "a", "d", "enter"].includes(key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (key === "j" || key === "k") move(key === "j" ? 1 : -1);
      else if (!event.repeat) {
        if (key === "enter") openThread(ref);
        else void decide(key === "a" ? "accept" : "decline");
      }
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  });
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <p className="text-xs text-muted-foreground">{gt`J/K select · A approve · D deny · Enter open`}</p>
      <div className="max-h-48 min-w-0 overflow-auto">
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={current.id === item.id}
            data-queue-index={index}
            onClick={() => onSelect(item.id)}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent",
              current.id === item.id && "bg-accent font-medium",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            <span className="max-w-1/2 shrink-0 text-right text-xs text-muted-foreground">
              {item.approval ? gt`Approval needed` : gt`Input needed`}
            </span>
          </button>
        ))}
      </div>
      <div key={current.id} className="space-y-2 rounded-md border p-3 text-xs">
        <p className="font-medium">{current.title}</p>
        {current.detail && <ApprovalText text={current.detail} />}
        {approval?.reason && <p>{approval.reason}</p>}
        {approval?.appName && <p>{approval.appName}</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => openThread(ref)}
          >{gt`Open thread`}</Button>
          {allowed("decline") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void decide("decline")}
            >{gt`Deny`}</Button>
          )}
          {allowed("accept") && (
            <Button size="sm" onClick={() => void decide("accept")}>{gt`Approve`}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
