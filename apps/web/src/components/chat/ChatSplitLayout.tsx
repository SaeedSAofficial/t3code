import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { BackgroundThreadContext } from "./backgroundThread";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useComposerDraftStore } from "../../composerDraftStore";
import { readThreadShell } from "../../state/entities";
import { useGT } from "gt-react";
import { XIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  type ChatPaneLeaf,
  type ChatPaneNode,
  type ChatPaneSplit,
  listPaneLeaves,
  MAIN_LEAF,
  routePane,
  MAIN_PANE_ID,
  useChatSplitStore,
} from "../../chatSplitStore";
import { readLocalApi } from "../../localApi";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { PaneContext, PaneEffects, PaneHeaderStatus } from "./PaneStatus";
import { PaneDialogs } from "./PaneDialogs";
import { PaneShortcuts } from "./PaneShortcuts";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { ComposerHandleContext } from "../../composerHandleContext";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { isEditableFocused } from "../../lib/editableFocus";

import { cn } from "../../lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../rightPanelLayout";
import { useEnvironmentShellHasSnapshot } from "../../state/shell";
import { useQuietThreadShell, useVisibleThreadShells } from "../../state/entities";
import { useThreadPopout } from "../../threadPopoutStore";

import ChatView from "../ChatView";
import { PoppedOutThreadState } from "../ThreadPopoutHost";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

import { focusChatPaneContent, SplitChatControl } from "./SplitChatControl";

const MIN_PANE_FRACTION = 0.12;
const PICKER_RESULT_LIMIT = 50;

