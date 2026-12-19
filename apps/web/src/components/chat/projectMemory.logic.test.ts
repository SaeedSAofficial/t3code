import { expect, it } from "vite-plus/test";
import { lessonsFrom, appendLesson, overdue } from "./projectMemory.logic";
it("keeps lessons out of following sections and prevents duplicate saves", () => {
  const text = "## Lessons\n\n- First\n\n## Parked\n\nLater";
  const changed = appendLesson(text, "- Second");
  expect(lessonsFrom(changed)).toEqual(["- First\n- Second"]);
  expect(appendLesson(changed, "- Second")).toBe(changed);
  expect(changed.endsWith("## Parked\n\nLater")).toBe(true);
});
it("highlights earlier dates only", () =>
  expect(overdue("2026-12-18 2026-12-19", "2026-12-19")).toEqual(["2026-12-18"]));
