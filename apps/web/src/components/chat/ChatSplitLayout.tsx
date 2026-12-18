import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { SquareArrowOutUpRightIcon, XIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  type ChatPaneLeaf,
  type ChatPaneNode,
  type ChatPaneSplit,
  listPaneLeaves,
  MAIN_LEAF,
  MAIN_PANE_ID,
  useChatSplitStore,
} from "../../chatSplitStore";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { ComposerHandleContext } from "../../composerHandleContext";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { SideChatParentPanel } from "../../lib/sideChatPane";
import { cn } from "../../lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../rightPanelLayout";
import { useEnvironmentShellHasSnapshot } from "../../state/shell";
import { useQuietThreadShell, useVisibleThreadShells } from "../../state/entities";
import { useThreadPopout } from "../../threadPopoutStore";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatView from "../ChatView";
import { PoppedOutThreadState } from "../ThreadPopoutHost";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { BackgroundThreadContext } from "./backgroundThread";
import { focusChatPaneContent, SplitChatControl } from "./SplitChatControl";

const MIN_PANE_FRACTION = 0.12;
const PICKER_RESULT_LIMIT = 50;

/** The pane whose box lies nearest in `direction` from the focused one. */
function neighborPaneId(
  fromId: string,
  direction: "left" | "right" | "up" | "down",
): string | null {
  const panes = Array.from(document.querySelectorAll<HTMLElement>("[data-chat-pane-id]"));
  const from = panes.find((pane) => pane.dataset.chatPaneId === fromId);
  if (!from) return null;
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: { id: string; score: number } | null = null;
  for (const pane of panes) {
    const id = pane.dataset.chatPaneId;
    if (!id || id === fromId) continue;
    const b = pane.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const ahead =
      direction === "left"
        ? b.right <= a.left + 1
        : direction === "right"
          ? b.left >= a.right - 1
          : direction === "up"
            ? b.bottom <= a.top + 1
            : b.top >= a.bottom - 1;
    if (!ahead) continue;
    const along = direction === "left" || direction === "right" ? Math.abs(dx) : Math.abs(dy);
    const across = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = along + across * 2;
    if (best === null || score < best.score) best = { id, score };
  }
  return best?.id ?? null;
}

function useChatSplitShortcuts(enabled: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- register local layout shortcuts only while the chat route is interactive
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.ctrlKey ||
        !event.altKey ||
        event.metaKey ||
        event.defaultPrevented ||
        event.isComposing ||
        event.getModifierState("AltGraph") ||
        isCommandPaletteOpen(window) ||
        document.querySelector('[aria-modal="true"], [data-keybinding-capture]')
      )
        return;

      const store = useChatSplitStore.getState();
      const focused = store.focusedPaneId;
      let handled = true;
      switch (event.code) {
        case "KeyD":
          if (!event.repeat) store.split(focused, event.shiftKey ? "column" : "row");
          break;
        case "KeyW":
          if (!event.repeat) {
            store.close(focused);
            requestAnimationFrame(() =>
              focusChatPaneContent(useChatSplitStore.getState().focusedPaneId),
            );
          }
          break;
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown": {
          if (event.shiftKey || store.root.kind === "leaf") return;
          const direction = event.code.slice(5).toLowerCase() as "left" | "right" | "up" | "down";
          const next = neighborPaneId(focused, direction);
          if (next === null) break;
          store.focus(next);
          focusChatPaneContent(next);
          break;
        }
        default:
          handled = false;
      }
      if (!handled) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [enabled]);
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const full: Bounds = { left: 0, top: 0, right: 1, bottom: 1 };

function position({ left, top, right, bottom }: Bounds) {
  return {
    left: `${left * 100}%`,
    top: `${top * 100}%`,
    width: `${(right - left) * 100}%`,
    height: `${(bottom - top) * 100}%`,
  };
}