/** The pane whose box lies nearest in `direction` from the focused one. */
function neighborPaneId(
  fromId: string,
  direction: "left" | "right" | "up" | "down",
): string | null {
  const { panes } = layoutPanes(useChatSplitStore.getState().root, null);
  const a = panes.find(({ leaf }) => leaf.id === fromId)?.bounds;
  if (!a) return null;
  const container = document.querySelector("[data-chat-split-root]");
  const width = container?.clientWidth ?? 1;
  const height = container?.clientHeight ?? 1;
  const ax = ((a.left + a.right) * width) / 2;
  const ay = ((a.top + a.bottom) * height) / 2;
  let best: { id: string; score: number } | null = null;
  for (const {
    leaf: { id },
    bounds: b,
  } of panes) {
    if (id === fromId) continue;
    const bx = ((b.left + b.right) * width) / 2;
    const by = ((b.top + b.bottom) * height) / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const ahead =
      direction === "left"
        ? b.right <= a.left
        : direction === "right"
          ? b.left >= a.right
          : direction === "up"
            ? b.bottom <= a.top
            : b.top >= a.bottom;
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
      const helpKey =
        event.key === "?" && !event.ctrlKey && !event.altKey && !isEditableFocused(event.target);
      if (
        (!helpKey &&
          (!event.ctrlKey || (!event.altKey && (event.shiftKey || event.code !== "Digit0")))) ||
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
      switch (helpKey ? "Slash" : event.code) {
        case "Digit0":
          if (
            event.altKey ||
            (listPaneLeaves(store.root).find((leaf) => leaf.id === focused)?.zoom ?? 100) === 100 ||
            !(
              event.target instanceof Element &&
              (event.target.closest("[data-chat-pane-id]") || event.target === document.body)
            )
          )
            return;
          store.setZoom(focused, 100);
          break;
        case "Slash":
          if (!event.repeat) store.showPanel("help");
          break;
        case "KeyL":
          if (!event.repeat) store.showPanel("layouts");
          break;
        case "KeyM":
          if (!event.repeat) store.showPanel("compare");
          break;
        case "Enter":
          if (!event.repeat) store.toggleMaximize(focused);
          break;
        case "KeyJ": {
          const waiting = Array.from(
            document.querySelectorAll<HTMLElement>("[data-chat-split-root] [data-pane-waiting]"),
          ).toSorted((a, b) => Number(a.dataset.paneWaiting) - Number(b.dataset.paneWaiting));
          const current = waiting.findIndex(
            (node) =>
              node.closest<HTMLElement>("[data-chat-pane-id]")?.dataset.chatPaneId === focused,
          );
          const next =
            waiting.find((node, index) => index !== current && !node.hidden) ??
            waiting[(current + 1) % waiting.length];
          const id = next?.closest<HTMLElement>("[data-chat-pane-id]")?.dataset.chatPaneId;
          if (id && id !== focused) {
            store.focus(id);
            requestAnimationFrame(() => focusChatPaneContent(id));
          }
          break;
        }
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
          if (store.root.kind === "leaf") return;
          const direction = event.code.slice(5).toLowerCase() as "left" | "right" | "up" | "down";
          const next = neighborPaneId(focused, direction);
          if (next === null) break;
          if (event.shiftKey) store.swap(focused, next);
          else store.focus(next);
          requestAnimationFrame(() => focusChatPaneContent(event.shiftKey ? focused : next));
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
  const panel = useChatSplitStore((state) => state.panel);
  const showPanel = useChatSplitStore((state) => state.showPanel);
  const maximized = useChatSplitStore((state) => state.maximized);
  useChatSplitShortcuts(props.enabled && !narrow);
  const previous = useRef(props.mainThreadKey);
  const pending = useRef<string | null>(null);
  const create = useNewThreadHandler();
  const newChat = (id: string) => {
    const source =
      listPaneLeaves(stored).find((leaf) => leaf.id === id)?.threadKey ?? props.mainThreadKey;
    if (!source) return;
    const ref = parseThreadKey(source);
    const project =
      readThreadShell(ref) ?? useComposerDraftStore.getState().getDraftSessionByRef(ref);
    if (!project) return;
    pending.current = id;
    void create(
      { environmentId: ref.environmentId, projectId: project.projectId },
      { fresh: true },
    ).finally(() => {
      if (previous.current === props.mainThreadKey) pending.current = null;
    });
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- register the window shortcut while split controls are available
  useEffect(() => {
    if (!props.enabled || narrow) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && event.code === "KeyN") {
        event.preventDefault();
        event.stopImmediatePropagation();
        newChat(useChatSplitStore.getState().focusedPaneId);
      }
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reconcile router navigation before painting duplicate chats
  useLayoutEffect(() => {
    if (!props.enabled || !props.mainThreadKey) return;
    const state = useChatSplitStore.getState();
    const leaves = listPaneLeaves(state.root);
    const target =
      leaves.find((leaf) => leaf.threadKey === props.mainThreadKey) ??
      leaves.find((leaf) => leaf.id === pending.current);
    const old = previous.current;
    previous.current = props.mainThreadKey;
    pending.current = null;
    if (target)
      useChatSplitStore.setState({
        root: routePane(state.root, target.id, old === props.mainThreadKey ? null : old),
      });
    state.focus(MAIN_PANE_ID);
  }, [props.enabled, props.mainThreadKey]);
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
      data-chat-split-root={(split && props.enabled) || undefined}
    >
      {panes.map(({ leaf, bounds }) => (
        <PaneLeafView
          key={leaf.id}
          leaf={leaf}
          newChat={() => newChat(leaf.id)}
          active={props.enabled}
          narrow={narrow}
          maximized={split && maximized}
          bounds={split ? bounds : null}
          main={leaf.id === MAIN_PANE_ID ? props.main : null}
          mainThreadKey={props.mainThreadKey}
        />
      ))}
      {props.enabled &&
        !narrow &&
        panel &&
        panel !== "import" &&
        (panel === "help" ? (
          <PaneShortcuts open onOpenChange={() => showPanel(null)} />
        ) : (
          <PaneDialogs key={panel} panel={panel} mainThreadKey={props.mainThreadKey} />
        ))}
      {!maximized &&
        handles.map(({ split: node, bounds, edge }) => {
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
  readonly newChat: () => void;
  readonly leaf: ChatPaneLeaf;
  readonly active: boolean;
  readonly narrow: boolean;
  readonly maximized: boolean;
  readonly bounds: Bounds | null;
  readonly main: ReactNode;
  readonly mainThreadKey: string | null;
}) {
  const { leaf, bounds } = props;
  const focused = useChatSplitStore((state) => state.focusedPaneId === leaf.id);
  const focus = useChatSplitStore((state) => state.focus);
  const isMain = leaf.id === MAIN_PANE_ID;
  const gt = useGT();
  const hidden = props.maximized && !focused;
  const box = props.maximized && focused ? full : bounds;
  const topRight = box?.right === 1 && box.top === 0;
  const key = isMain
    ? props.mainThreadKey
    : leaf.threadKey === props.mainThreadKey
      ? null
      : leaf.threadKey;
  const [activityTarget, setActivityTarget] = useState<HTMLDivElement | null>(null);
  const [meter, setMeter] = useState<HTMLSpanElement | null>(null);
  const section = useRef<HTMLElement>(null);
  const zoom = leaf.zoom ?? 100;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancelling Chromium pinch zoom requires a non-passive native listener
  useEffect(() => {
    const node = section.current;
    if (!node || !props.active || props.narrow) return;
    let percent = zoom;
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented || !event.ctrlKey || event.shiftKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 16);
      percent = Math.min(
        200,
        Math.max(50, percent - Math.sign(delta) * Math.min(10, Math.max(1, Math.abs(delta)))),
      );
      useChatSplitStore.getState().setZoom(leaf.id, percent);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [leaf.id, props.active, props.narrow, zoom]);
  const menu = async (event: ReactMouseEvent) => {
    if (
      !props.active ||
      props.narrow ||
      !(event.target instanceof Element && event.target.closest("[data-chat-header]"))
    )
      return;
    const api = readLocalApi();
    if (!api) return;
    event.preventDefault();
    event.stopPropagation();
    const action = await api.contextMenu.show(
      [
        { id: "new", label: gt`New chat` },
        { id: "row", label: gt`Split right` },
        { id: "column", label: gt`Split down` },
        {
          id: "maximize",
          label: props.maximized ? gt`Restore panes` : gt`Maximize pane`,
          disabled: !bounds,
        },
        { id: "reset", label: gt`Reset pane zoom`, disabled: zoom === 100 },
        { id: "close", label: gt`Close pane`, disabled: isMain, separatorBefore: true },
      ] as const,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
    const store = useChatSplitStore.getState();
    if (action === "new") props.newChat();
    if (action === "row" || action === "column") store.split(leaf.id, action);
    if (action === "maximize") store.toggleMaximize(leaf.id);
    if (action === "reset") store.setZoom(leaf.id, 100);
    if (action === "close") store.close(leaf.id);
    if (action)
      requestAnimationFrame(() => focusChatPaneContent(useChatSplitStore.getState().focusedPaneId));
  };
  return (
    <section
      ref={section}
      inert={hidden}
      onContextMenuCapture={(event) => void menu(event)}
      data-chat-pane-id={leaf.id}
      tabIndex={bounds ? -1 : undefined}
      onPointerDownCapture={() => focus(leaf.id)}
      onFocusCapture={() => focus(leaf.id)}
      style={
        {
          ...(box ? position(box) : {}),
          visibility: hidden ? "hidden" : undefined,
          "--chat-pane-zoom": !props.narrow ? zoom / 100 : 1,
        } as CSSProperties
      }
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
      <PaneContext
        value={
          !props.narrow
            ? {
                id: leaf.id,
                zoom,
                threadKey: key,
                active: props.active,
                meter,
                setMeter,
                activityTarget,
                setActivityTarget,
              }
            : null
        }
      >
        <BackgroundThreadContext value={!props.active || (!!bounds && !focused)}>
          {isMain ? (
            props.main
          ) : (
            <SplitPane newChat={props.newChat} leaf={leaf} mainThreadKey={props.mainThreadKey} />
          )}
        </BackgroundThreadContext>
        {bounds && key && (
          <PaneEffects key={key} threadKey={key} focused={props.active && focused} />
        )}
      </PaneContext>
    </section>
  );
}

function PaneHeader(props: {
  readonly paneId: string;
  readonly title: string;
  readonly trailing?: ReactNode;
}) {
  const gt = useGT();
  return (
    <div
      data-chat-header
      style={{ paddingRight: "max(var(--spacing), var(--workspace-native-controls-inset, 0px))" }}
      className="flex h-[var(--workspace-topbar-height)] shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 pl-3 [-webkit-app-region:no-drag]"
    >
      <PaneHeaderStatus />
      <h2 className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{props.title}</h2>
      {props.trailing}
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

function SplitPane(props: {
  readonly newChat: () => void;
  readonly leaf: ChatPaneLeaf;
  readonly mainThreadKey: string | null;
}) {
  const { leaf } = props;
  const threadRef = leaf.threadKey === null ? null : parseThreadKey(leaf.threadKey);
  if (threadRef === null || leaf.threadKey === props.mainThreadKey)
    return (
      <PanePicker newChat={props.newChat} paneId={leaf.id} mainThreadKey={props.mainThreadKey} />
    );
  return <PaneThread threadRef={threadRef} />;
}

function PaneThread({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const draftId = useComposerDraftStore((state) => state.getDraftIdByRef(threadRef));
  const shell = useQuietThreadShell(threadRef);
  const snapshotLoaded = useEnvironmentShellHasSnapshot(threadRef.environmentId);
  const poppedOut = useThreadPopout(threadRef) !== undefined;
  if (poppedOut) return <PoppedOutThreadState threadRef={threadRef} />;
  if (!shell && draftId)
    return (
      <ComposerHandleContext value={null}>
        <ChatView {...threadRef} draftId={draftId} routeKind="draft" />
      </ComposerHandleContext>
    );
  if (!shell || shell.deletedAt !== null || shell.archivedAt !== null)
    return (
      <p role="status">
        {snapshotLoaded ? gt`This thread is no longer there.` : gt`Loading the thread…`}
      </p>
    );
  return (
    <ComposerHandleContext value={null}>
      <ChatView {...threadRef} routeKind="server" />
    </ComposerHandleContext>
  );
}

function PanePicker(props: {
  readonly newChat: () => void;
  readonly paneId: string;
  readonly mainThreadKey: string | null;
}) {
  const { paneId } = props;
  const gt = useGT();
  const shells = useVisibleThreadShells();
  const root = useChatSplitStore((state) => state.root);
  const setThread = useChatSplitStore((state) => state.setThread);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const focused = useChatSplitStore((state) => state.focusedPaneId === paneId);
  const listRef = useRef<HTMLDivElement | null>(null);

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

    .toSorted((a, b) => b.shell.updatedAt.localeCompare(a.shell.updatedAt))
    .slice(0, PICKER_RESULT_LIMIT);

  const clampedHighlight = Math.min(highlight, Math.max(0, results.length - 1));
  const choose = (key: string) => {
    const existing =
      key === props.mainThreadKey
        ? MAIN_PANE_ID
        : listPaneLeaves(root).find((leaf) => leaf.threadKey === key)?.id;
    if (!existing) setThread(paneId, key);
    useChatSplitStore.getState().focus(existing ?? paneId);
    requestAnimationFrame(() => focusChatPaneContent(existing ?? paneId));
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
      <PaneHeader
        trailing={<Button size="xs" onClick={props.newChat}>{gt`New chat`}</Button>}
        paneId={paneId}
        title={gt`Open a chat in this pane`}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3 [zoom:var(--chat-pane-zoom)]">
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
