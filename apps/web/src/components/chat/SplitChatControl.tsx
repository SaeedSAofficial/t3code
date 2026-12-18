import { useGT } from "gt-react";
import { Columns2Icon, Rows2Icon, LayoutGridIcon, MessagesSquareIcon } from "lucide-react";

import { MAIN_PANE_ID, useChatSplitStore } from "../../chatSplitStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../rightPanelLayout";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Puts the keyboard in a split pane: its picker, else its composer, else the pane itself. */
export function focusChatPaneContent(paneId: string) {
  const pane = document.querySelector<HTMLElement>(`[data-chat-pane-id="${CSS.escape(paneId)}"]`);
  if (!pane) {
    if (paneId === MAIN_PANE_ID) {
      document.querySelector<HTMLElement>('[data-testid="composer-editor"]')?.focus();
    }
    return;
  }
  const target = pane.querySelector<HTMLElement>(
    '[data-chat-pane-picker-input], [data-testid="composer-editor"]',
  );
  target?.focus({ preventScroll: true });
  if (!pane.contains(document.activeElement)) pane.focus({ preventScroll: true });
}

export function SplitChatControl({ paneId = MAIN_PANE_ID }: { readonly paneId?: string }) {
  const gt = useGT();
  const split = useChatSplitStore((state) => state.split);
  const showPanel = useChatSplitStore((state) => state.showPanel);
  const narrow = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  if (narrow) return null;
  const main = paneId === MAIN_PANE_ID;
  return (
    <>
      {(["row", "column"] as const).map((direction) => {
        const right = direction === "row";
        const Icon = right ? Columns2Icon : Rows2Icon;
        return (
          <SharedTooltipTrigger
            key={direction}
            render={
              <Button
                variant={main ? "ghost" : "ghost-muted"}
                size={main ? "icon-sm" : "icon-xs"}
                className="shrink-0 [-webkit-app-region:no-drag]"
                aria-label={right ? gt`Split right` : gt`Split down`}
                onClick={() => split(paneId, direction)}
              >
                <Icon />
              </Button>
            }
            label={right ? gt`Split right (Ctrl+Alt+D)` : gt`Split down (Ctrl+Alt+Shift+D)`}
            side="bottom"
          />
        );
      })}
      {(["layouts", "compare"] as const).map((panel) => {
        const Icon = panel === "layouts" ? LayoutGridIcon : MessagesSquareIcon;
        const label = panel === "layouts" ? gt`Saved layouts` : gt`Ask several agents`;
        return (
          <SharedTooltipTrigger
            key={panel}
            side="bottom"
            label={label}
            render={
              <Button
                variant={main ? "ghost" : "ghost-muted"}
                size={main ? "icon-sm" : "icon-xs"}
                className="shrink-0 [-webkit-app-region:no-drag]"
                aria-label={label}
                onClick={() => {
                  useChatSplitStore.getState().focus(paneId);
                  showPanel(panel);
                }}
              >
                <Icon />
              </Button>
            }
          />
        );
      })}
    </>
  );
}