// Keep the keyed chats as siblings so splitting and collapsing never remount a neighbor's editor.
function layoutPanes(root: ChatPaneNode, drag: { id: string; ratio: number } | null) {
  const panes: Array<{ leaf: ChatPaneLeaf; bounds: Bounds }> = [];
  const handles: Array<{ split: ChatPaneSplit; bounds: Bounds; edge: number }> = [];
  const visit = (node: ChatPaneNode, bounds: Bounds) => {
    if (node.kind === "leaf") {
      panes.push({ leaf: node, bounds });
      return;
    }
    const row = node.direction === "row";
    const start = row ? bounds.left : bounds.top;
    const end = row ? bounds.right : bounds.bottom;
    const ratio = drag?.id === node.id ? drag.ratio : node.ratio;
    const edge = start + (end - start) * ratio;
    handles.push({ split: node, bounds, edge });
    visit(node.first, row ? { ...bounds, right: edge } : { ...bounds, bottom: edge });
    visit(node.second, row ? { ...bounds, left: edge } : { ...bounds, top: edge });
  };
  visit(root, full);
  return { panes, handles };
}

export function ChatSplitLayout(props: {
  readonly main: ReactNode;
  readonly mainThreadKey: string | null;
  readonly enabled: boolean;
}) {
  const stored = useChatSplitStore((state) => state.root);
  const resize = useChatSplitStore((state) => state.resize);
  const narrow = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const root = narrow ? MAIN_LEAF : stored;
  const split = root.kind === "split";
  useChatSplitShortcuts(props.enabled && !narrow);
  const [drag, setDrag] = useState<{ id: string; ratio: number } | null>(null);
  const { panes, handles } = layoutPanes(root, drag);

  const startResize = (
    node: ChatPaneSplit,
    bounds: Bounds,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const handle = event.currentTarget;
    const container = handle.parentElement;
    if (!container || event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const row = node.direction === "row";
    const length = row
      ? container.clientWidth * (bounds.right - bounds.left)
      : container.clientHeight * (bounds.bottom - bounds.top);
    const start = row ? event.clientX : event.clientY;
    let ratio = node.ratio;
    const onMove = (move: PointerEvent) => {
      const delta = ((row ? move.clientX : move.clientY) - start) / Math.max(1, length);
      ratio = Math.min(1 - MIN_PANE_FRACTION, Math.max(MIN_PANE_FRACTION, node.ratio + delta));
      setDrag({ id: node.id, ratio });
    };
    const finish = (end: PointerEvent) => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("lostpointercapture", finish);
      if (end.type === "pointerup" && ratio !== node.ratio) resize(node.id, ratio);
      setDrag(null);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("lostpointercapture", finish);
  };

  return (
    <div
      className={split ? "relative min-h-0 min-w-0 flex-1" : "contents"}
      data-chat-split-root={split || undefined}
    >
      {panes.map(({ leaf, bounds }) => (
        <PaneLeafView
          key={leaf.id}
          leaf={leaf}
          bounds={split ? bounds : null}
          main={leaf.id === MAIN_PANE_ID ? props.main : null}
          mainThreadKey={props.mainThreadKey}
        />
      ))}
      {handles.map(({ split: node, bounds, edge }) => {
        const row = node.direction === "row";
        return (
          <div
            key={node.id}
            role="separator"
            aria-orientation={row ? "vertical" : "horizontal"}
            style={
              row
                ? { ...position(bounds), left: `${edge * 100}%`, width: undefined }
                : { ...position(bounds), top: `${edge * 100}%`, height: undefined }
            }
            className={cn(
              "group absolute z-10 flex touch-none items-center justify-center select-none [-webkit-app-region:no-drag]",
              row
                ? "w-1.5 -translate-x-1/2 cursor-col-resize"
                : "h-1.5 -translate-y-1/2 cursor-row-resize",
            )}
            onPointerDown={(event) => startResize(node, bounds, event)}
            onDoubleClick={() => resize(node.id, 0.5)}
          >
            <div
              className={cn(
                "rounded-full bg-border group-hover:bg-primary/60",
                row ? "h-10 w-0.5" : "h-0.5 w-10",
              )}
            />
          </div>
        );
      })}
    </div>
  );
}

function PaneLeafView(props: {
  readonly leaf: ChatPaneLeaf;
  readonly bounds: Bounds | null;
  readonly main: ReactNode;
  readonly mainThreadKey: string | null;
}) {
  const { leaf, bounds } = props;
  const focused = useChatSplitStore((state) => state.focusedPaneId === leaf.id);
  const focus = useChatSplitStore((state) => state.focus);
  const isMain = leaf.id === MAIN_PANE_ID;
  const topRight = bounds?.right === 1 && bounds.top === 0;
  return (
    <section
      data-chat-pane-id={leaf.id}
      data-side-chat-pane={isMain ? undefined : ""}
      tabIndex={bounds ? -1 : undefined}
      onPointerDownCapture={() => focus(leaf.id)}
      onFocusCapture={() => focus(leaf.id)}
      style={bounds ? position(bounds) : undefined}
      className={
        !bounds
          ? "contents"
          : cn(
              "absolute flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md border outline-none [contain:layout]",
              !topRight &&
                "[--workspace-controls-right:0.75rem] [--workspace-native-controls-inset:0px]",
              focused ? "border-primary/70" : "border-border/60",
            )
      }
    >
      {isMain ? props.main : <SplitPane leaf={leaf} mainThreadKey={props.mainThreadKey} />}
    </section>
  );
}

function PaneHeader(props: {
  readonly paneId: string;
  readonly title: string;
  readonly trailing?: ReactNode;
  readonly onOpenInMain?: (() => void) | undefined;
}) {
  const gt = useGT();
  return (
    <div
      style={{ paddingRight: "max(var(--spacing), var(--workspace-native-controls-inset, 0px))" }}
      className="flex h-[var(--workspace-topbar-height)] shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 pl-3 [-webkit-app-region:no-drag]"
    >
      <h2 className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{props.title}</h2>
      {props.trailing}
      {props.onOpenInMain ? (
        <SharedTooltipTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={gt`Open in main pane`}
              onClick={props.onOpenInMain}
            >
              <SquareArrowOutUpRightIcon />
            </Button>
          }
          label={gt`Open in main pane`}
          side="bottom"
        />
      ) : null}
      <SplitChatControl paneId={props.paneId} />
      <SharedTooltipTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={gt`Close pane`}
            onClick={() => {
              useChatSplitStore.getState().close(props.paneId);
              requestAnimationFrame(() =>
                focusChatPaneContent(useChatSplitStore.getState().focusedPaneId),
              );
            }}
          >
            <XIcon />
          </Button>
        }
        label={gt`Close pane (${{ shortcut: "Ctrl+Alt+W" }})`}
        side="bottom"
      />
    </div>
  );
}

