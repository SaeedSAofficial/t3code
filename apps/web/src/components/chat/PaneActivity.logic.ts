import {
  toolGroupAction,
  workEntryDisplayIndicatesToolFailure,
} from "@t3tools/client-runtime/work-log/presentation";
import type { TimelineEntry, WorkLogEntry } from "../../session-logic";

function tickType(entry: WorkLogEntry) {
  if (
    entry.tone === "error" ||
    entry.itemType === "error" ||
    workEntryDisplayIndicatesToolFailure(entry)
  )
    return "error";
  const action = toolGroupAction(entry);
  if (
    action === "read" ||
    action === "file-search" ||
    action === "search" ||
    action === "code-search" ||
    entry.itemType === "file_search"
  )
    return "read";
  if (action === "edit" || action === "command") return action;
  return "other";
}

export function recentPaneTools(entries: readonly TimelineEntry[]) {
  const ticks: Array<{ entry: WorkLogEntry; type: ReturnType<typeof tickType> }> = [];
  for (let index = entries.length - 1; index >= 0 && ticks.length < 28; index--) {
    const row = entries[index]!;
    if (row.kind !== "work") continue;
    const entry = row.entry;
    if (entry.tone !== "tool" && entry.tone !== "error" && entry.itemType !== "error") continue;
    if (entry.itemType === "approval_request" || entry.itemType === "user_input_request") continue;
    ticks.push({ entry, type: tickType(entry) });
  }
  return ticks.reverse();
}
