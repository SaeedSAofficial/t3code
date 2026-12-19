import { parseThreadKey } from "@t3tools/client-runtime/state/entities";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import { randomUUID } from "./lib/utils";

export const MAIN_PANE_ID = "main";

export interface ChatPaneLeaf {
  readonly kind: "leaf";
  readonly id: string;
  readonly threadKey: string | null;
  readonly zoom?: number;
}

export interface ChatPaneSplit {
  readonly kind: "split";
  readonly id: string;
  readonly direction: "row" | "column";
  readonly ratio: number;
  readonly first: ChatPaneNode;
  readonly second: ChatPaneNode;
}

export type ChatPaneNode = ChatPaneLeaf | ChatPaneSplit;

export const MAIN_LEAF: ChatPaneLeaf = { kind: "leaf", id: MAIN_PANE_ID, threadKey: null };

export function routePane(
  root: ChatPaneNode,
  targetId: string,
  previous: string | null,
): ChatPaneNode {
  if (targetId === MAIN_PANE_ID) return root;
  if (root.kind === "leaf") {
    if (root.id === MAIN_PANE_ID) return { ...root, id: targetId, threadKey: previous };
    if (root.id === targetId) return { ...root, id: MAIN_PANE_ID, threadKey: null };
    return root;
  }
  return {
    ...root,
    first: routePane(root.first, targetId, previous),
    second: routePane(root.second, targetId, previous),
  };
}

function updatePane(
  node: ChatPaneNode,
  id: string,
  update: (pane: ChatPaneNode) => ChatPaneNode | null,
): ChatPaneNode | null {
  if (node.id === id) return update(node);
  if (node.kind === "leaf") return node;
  const first = updatePane(node.first, id, update);
  if (first === null) return node.second;
  if (first !== node.first) return { ...node, first };
  const second = updatePane(node.second, id, update);
  if (second === null) return node.first;
  return second === node.second ? node : { ...node, second };
}

export function listPaneLeaves(node: ChatPaneNode): ChatPaneLeaf[] {
  return node.kind === "leaf"
    ? [node]
    : [...listPaneLeaves(node.first), ...listPaneLeaves(node.second)];
}

function isValidTree(root: unknown): root is ChatPaneNode {
  const ids = new Set<string>();
  const threads = new Set<string>();
  const check = (value: unknown): boolean => {
    if (typeof value !== "object" || value === null) return false;
    const node = value as Partial<ChatPaneNode>;
    if (typeof node.id !== "string" || !node.id || ids.has(node.id)) return false;
    ids.add(node.id);
    if (node.kind === "leaf") {
      if (
        node.zoom !== undefined &&
        (!Number.isInteger(node.zoom) || node.zoom < 50 || node.zoom > 200)
      )
        return false;
      if (node.threadKey === null) return true;
      if (
        node.id === MAIN_PANE_ID ||
        typeof node.threadKey !== "string" ||
        threads.has(node.threadKey)
      )
        return false;
      try {
        parseThreadKey(node.threadKey);
      } catch {
        return false;
      }
      threads.add(node.threadKey);
      return true;
    }
    return (
      node.kind === "split" &&
      node.id !== MAIN_PANE_ID &&
      (node.direction === "row" || node.direction === "column") &&
      typeof node.ratio === "number" &&
      node.ratio > 0 &&
      node.ratio < 1 &&
      check(node.first) &&
      check(node.second)
    );
  };
  return check(root) && ids.has(MAIN_PANE_ID);
}

interface SavedLayout {
  readonly name: string;
  readonly root: ChatPaneNode;
  readonly mainThreadKey: string;
  readonly draftId: string | null;
}

function validLayout(value: unknown): value is SavedLayout {
  if (!value || typeof value !== "object") return false;
  const layout = value as Partial<SavedLayout>;
  if (
    typeof layout.name !== "string" ||
    !layout.name.trim() ||
    typeof layout.mainThreadKey !== "string" ||
    !isValidTree(layout.root) ||
    !(layout.draftId === null || typeof layout.draftId === "string")
  )
    return false;
  try {
    parseThreadKey(layout.mainThreadKey);
    return true;
  } catch {
    return false;
  }
}

