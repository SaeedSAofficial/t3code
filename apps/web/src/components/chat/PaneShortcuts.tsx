import { useGT } from "gt-react";
import { useChatSplitStore } from "../../chatSplitStore";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";

export function PaneShortcuts({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const entries = [
    [gt`New chat`, "Ctrl+Alt+N"],
    [gt`Split right`, "Ctrl+Alt+D"],
    [gt`Split down`, "Ctrl+Alt+Shift+D"],
    [gt`Focus adjacent pane`, "Ctrl+Alt+← ↑ ↓ →"],
    [gt`Swap with adjacent pane`, "Ctrl+Alt+Shift+← ↑ ↓ →"],
    [gt`Attention inbox`, "Ctrl+Alt+I"],
    [gt`Import sessions`, "Ctrl+Alt+U", "import"],
    [gt`Approval queue`, "Ctrl+Alt+Q"],
    [gt`Select · Approve · Deny · Open`, "J/K · A · D · Enter"],
    [gt`Saved layouts`, "Ctrl+Alt+L", "layouts"],
    [gt`Ask several agents`, "Ctrl+Alt+M", "compare"],
    [gt`Focus oldest waiting pane`, "Ctrl+Alt+J"],
    [gt`Maximize or restore pane`, "Ctrl+Alt+Enter"],
    [gt`Close side pane`, "Ctrl+Alt+W"],
    [gt`Zoom pane`, gt`Pinch or Ctrl+wheel`],
    [gt`Reset pane zoom`, "Ctrl+0"],
    [gt`Zoom app`, gt`Shift+pinch or Ctrl+= / −`],
    [gt`Show shortcuts`, "? · Ctrl+Alt+/"],
  ] as const;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{gt`Chat pane shortcuts`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <dl className="divide-y divide-border/60">
            {entries.map(([label, keys, panel]) => (
              <div key={keys} className="flex items-center justify-between gap-3 py-2 text-sm">
                <dt>
                  {panel ? (
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => useChatSplitStore.getState().showPanel(panel)}
                    >
                      {label}
                    </Button>
                  ) : (
                    label
                  )}
                </dt>
                <dd>
                  <kbd className="inline-block rounded border bg-muted px-1.5 py-0.5 text-xs">
                    {keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
