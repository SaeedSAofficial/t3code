import { describe, expect, it } from "vite-plus/test";
import type { TimelineEntry, WorkLogEntry } from "../../session-logic";
import { recentPaneTools } from "./PaneActivity.logic";

function work(id: string, fields: Partial<WorkLogEntry>): TimelineEntry {
  const createdAt = "2026-01-01T00:00:00Z";
  return {
    kind: "work",
    id,
    createdAt,
    entry: { id, label: id, createdAt, tone: "tool", ...fields },
  };
}

describe("pane tool activity", () => {
  it("keeps tools in order, prioritizes failures, and skips request cards and reasoning", () => {
    const rows = [
      work("read", { itemType: "dynamic_tool", toolTitle: "Read" }),
      work("lookup", { itemType: "file_search" }),
      work("plan", { tone: "thinking" }),
      work("prompt", { itemType: "approval_request" }),
      work("edit", { itemType: "file_change" }),
      work("run", { itemType: "command_execution", command: "pwd" }),
      work("failed", { itemType: "command_execution", toolLifecycleStatus: "failed" }),
      work("error", { tone: "info", itemType: "error" }),
    ];
    expect(recentPaneTools(rows).map(({ type }) => type)).toEqual([
      "read",
      "read",
      "edit",
      "command",
      "error",
      "error",
    ]);
  });
});
