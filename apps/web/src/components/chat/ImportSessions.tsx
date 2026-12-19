import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  AuthOrchestrationOperateScope,
  CommandId,
  type AgentSessionSummary,
  type EnvironmentId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useContext, useState } from "react";
import { useChatSplitStore } from "../../chatSplitStore";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { newProjectId } from "../../lib/utils";
import {
  resolveOnboardingProjectId,
  splitOnboardingProjectPath,
} from "../../onboarding/projectImport.logic";
import { agentSessionList, agentSessionCopy } from "../../state/agentSessions";
import { readProjects } from "../../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironmentIdentities,
  usePrimaryEnvironmentId,
} from "../../state/environments";
import { projectEnvironment } from "../../state/projects";
import { useEnvironmentsWithScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog";
import { toastManager } from "../ui/toast";

export function ImportSessions({ openThread }: { openThread: (ref: ScopedThreadRef) => void }) {
  const gt = useGT();
  const connected = useConnectedEnvironmentIds();
  const identities = useEnvironmentIdentities();
  const primary = usePrimaryEnvironmentId();
  const allowed = useEnvironmentsWithScope(
    connected.map((environmentId) => ({ environmentId })),
    AuthOrchestrationOperateScope,
  );
  const machines = identities.filter((machine) => allowed.has(machine.environmentId));
  const [selected, select] = useState(primary);
  const environmentId =
    machines.find((machine) => machine.environmentId === selected)?.environmentId ??
    machines[0]?.environmentId;
  const [busy, setBusy] = useState(false);
  const close = () => useChatSplitStore.getState().showPanel(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup finalFocus={false}>
        <DialogHeader>
          <DialogTitle>{gt`Import sessions`}</DialogTitle>
          <DialogDescription>{gt`Copy a Claude Code or Codex conversation into its project. The original stays unchanged.`}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {machines.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1">
              {machines.map((machine) => (
                <Button
                  size="xs"
                  key={machine.environmentId}
                  disabled={busy}
                  variant={machine.environmentId === environmentId ? "secondary" : "ghost-muted"}
                  onClick={() => select(machine.environmentId)}
                >
                  {machine.label}
                </Button>
              ))}
            </div>
          )}
          {environmentId ? (
            <Sessions
              key={environmentId}
              environmentId={environmentId}
              busy={busy}
              setBusy={setBusy}
              onOpen={(ref) => {
                close();
                openThread(ref);
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{gt`Connect to a machine with permission to start threads.`}</p>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function Sessions({
  environmentId,
  busy,
  setBusy,
  onOpen,
}: {
  environmentId: EnvironmentId;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onOpen: (ref: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const registry = useContext(RegistryContext);
  const [pages, setPages] = useState([0]);
  const [pending, setPending] = useState<string | null>(null);
  const query = agentSessionList({ environmentId, input: { offset: pages.at(-1)! } });
  const result = useAtomValue(query);
  const data = AsyncResult.getOrElse(result, () => null);
  const create = useAtomCommand(projectEnvironment.create);
  const copy = useAtomCommand(agentSessionCopy);
  const importSession = async (session: AgentSessionSummary) => {
    if (busy) return;
    setBusy(true);
    setPending(session.selection.filePath);
    try {
      let projectId = resolveOnboardingProjectId(readProjects(), environmentId, session);
      if (!projectId) {
        projectId = newProjectId();
        const created = await create({
          environmentId,
          input: {
            projectId,
            commandId: CommandId.make(`session:project:create:${projectId}`),
            title: splitOnboardingProjectPath(session.path).name,
            workspaceRoot: session.path,
            createWorkspaceRootIfMissing: false,
            defaultModelSelection: null,
          },
        });
        if (created._tag !== "Success") return;
      }
      const copied = await copy({
        environmentId,
        input: { projectId, expectedWorkspaceRoot: session.path, selection: session.selection },
      });
      if (copied._tag !== "Success") return;
      const { threadId, continuation } = copied.value;
      if (!threadId) {
        toastManager.add({
          type: "error",
          title: gt`Could not import this session. Refresh and try again.`,
        });
        return;
      }
      if (continuation === "context")
        toastManager.add({
          type: "info",
          title: gt`Your next message starts a new session with the imported history.`,
        });
      onOpen({ environmentId, threadId });
    } finally {
      setBusy(false);
      setPending(null);
    }
  };
  const loading = result.waiting || result._tag === "Initial";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1">
        <Button
          variant="ghost-muted"
          size="xs"
          disabled={loading || busy}
          onClick={() => registry.refresh(query)}
        >
          <RefreshCwIcon />
          {gt`Refresh`}
        </Button>
        <span className="flex-1" />
        {pages.length > 1 && (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => setPages(pages.slice(0, -1))}
          >{gt`Newer`}</Button>
        )}
        {data?.nextOffset != null && (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => setPages([...pages, data.nextOffset!])}
          >{gt`Older`}</Button>
        )}
      </div>
      {result._tag === "Failure" ? (
        <p role="alert" className="text-sm text-destructive">{gt`Could not list sessions.`}</p>
      ) : loading && !data ? (
        <p className="text-sm text-muted-foreground">{gt`Scanning sessions…`}</p>
      ) : (
        !data?.sessions.length && (
          <p className="text-sm text-muted-foreground">{gt`No sessions found.`}</p>
        )
      )}
      {data?.truncated && (
        <p className="text-xs text-muted-foreground">{gt`Scan limit reached. Some projects or conversations may be missing.`}</p>
      )}
      <div className="max-h-[50vh] divide-y divide-border/60 overflow-y-auto">
        {data?.sessions.map((session) => (
          <div
            key={session.selection.filePath}
            className="flex min-w-0 items-center gap-3 py-3 pr-1"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                <span className="font-medium">
                  {session.provider === "codex" ? "Codex" : "Claude Code"}
                </span>
                <time className="text-muted-foreground" dateTime={session.updatedAt}>
                  {date.format(new Date(session.updatedAt))}
                </time>
              </div>
              <p className="mt-1 line-clamp-2 text-sm [overflow-wrap:anywhere]">
                {session.firstPrompt}
              </p>
              <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {session.path}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void importSession(session)}
            >
              {pending === session.selection.filePath ? gt`Importing…` : gt`Import`}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
