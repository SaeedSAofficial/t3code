import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { AuthFilesystemWriteScope, type EnvironmentId, type ProjectId } from "@t3tools/contracts";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { MAIN_PANE_ID, useChatSplitStore } from "../../chatSplitStore";
import type { ChatMessage } from "../../types";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogHeader, DialogTitle, DialogPanel } from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";
import { appendLesson, lessonsFrom, localDate, overdue } from "./projectMemory.logic";

const script = "scripts/agent/working_memory.py";
const report = "inbox/working-memory/pane-sessions.json";
type Session = { task: string; owner: string; updated: string; status: string };
function sessions(text: string) {
  try {
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (row: unknown): row is Session =>
        typeof row === "object" &&
        row !== null &&
        "task" in row &&
        typeof row.task === "string" &&
        /^[a-zA-Z0-9_-]+$/.test(row.task) &&
        "owner" in row &&
        typeof row.owner === "string" &&
        /^(claude|codex):[a-zA-Z0-9._-]+$/.test(row.owner) &&
        "updated" in row &&
        typeof row.updated === "string" &&
        "status" in row &&
        row.status === "active",
    );
  } catch {
    return [];
  }
}
function projectFiles(environmentId: EnvironmentId, cwd: string) {
  const list = async (directoryPath: string) => {
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.listEntries({ environmentId, input: { cwd, directoryPath } }),
      { reportFailure: false, refresh: true },
    );
    return result._tag === "Success" ? result.value.entries.map((entry) => entry.path) : [];
  };
  const read = async (relativePath: string) => {
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId,
        input: { cwd, relativePath, allowMissing: true },
      }),
      { reportFailure: false, refresh: true },
    );
    return result._tag === "Success" && result.value.exists !== false && !result.value.truncated
      ? result.value
      : null;
  };
  return { list, read };
}
export function ProjectMemory({
  environmentId,
  projectId,
  cwd,
  paneId,
  messages,
  run,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  cwd: string;
  paneId: string;
  messages: readonly ChatMessage[];
  run: (command: string) => void;
}) {
  const gt = useGT();
  const create = useNewThreadHandler();
  const write = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const writable = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const [features, setFeatures] = useState({ memory: false, chief: false, script: false });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("now");
  const [paths, setPaths] = useState<string[]>([]);
  const [file, setFile] = useState({ path: "", original: "", readOnly: true });
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [tasks, setTasks] = useState<Session[]>([]);
  const [selection, setSelection] = useState("");
  const [done, setDone] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- update relative checkpoint ages and date highlights
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const current = tasks.find((t) => t.task === selection) ?? tasks[0];
  const { list, read } = projectFiles(environmentId, cwd);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- discover optional project folders on the connected machine
  useEffect(() => {
    const { list, read } = projectFiles(environmentId, cwd);
    let live = true;
    void (async () => {
      const root = await list("");
      const [agents, claude, scripts] = await Promise.all(
        [".agents/skills", ".claude/skills", "scripts/agent"].map((folder) =>
          root.includes(folder.split("/")[0] ?? "") ? list(folder) : Array<string>(),
        ),
      );
      if (!live) return;
      const hasScript = scripts?.includes(script) ?? false;
      setFeatures({
        memory: root.includes("memory"),
        chief: !!(
          agents?.includes(".agents/skills/chief-of-staff") ||
          claude?.includes(".claude/skills/chief-of-staff")
        ),
        script: hasScript,
      });
      if (hasScript) {
        const result = await read(report);
        if (live) setTasks(sessions(result?.contents ?? ""));
      }
    })();
    return () => {
      live = false;
    };
  }, [environmentId, cwd]);
  const command = (prompt: string) => {
    setOpen(false);
    void create(
      { environmentId, projectId },
      {
        fresh: true,
        prompt,
        beforeNavigate: (threadId) => {
          if (paneId !== MAIN_PANE_ID)
            useChatSplitStore.getState().setThread(paneId, threadKey({ environmentId, threadId }));
        },
      },
    );
  };
  const load = async (path: string) => {
    setBusy(true);
    const result = await read(path);
    const original = result?.contents ?? "";
    setFile({ path, original, readOnly: !result || !!result.readOnly });
    setText(original);
    setNotice(result ? "" : gt`File unavailable or too large`);
    setBusy(false);
  };
  const choose = async (name: string) => {
    setTab(name);
    setPaths([]);
    setText("");
    setFile({ path: "", original: "", readOnly: true });
    setNotice("");
    if (name === "now") return load("memory/NOW.md");
    if (name === "working") {
      setTasks(sessions((await read(report))?.contents ?? ""));
      return;
    }
    setBusy(true);
    const files = (await list("memory/" + name))
      .filter((path) => path.endsWith(".md"))
      .sort()
      .reverse();
    setPaths(files);
    if (files[0] && name !== "snapshots") await load(files[0]);
    else setBusy(false);
  };
  const save = async (contents: string) => {
    if (!writable || file.readOnly || busy || !(tab === "now" || tab === "cycle")) return;
    setBusy(true);
    const fresh = await read(file.path);
    if (!fresh || fresh.contents !== file.original || fresh.readOnly) {
      setNotice(gt`File changed. Reload before saving.`);
      setBusy(false);
      return;
    }
    const result = await write({
      environmentId,
      input: { cwd, relativePath: file.path, contents },
    });
    if (result._tag === "Success") {
      setFile({ ...file, original: contents });
      setText(contents);
      setNotice(gt`Saved`);
    } else setNotice(gt`Save failed`);
    setBusy(false);
  };
  const show = (name: string) => {
    setOpen(true);
    void choose(name);
  };
  const refresh = () => {
    run(
      // Pipe through Python so the file is UTF-8 in every shell (PowerShell `>` writes UTF-16).
      "python -I scripts/agent/working_memory.py sessions | python -I -c \"import sys,pathlib;p=pathlib.Path('" +
        report +
        "');p.parent.mkdir(parents=True,exist_ok=True);p.write_text(sys.stdin.read(),encoding='utf-8')\"",
    );
    setNotice(gt`After the command finishes, reopen Working to refresh.`);
  };
  const editable = writable && !file.readOnly && (tab === "now" || tab === "cycle");
  const labels = [
    ["working", gt`Working`],
    ["now", gt`Now`],
    ["cycle", gt`Cycle`],
    ["long-term", gt`Long-term`],
    ["snapshots", gt`Snapshots`],
  ] as const;
  const lessons = messages
    .filter((m) => m.role === "assistant" && !m.streaming)
    .flatMap((m) => lessonsFrom(m.text));
  return (
    <>
      {features.chief && (
        <Button size="xs" variant="ghost" onClick={() => command("brief")}>{gt`Brief`}</Button>
      )}
      {features.memory && (
        <Button size="xs" variant="ghost" onClick={() => show("now")}>{gt`Memory`}</Button>
      )}
      {features.script && (
        <Button size="xs" variant="ghost" onClick={() => show("working")}>
          {current
            ? current.task +
              " / " +
              current.owner +
              " / " +
              Math.max(
                0,
                Math.floor((now - Date.parse(current.updated.replace(" ", "T") + "Z")) / 60000),
              ) +
              "m"
            : gt`Checkpoint`}
        </Button>
      )}
      {!features.memory && (
        <Button size="xs" variant="ghost" onClick={() => command("handoff")}>{gt`Handoff`}</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="w-full max-w-3xl">
          <DialogHeader>
            <DialogTitle>{gt`Project memory`}</DialogTitle>
          </DialogHeader>
          <DialogPanel className="flex flex-col">
            <div className="flex flex-wrap gap-1">
              {(features.chief
                ? ["brief", "decide", "delegate", "park", "weekly", "handoff"]
                : ["handoff"]
              ).map((action) => (
                <Button key={action} size="xs" onClick={() => command(action)}>
                  {action}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {labels.map(([id, label]) => (
                <Button
                  key={id}
                  size="xs"
                  disabled={busy || text !== file.original}
                  variant={id === tab ? "default" : "ghost"}
                  onClick={() => void choose(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {tab === "working" ? (
              features.script ? (
                <>
                  <Button
                    disabled={!writable}
                    onClick={refresh}
                  >{gt`Run sessions in terminal`}</Button>
                  {tasks.map((task) => (
                    <Button key={task.task} variant="ghost" onClick={() => setSelection(task.task)}>
                      {task.task} / {task.owner} / {task.updated} UTC
                    </Button>
                  ))}
                  {current && (
                    <>
                      <Button
                        onClick={() =>
                          run(
                            "python -I " +
                              script +
                              " context " +
                              current.task +
                              " " +
                              current.owner,
                          )
                        }
                      >{gt`Show context in terminal`}</Button>
                      <Input
                        placeholder={gt`Completed`}
                        value={done}
                        onChange={(e) => setDone(e.target.value)}
                      />
                      <Input
                        placeholder={gt`Next step`}
                        value={next}
                        onChange={(e) => setNext(e.target.value)}
                      />
                      <Button
                        disabled={
                          !writable ||
                          ![done, next].every((value) => /^[\p{L}\p{N} .,_-]{1,600}$/u.test(value))
                        }
                        onClick={() =>
                          run(
                            "python -I " +
                              script +
                              " checkpoint " +
                              current.task +
                              " " +
                              current.owner +
                              ' --done "' +
                              done +
                              '" --next "' +
                              next +
                              '"',
                          )
                        }
                      >{gt`Checkpoint`}</Button>
                    </>
                  )}
                </>
              ) : (
                gt`not available`
              )
            ) : (
              <>
                {tab !== "cycle" &&
                  paths.map((path) => (
                    <Button variant="ghost" size="xs" key={path} onClick={() => void load(path)}>
                      {path}
                    </Button>
                  ))}
                {file.path && (
                  <>
                    <span>{file.path}</span>
                    {tab === "now" && text.length > 6000 && (
                      <strong className="text-warning-foreground">{gt`Over 6,000 characters`}</strong>
                    )}
                    {tab === "cycle" && (
                      <div>
                        {overdue(text, localDate(new Date(now))).map((date) => (
                          <mark key={date}>{date} </mark>
                        ))}
                      </div>
                    )}
                    <Textarea
                      className="min-h-64"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      readOnly={!editable || busy}
                    />
                    {editable && (
                      <Button
                        disabled={busy || file.original === text}
                        onClick={() => void save(text)}
                      >{gt`Save`}</Button>
                    )}
                    {tab === "cycle" && (
                      <>
                        <strong>{gt`Lessons`}</strong>
                        {[...new Set(lessons)].map((lesson) => (
                          <div key={lesson}>
                            {lesson}
                            <Button
                              disabled={
                                !editable ||
                                busy ||
                                text !== file.original ||
                                appendLesson(text, lesson) === text
                              }
                              onClick={() => void save(appendLesson(text, lesson))}
                            >{gt`Append to cycle`}</Button>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                )}
              </>
            )}
            {notice && <p role="status">{notice}</p>}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
