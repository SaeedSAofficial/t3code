import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT } from "gt-react";
import { use } from "react";
import { createPortal } from "react-dom";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import type { TimelineEntry, WorkLogEntry } from "../../session-logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { recentPaneTools } from "./PaneActivity.logic";
import { PaneContext } from "./PaneStatus";

export function PaneMeter({ usage }: { usage: ContextWindowSnapshot | null }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const pane = use(PaneContext);
  if (!pane?.meter || !usage) return null;
  const percent = usage.usedPercentage === null ? null : Math.round(usage.usedPercentage);
  const label = usage.maxTokens
    ? gt`${{ used: usage.usedTokens.toLocaleString(locale) }} of ${{ max: usage.maxTokens.toLocaleString(locale) }} tokens`
    : gt`Context: ${{ usedTokens: usage.usedTokens.toLocaleString(locale) }} tokens used`;
  return createPortal(
    <SharedTooltipTrigger
      label={label}
      side="bottom"
      render={
        <span
          aria-label={label}
          className={cn(
            "shrink-0 rounded px-1 text-2xs tabular-nums [-webkit-app-region:no-drag]",
            percent !== null && percent >= 75
              ? "bg-warning/10 text-warning-foreground"
              : "text-muted-foreground",
          )}
        >
          {formatContextWindowTokens(usage.usedTokens, locale)}
          {percent !== null && ` · ${percent}%`}
        </span>
      }
    />,
    pane.meter,
  );
}

const colors = {
  read: "bg-info",
  edit: "bg-success",
  command: "bg-warning",
  error: "bg-error",
  other: "bg-muted-foreground",
};

export function PaneActivityStrip({
  entries,
  onJump,
}: {
  entries: readonly TimelineEntry[];
  onJump: (entry: WorkLogEntry) => void;
}) {
  const target = use(PaneContext)?.activityTarget;
  const gt = useGT();
  if (!target) return null;
  const ticks = recentPaneTools(entries);
  if (!ticks.length) return null;
  return createPortal(
    <div
      role="group"
      aria-label={gt`Recent tool calls`}
      className="flex h-4 items-center gap-px border-b border-border/50 px-3"
    >
      {ticks.map(({ entry, type }) => (
        <SharedTooltipTrigger
          key={entry.id}
          label={entry.command || entry.label}
          side="bottom"
          render={
            <button
              type="button"
              aria-label={entry.command || entry.label}
              className="group flex h-full min-w-0 basis-3 items-center justify-center rounded-sm hover:bg-accent"
              onClick={() => onJump(entry)}
            >
              <span
                className={cn(
                  "h-2 w-1 rounded-full group-hover:h-3 motion-safe:transition-[height]",
                  colors[type],
                )}
              />
            </button>
          }
        />
      ))}
    </div>,
    target,
  );
}
