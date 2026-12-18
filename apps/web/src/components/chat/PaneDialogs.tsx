import { useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type ScopedThreadRef,
  type ProjectId,
} from "@t3tools/contracts";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { listPaneLeaves, MAIN_PANE_ID, useChatSplitStore } from "../../chatSplitStore";
import { useComposerDraftStore } from "../../composerDraftStore";
import { newMessageId, newThreadId } from "../../lib/utils";
import { useQuietThreadShell } from "../../state/entities";
import { providersIgnoringCheckedAtAtom } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams, resolveThreadRouteTarget } from "../../threadRoutes";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { focusChatPaneContent } from "./SplitChatControl";

export function PaneDialogs({
  panel,
  mainThreadKey,
}: {
  panel: "layouts" | "compare";
  mainThreadKey: string | null;
}) {
  const gt = useGT();
  const target = resolveThreadRouteTarget(useParams({ strict: false }));
  const draftId = target?.kind === "draft" ? target.draftId : null;
  const draft = useComposerDraftStore((state) => (draftId ? state.getDraftSession(draftId) : null));
  const [paneId] = useState(() => useChatSplitStore.getState().focusedPaneId);
  const root = useChatSplitStore((state) => state.root);
  const source =
    paneId === MAIN_PANE_ID
      ? mainThreadKey
      : listPaneLeaves(root).find((leaf) => leaf.id === paneId)?.threadKey;
  const ref = source ? parseThreadKey(source) : null;
  const shell = useQuietThreadShell(ref);
  const project = shell ?? (paneId === MAIN_PANE_ID ? draft : null);
  const [sending, setSending] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) useChatSplitStore.getState().showPanel(null);
      }}
    >
      <DialogPopup finalFocus={false}>
        <DialogHeader>
          <DialogTitle>
            {panel === "layouts" ? gt`Saved layouts` : gt`Ask several agents`}
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {panel === "layouts" ? (
            <SavedLayouts mainThreadKey={mainThreadKey} draftId={draftId} />
          ) : ref && project ? (
            <CompareAgents
              thread={ref}
              project={project}
              paneId={paneId}
              sending={sending}
              setSending={setSending}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{gt`Open a chat in this pane first.`}</p>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function SavedLayouts({
  mainThreadKey,
  draftId,
}: {
  mainThreadKey: string | null;
  draftId: string | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const layouts = useChatSplitStore((state) => state.layouts);
  const duplicate = layouts.some((layout) => layout.name === name.trim());
  return (
    <div className="space-y-3">
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mainThreadKey || duplicate || !name.trim()) return;
          useChatSplitStore.getState().saveLayout(name, mainThreadKey, draftId);
          setName("");
        }}
      >
        <Input
          aria-label={gt`Layout name`}
          placeholder={gt`Layout name`}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button
          type="submit"
          disabled={!mainThreadKey || duplicate || !name.trim()}
        >{gt`Save layout`}</Button>
      </form>
      {duplicate && (
        <p className="text-xs text-warning-foreground">{gt`Choose a different layout name.`}</p>
      )}
      {layouts.map((layout) => (
        <div key={layout.name} className="flex items-center gap-1">
          <Button
            variant="outline"
            className="min-w-0 flex-1 justify-start"
            onClick={() => {
              useChatSplitStore.getState().restoreLayout(layout.name);
              if (layout.draftId)
                void navigate({ to: "/draft/$draftId", params: { draftId: layout.draftId } });
              else
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(parseThreadKey(layout.mainThreadKey)),
                });
            }}
          >
            <span className="truncate">{layout.name}</span>
          </Button>
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label={gt`Delete layout ${{ name: layout.name }}`}
            onClick={() => useChatSplitStore.getState().deleteLayout(layout.name)}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
    </div>
  );
}

function CompareAgents({
  thread,
  project,
  paneId,
  sending,
  setSending,
}: {
  thread: ScopedThreadRef;
  project: { projectId: ProjectId; branch: string | null; worktreePath: string | null };
  paneId: string;
  sending: boolean;
  setSending: (busy: boolean) => void;
}) {
  const gt = useGT();
  const { environmentId } = thread;
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const allowed = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const [prompt, setPrompt] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const choices = providers
    .filter(
      (provider) =>
        provider.enabled &&
        provider.installed &&
        (!provider.supportedRuntimeModes ||
          provider.supportedRuntimeModes.includes("approval-required")),
    )
    .flatMap((provider) =>
      provider.models.map((model) => ({
        key: JSON.stringify([provider.instanceId, model.slug]),
        label: `${provider.displayName ?? provider.instanceId} · ${model.name}`,
        selection: { instanceId: provider.instanceId, model: model.slug },
      })),
    );
  const targets = choices.filter((choice) => selected.includes(choice.key));
  const text = prompt.trim();
  const canSend = allowed && text && targets.length >= (errors.length ? 1 : 2) && !sending;
  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    const results = await Promise.allSettled(
      targets.map(async ({ label, selection: modelSelection }) => {
        const threadId = newThreadId();
        const createdAt = new Date().toISOString();
        const title = `${label} · ${text.slice(0, 70)}`.slice(0, 120);
        const settings = {
          modelSelection,
          runtimeMode: "approval-required",
          interactionMode: "default",
          createdAt,
        } as const;
        const result = await start({
          environmentId,
          input: {
            threadId,
            ...settings,
            message: { messageId: newMessageId(), role: "user", text, attachments: [] },
            bootstrap: {
              createThread: {
                ...settings,
                projectId: project.projectId,
                title,
                branch: project.branch,
                worktreePath: project.worktreePath,
              },
            },
          },
        });
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        return threadKey({ environmentId, threadId });
      }),
    );
    const failed: string[] = [];
    const messages: string[] = [];
    const keys: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") keys.push(result.value);
      else {
        const target = targets[index]!;
        failed.push(target.key);
        messages.push(
          `${target.label} · ${result.reason instanceof Error ? result.reason.message : gt`Could not start thread.`}`,
        );
      }
    });
    setSending(false);
    setSelected(failed);
    setErrors(messages);
    const store = useChatSplitStore.getState();
    store.compare(paneId, keys);
    if (!failed.length) {
      store.showPanel(null);
      requestAnimationFrame(() => focusChatPaneContent(useChatSplitStore.getState().focusedPaneId));
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{gt`Select at least two models. New threads share this workspace and require approval for changes.`}</p>
      <Textarea
        aria-label={gt`Prompt`}
        placeholder={gt`Prompt`}
        disabled={sending}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <Input
        aria-label={gt`Search models`}
        placeholder={gt`Search models`}
        disabled={sending}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="max-h-52 overflow-y-auto">
        {choices
          .filter(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase()))
          .map(({ key, label }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
            >
              <input
                type="checkbox"
                disabled={sending}
                checked={selected.includes(key)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, key]
                      : selected.filter((value) => value !== key),
                  )
                }
              />
              {label}
            </label>
          ))}
        {!choices.length && (
          <p className="text-xs text-muted-foreground">{gt`No available models.`}</p>
        )}
      </div>
      {errors.map((error) => (
        <p key={error} role="alert" className="text-xs text-error-foreground">
          {error}
        </p>
      ))}
      <Button
        disabled={!canSend}
        onClick={() => void submit()}
      >{gt`Send to selected models (${{ count: targets.length }})`}</Button>
    </div>
  );
}
