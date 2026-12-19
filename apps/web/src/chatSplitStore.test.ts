import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  routePane,
  listPaneLeaves,
  MAIN_LEAF,
  MAIN_PANE_ID,
  useChatSplitStore,
} from "./chatSplitStore";

const state = useChatSplitStore.getState;
const key = "env\u0000chat";

describe("chat split layout", () => {
  beforeEach(() => {
    useChatSplitStore.setState(useChatSplitStore.getInitialState());
  });

  it("preserves the chats and zoom in physical slots when navigation changes route owner", () => {
    state().split(MAIN_PANE_ID, "row");
    const right = state().focusedPaneId;
    state().setThread(right, key);
    state().setZoom(right, 125);
    const root = routePane(state().root, right, "previous");
    expect(listPaneLeaves(root)).toEqual([
      { kind: "leaf", id: right, threadKey: "previous" },
      { ...MAIN_LEAF, zoom: 125 },
    ]);
    expect(routePane(root, right, key)).toEqual(state().root);
  });

  it("closes side panes and the main pane, promoting a neighbour's chat", () => {
    state().split(MAIN_PANE_ID, "row");
    const right = state().focusedPaneId;
    state().setThread(right, key);
    expect(state().close(MAIN_PANE_ID)).toBe(key);
    expect(state().root).toEqual(MAIN_LEAF);
    expect(state().routeKey).toBe(key);

    state().split(MAIN_PANE_ID, "row");
    const empty = state().focusedPaneId;
    expect(state().close(MAIN_PANE_ID)).toBeNull();
    expect(state().close(empty)).toBeNull();
    expect(state().root).toEqual(MAIN_LEAF);
  });

  it("splits the focused chat, preserving the other pane and its size", () => {
    state().split(MAIN_PANE_ID, "row");
    const right = state().focusedPaneId;
    state().setThread(right, key);
    state().resize(state().root.id, 0.65);
    state().split(right, "column");
    const bottom = state().focusedPaneId;
    expect(state().root).toMatchObject({
      direction: "row",
      ratio: 0.65,
      first: MAIN_LEAF,
      second: {
        direction: "column",
        first: { id: right, threadKey: key },
        second: { id: bottom, threadKey: null },
      },
    });
    state().close(bottom);
    expect(state().focusedPaneId).toBe(right);
    expect(state().root).toMatchObject({ ratio: 0.65, second: { id: right, threadKey: key } });
    state().close(right);
    expect(state().root).toEqual(MAIN_LEAF);
    expect(state().focusedPaneId).toBe(MAIN_PANE_ID);
  });

  it("keeps the routed pane and ignores stale focus requests", () => {
    state().split(MAIN_PANE_ID, "column");
    const extra = state().focusedPaneId;
    state().focus(MAIN_PANE_ID);
    state().close(extra);
    state().focus(extra);
    state().close(MAIN_PANE_ID);
    state().setThread(MAIN_PANE_ID, key);
    expect(state().root).toEqual(MAIN_LEAF);
    expect(state().focusedPaneId).toBe(MAIN_PANE_ID);
  });

  it("allows the same chat ID on different environments but prevents duplicate views", () => {
    state().split(MAIN_PANE_ID, "row");
    state().setThread(state().focusedPaneId, key);
    state().split(state().focusedPaneId, "row");
    state().setThread(state().focusedPaneId, key);
    expect(listPaneLeaves(state().root).map((leaf) => leaf.threadKey)).toEqual([null, key, null]);
    const other = "remote\u0000chat";
    state().setThread(state().focusedPaneId, other);
    expect(listPaneLeaves(state().root).map((leaf) => leaf.threadKey)).toEqual([null, key, other]);
  });

  it("ignores invalid resize values and split requests on dividers", () => {
    state().split(MAIN_PANE_ID, "row");
    const root = state().root;
    for (const ratio of [0, 1, NaN, Infinity]) state().resize(root.id, ratio);
    state().resize(MAIN_PANE_ID, 0.4);
    state().split(root.id, "column");
    expect(state().root).toBe(root);
  });

  it("swaps nested leaves with their zoom and restores only persistent state", () => {
    state().split(MAIN_PANE_ID, "row");
    const right = state().focusedPaneId;
    state().setThread(right, key);
    state().setZoom(right, 120);
    state().split(right, "column");
    state().focus(right);
    state().swap(right, MAIN_PANE_ID);
    state().toggleMaximize(right);
    expect(state().root).toMatchObject({
      first: { id: right, zoom: 120, threadKey: key },
      second: { first: MAIN_LEAF },
    });
    expect(state()).toMatchObject({ focusedPaneId: right, maximized: true });
    const options = useChatSplitStore.persist.getOptions();
    expect(
      options.merge!(options.partialize!(state()), useChatSplitStore.getInitialState()),
    ).toMatchObject({
      root: state().root,
      focusedPaneId: MAIN_PANE_ID,
      maximized: false,
    });
    state().close(right);
    expect(state()).toMatchObject({ focusedPaneId: MAIN_PANE_ID, maximized: false });
  });

  it("bounds zoom and restores the layout when splitting a maximized pane", () => {
    state().setZoom(MAIN_PANE_ID, 500);
    state().setZoom(MAIN_PANE_ID, NaN);
    expect(state().root).toMatchObject({ zoom: 200 });
    state().split(MAIN_PANE_ID, "row");
    const id = state().focusedPaneId;
    state().setZoom(id, 0);
    state().toggleMaximize(id);
    state().split(id, "column");
    expect(state().maximized).toBe(false);
    expect(listPaneLeaves(state().root).map((leaf) => leaf.zoom ?? 100)).toEqual([200, 50, 100]);
  });

  it("persists named snapshots independently of later edits and transient focus", () => {
    state().split(MAIN_PANE_ID, "row");
    state().setThread(state().focusedPaneId, key);
    state().setZoom(MAIN_PANE_ID, 125);
    const snapshot = state().root;
    state().saveLayout(" Work ", "env\u0000main", null);
    state().close(state().focusedPaneId);
    state().saveLayout("Work", key, null);
    const options = useChatSplitStore.persist.getOptions();
    const data = options.partialize!(state());
    useChatSplitStore.setState(options.merge!(data, useChatSplitStore.getInitialState()));
    expect(state().layouts).toEqual([
      { name: "Work", root: snapshot, mainThreadKey: "env\u0000main", draftId: null },
    ]);
    state().restoreLayout("Work");
    expect(state().root).toEqual(snapshot);
    state().deleteLayout("Work");
    expect(state().layouts).toEqual([]);
    expect(state().root).toEqual(snapshot);
    expect(
      options.merge!(
        {
          layouts: [
            null,
            { root: MAIN_LEAF, name: "Invalid", mainThreadKey: "broken", draftId: null },
          ],
        },
        state(),
      ).layouts,
    ).toEqual([]);
  });

  it("rebalances existing splits and keeps the source and neighbors when comparing", () => {
    state().split(MAIN_PANE_ID, "column");
    const side = state().focusedPaneId;
    state().setThread(side, key);
    state().toggleMaximize(side);
    state().compare(side, [key, "env\u0000a", "env\u0000b", "env\u0000b"]);
    expect(state().root).toMatchObject({
      direction: "row",
      ratio: 0.5,
      first: { direction: "column", ratio: 0.5, first: MAIN_LEAF, second: { id: side } },
      second: { direction: "column" },
    });
    const leaves = listPaneLeaves(state().root);
    expect(leaves.map((leaf) => leaf.threadKey)).toEqual([null, key, "env\u0000a", "env\u0000b"]);
    expect(state()).toMatchObject({ focusedPaneId: leaves[2]!.id, maximized: false });
  });

  it("restores valid panes and discards damaged layouts", () => {
    const merge = useChatSplitStore.persist.getOptions().merge!;
    const current = state();
    current.split(MAIN_PANE_ID, "row");
    state().setThread(state().focusedPaneId, key);
    const root = state().root;
    expect(merge({ root }, current).root).toEqual(root);
    for (const invalid of [
      { ...root, second: MAIN_LEAF },
      { ...root, ratio: 0 },
      { ...root, second: { kind: "leaf", id: "extra", threadKey: "malformed" } },
      { ...MAIN_LEAF, id: "missing-main" },
      { ...MAIN_LEAF, zoom: -5 },
    ]) {
      expect(merge({ root: invalid }, current)).toBe(current);
    }
  });
});
