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

interface ChatSplitState {
  readonly root: ChatPaneNode;
  readonly focusedPaneId: string;
  split: (paneId: string, direction: ChatPaneSplit["direction"]) => void;
  close: (paneId: string) => void;
  setThread: (paneId: string, threadKey: string | null) => void;
  resize: (splitId: string, ratio: number) => void;
  focus: (paneId: string) => void;
}

export const useChatSplitStore = create<ChatSplitState>()(
  persist(
    (set, get) => ({
      root: MAIN_LEAF,
      focusedPaneId: MAIN_PANE_ID,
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
        if (root && root !== get().root) set({ root, focusedPaneId: id });
      },
      close: (paneId) => {
        if (paneId === MAIN_PANE_ID) return;
        const { root, focusedPaneId } = get();
        const leaves = listPaneLeaves(root);
        const index = leaves.findIndex((leaf) => leaf.id === paneId);
        if (index < 0) return;
        set({
          root: updatePane(root, paneId, () => null) ?? MAIN_LEAF,
          focusedPaneId:
            focusedPaneId === paneId ? (leaves[index - 1]?.id ?? MAIN_PANE_ID) : focusedPaneId,
        });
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
      partialize: (state) => ({ root: state.root }),
      merge: (persisted, current) => {
        const root = (persisted as Partial<ChatSplitState> | null)?.root;
        return isValidTree(root) ? { ...current, root } : current;
      },
    },
  ),
);