function SplitPane(props: { readonly leaf: ChatPaneLeaf; readonly mainThreadKey: string | null }) {
  const { leaf } = props;
  const threadRef = leaf.threadKey === null ? null : parseThreadKey(leaf.threadKey);
  if (threadRef === null)
    return <PanePicker paneId={leaf.id} mainThreadKey={props.mainThreadKey} />;
  return (
    <PaneThread
      paneId={leaf.id}
      threadRef={threadRef}
      shownInMain={leaf.threadKey === props.mainThreadKey}
    />
  );
}

function PaneThread(props: {
  readonly paneId: string;
  readonly threadRef: ScopedThreadRef;
  readonly shownInMain: boolean;
}) {
  const { paneId, threadRef } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const shell = useQuietThreadShell(threadRef);
  const snapshotLoaded = useEnvironmentShellHasSnapshot(threadRef.environmentId);
  const poppedOut = useThreadPopout(threadRef) !== undefined;
  const setThread = useChatSplitStore((state) => state.setThread);
  const openInMain = () =>
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(threadRef) });
  // The diff panel and the terminal drawer belong to the full thread view, so both lead there.
  const panel: SideChatParentPanel = {
    hostRef: threadRef,
    openToolDiff: openInMain,
    runShellCommand: openInMain,
  };
  const title = shell?.title ?? gt`Chat`;
  const header = (
    <PaneHeader
      paneId={paneId}
      title={title}
      onOpenInMain={props.shownInMain ? undefined : openInMain}
      trailing={
        <Button variant="ghost" size="xs" onClick={() => setThread(paneId, null)}>
          {gt({ context: "verb, choose a different chat" })`Change`}
        </Button>
      }
    />
  );
  let body: ReactNode;
  if (props.shownInMain) {
    body = (
      <p className="p-3 text-xs text-muted-foreground">{gt`This chat is open in the main pane.`}</p>
    );
  } else if (poppedOut) {
    body = <PoppedOutThreadState threadRef={threadRef} />;
  } else if (!shell || shell.deletedAt !== null || shell.archivedAt !== null) {
    body = (
      <p role="status" className="p-3 text-xs text-muted-foreground">
        {snapshotLoaded ? gt`This thread is no longer there.` : gt`Loading the thread…`}
      </p>
    );
  } else {
    body = (
      <BackgroundThreadContext value>
        <ComposerHandleContext value={null}>
          <ChatView
            environmentId={threadRef.environmentId}
            threadId={threadRef.threadId}
            routeKind="server"
            embedded={panel}
          />
        </ComposerHandleContext>
      </BackgroundThreadContext>
    );
  }
  return (
    <>
      {header}
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </>
  );
}