function comparisonTree(
  leaves: ChatPaneLeaf[],
  direction: ChatPaneSplit["direction"],
): ChatPaneNode {
  if (leaves.length === 1) return leaves[0]!;
  const mid = Math.floor(leaves.length / 2);
  const next = direction === "row" ? "column" : "row";
  return {
    kind: "split",
    id: randomUUID(),
    direction,
    ratio: 0.5,
    first: comparisonTree(leaves.slice(0, mid), next),
    second: comparisonTree(leaves.slice(mid), next),
  };
}

interface ChatSplitState {
  readonly routeKey: string | null;
  readonly layouts: readonly SavedLayout[];
  saveLayout: (name: string, mainThreadKey: string, draftId: string | null) => void;
  deleteLayout: (name: string) => void;
  restoreLayout: (name: string) => void;
  compare: (paneId: string, keys: readonly string[]) => void;
  readonly panel: "import" | "layouts" | "compare" | "help" | null;
  showPanel: (panel: ChatSplitState["panel"]) => void;
  readonly root: ChatPaneNode;
  readonly focusedPaneId: string;
  readonly maximized: boolean;
  toggleMaximize: (paneId: string) => void;
  swap: (firstId: string, secondId: string) => void;
  setZoom: (paneId: string, percent: number) => void;
  split: (paneId: string, direction: ChatPaneSplit["direction"]) => void;
  /** Closes a pane. Closing the main pane promotes a neighbour and returns its thread key to open. */
  close: (paneId: string) => string | null;
  setThread: (paneId: string, threadKey: string | null) => void;
  resize: (splitId: string, ratio: number) => void;
  focus: (paneId: string) => void;
}

