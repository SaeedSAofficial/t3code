import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT } from "gt-react";
import { use } from "react";
import { createPortal } from "react-dom";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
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
