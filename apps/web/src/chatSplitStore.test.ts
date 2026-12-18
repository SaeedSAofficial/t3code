import { beforeEach, describe, expect, it } from "vite-plus/test";

import { listPaneLeaves, MAIN_LEAF, MAIN_PANE_ID, useChatSplitStore } from "./chatSplitStore";

const state = useChatSplitStore.getState;
const key = "env\u0000chat";

describe("chat split layout", () => {
  beforeEach(() => {
    useChatSplitStore.setState(useChatSplitStore.getInitialState());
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
    ]) {
      expect(merge({ root: invalid }, current)).toBe(current);
    }
  });
});