export const useChatSplitStore = create<ChatSplitState>()(
  persist(
    (set, get) => ({
      root: MAIN_LEAF,
      routeKey: null,
      panel: null,
      showPanel: (panel) => set({ panel }),
      layouts: [],
      saveLayout: (input, mainThreadKey, draftId) => {
        const name = input.trim();
        const { layouts, root } = get();
        if (!name || layouts.some((layout) => layout.name === name)) return;
        set({ layouts: [...layouts, { name, root, mainThreadKey, draftId }] });
      },
      restoreLayout: (name) => {
        const layout = get().layouts.find((entry) => entry.name === name);
        if (layout)
          set({ root: layout.root, maximized: false, focusedPaneId: MAIN_PANE_ID, panel: null });
      },
      deleteLayout: (name) =>
        set({ layouts: get().layouts.filter((layout) => layout.name !== name) }),
      compare: (paneId, keys) => {
        const { root } = get();
        const leaves = listPaneLeaves(root);
        const source =
          leaves.find((leaf) => leaf.id === paneId) ??
          leaves.find((leaf) => leaf.id === MAIN_PANE_ID)!;
        const added = [...new Set(keys)]
          .filter((key) => !leaves.some((leaf) => leaf.threadKey === key))
          .map((threadKey): ChatPaneLeaf => ({ kind: "leaf", id: randomUUID(), threadKey }));
        if (!added.length) return;
        // Rebalance the whole workspace so adding several agents to a side pane doesn't create slivers.
        leaves.splice(leaves.indexOf(source) + 1, 0, ...added);
        set({ root: comparisonTree(leaves, "row"), focusedPaneId: added[0]!.id, maximized: false });
      },
      focusedPaneId: MAIN_PANE_ID,
      maximized: false,
      toggleMaximize: (paneId) => {
        const { root, maximized, focusedPaneId } = get();
        if (root.kind === "split" && listPaneLeaves(root).some((leaf) => leaf.id === paneId))
          set({ focusedPaneId: paneId, maximized: !maximized || focusedPaneId !== paneId });
      },
      swap: (firstId, secondId) => {
        const { root } = get();
        const leaves = listPaneLeaves(root);
        const first = leaves.find((leaf) => leaf.id === firstId);
        const second = leaves.find((leaf) => leaf.id === secondId);
        if (!first || !second || first === second) return;
        const exchange = (node: ChatPaneNode): ChatPaneNode => {
          if (node === first) return second;
          if (node === second) return first;
          if (node.kind === "leaf") return node;
          return { ...node, first: exchange(node.first), second: exchange(node.second) };
        };
        set({ root: exchange(root) });
      },
      setZoom: (paneId, percent) => {
        if (!Number.isFinite(percent)) return;
        const zoom = Math.min(200, Math.max(50, Math.round(percent)));
        const root = updatePane(get().root, paneId, (node) =>
          node.kind === "leaf" && (node.zoom ?? 100) !== zoom ? { ...node, zoom } : node,
        );
        if (root && root !== get().root) set({ root });
      },
      split: (paneId, direction) => {
        const id = randomUUID();
        const root = updatePane(get().root, paneId, (first) =>
          first.kind === "leaf"
            ? {
                kind: "split",
                id: randomUUID(),
                direction,
                ratio: 0.5,
                first,
                second: { kind: "leaf", id, threadKey: null },
              }
            : first,
        );
        if (root && root !== get().root) set({ root, focusedPaneId: id, maximized: false });
      },
      close: (paneId) => {
        const { root, focusedPaneId } = get();
        const leaves = listPaneLeaves(root);
        const index = leaves.findIndex((leaf) => leaf.id === paneId);
        if (index < 0 || root.kind === "leaf") return null;
        if (paneId === MAIN_PANE_ID) {
          const successor =
            leaves.slice(index + 1).find((leaf) => leaf.threadKey !== null) ??
            leaves
              .slice(0, index)
              .toReversed()
              .find((leaf) => leaf.threadKey !== null);
          if (!successor?.threadKey) return null;
          const trimmed = updatePane(root, MAIN_PANE_ID, () => null) ?? MAIN_LEAF;
          set({
            maximized: false,
            routeKey: successor.threadKey,
            root:
              updatePane(trimmed, successor.id, (node) => ({
                ...node,
                id: MAIN_PANE_ID,
                threadKey: null,
              })) ?? MAIN_LEAF,
            focusedPaneId: MAIN_PANE_ID,
          });
          return successor.threadKey;
        }
        set({
          maximized: false,
          root: updatePane(root, paneId, () => null) ?? MAIN_LEAF,
          focusedPaneId:
            focusedPaneId === paneId ? (leaves[index - 1]?.id ?? MAIN_PANE_ID) : focusedPaneId,
        });
        return null;
      },
      setThread: (paneId, threadKey) => {
        if (
          paneId === MAIN_PANE_ID ||
          (threadKey !== null &&
            listPaneLeaves(get().root).some((leaf) => leaf.threadKey === threadKey))
        )
          return;
        set({
          root:
            updatePane(get().root, paneId, (node) =>
              node.kind === "leaf" ? { ...node, threadKey } : node,
            ) ?? MAIN_LEAF,
        });
      },
      resize: (id, ratio) => {
        if (!(ratio > 0 && ratio < 1)) return;
        const root = updatePane(get().root, id, (node) =>
          node.kind === "split" ? { ...node, ratio } : node,
        );
        if (root && root !== get().root) set({ root });
      },
      focus: (paneId) => {
        if (
          get().focusedPaneId !== paneId &&
          listPaneLeaves(get().root).some((leaf) => leaf.id === paneId)
        )
          set({ focusedPaneId: paneId });
      },
    }),
    {
      name: "t3code:chat-split:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ root: state.root, layouts: state.layouts }),
      merge: (persisted, current) => {
        const root = (persisted as Partial<ChatSplitState> | null)?.root;
        const layouts = (persisted as Partial<ChatSplitState> | null)?.layouts;
        const valid = Array.isArray(layouts) ? layouts.filter(validLayout) : [];
        if (!isValidTree(root) && !valid.length) return current;
        return { ...current, root: isValidTree(root) ? root : current.root, layouts: valid };
      },
    },
  ),
);