function PanePicker(props: { readonly paneId: string; readonly mainThreadKey: string | null }) {
  const { paneId } = props;
  const gt = useGT();
  const shells = useVisibleThreadShells();
  const root = useChatSplitStore((state) => state.root);
  const setThread = useChatSplitStore((state) => state.setThread);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const focused = useChatSplitStore((state) => state.focusedPaneId === paneId);
  const listRef = useRef<HTMLDivElement | null>(null);

  const openKeys = new Set(listPaneLeaves(root).map((leaf) => leaf.threadKey));
  const needle = query.trim().toLowerCase();
  const results = shells
    .filter(
      (shell) =>
        shell.archivedAt === null &&
        shell.deletedAt === null &&
        shell.lineage.parentThreadId === null &&
        (needle === "" || shell.title.toLowerCase().includes(needle)),
    )
    .map((shell) => ({
      shell,
      key: threadKey({ environmentId: shell.environmentId, threadId: shell.id }),
    }))
    .filter(({ key }) => key !== props.mainThreadKey && !openKeys.has(key))
    .toSorted((a, b) => b.shell.updatedAt.localeCompare(a.shell.updatedAt))
    .slice(0, PICKER_RESULT_LIMIT);

  const clampedHighlight = Math.min(highlight, Math.max(0, results.length - 1));
  const choose = (key: string) => {
    setThread(paneId, key);
    requestAnimationFrame(() => focusChatPaneContent(paneId));
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = Math.min(Math.max(0, clampedHighlight + step), Math.max(0, results.length - 1));
      setHighlight(next);
      listRef.current
        ?.querySelector<HTMLElement>(`[data-picker-index="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      const picked = results[clampedHighlight];
      if (picked) choose(picked.key);
    } else if (event.key === "Escape") {
      event.preventDefault();
      useChatSplitStore.getState().close(paneId);
      requestAnimationFrame(() => focusChatPaneContent(useChatSplitStore.getState().focusedPaneId));
    }
  };

  return (
    <>
      <PaneHeader paneId={paneId} title={gt`Open a chat in this pane`} />
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <Input
          data-chat-pane-picker-input
          autoFocus={focused}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={gt`Search chats`}
          aria-label={gt`Search chats`}
        />
        <div ref={listRef} role="listbox" className="min-h-0 flex-1 overflow-y-auto">
          {results.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">{gt`No chats match.`}</p>
          ) : (
            results.map((result, index) => (
              <button
                key={result.key}
                type="button"
                role="option"
                aria-selected={index === clampedHighlight}
                data-picker-index={index}
                onPointerEnter={() => setHighlight(index)}
                onClick={() => choose(result.key)}
                className={cn(
                  "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm",
                  index === clampedHighlight ? "bg-accent text-accent-foreground" : "",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{result.shell.title}</span>
              </button>
            ))
          )}
        </div>
        <p className="shrink-0 text-2xs text-muted-foreground">
          {gt`↑↓ choose · Enter open · Esc close pane`}
        </p>
      </div>
    </>
  );
}
