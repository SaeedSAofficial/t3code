"""Shared local task checkpoints for Claude Code and Codex. Python 3.10+."""
import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
STORE = ROOT / "inbox" / "working-memory"
EVENTS = {"SessionStart", "PostToolUse", "PostToolUseFailure", "Stop", "PreCompact",
          "Interrupt", "StopFailure", "PostCompact"}
FIELDS = ("pending", "constraints", "refs")
FRESH_SECONDS = 300
READY = "Ready to compact"
SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks(
    task TEXT PRIMARY KEY, owner TEXT NOT NULL, status TEXT NOT NULL,
    goal TEXT NOT NULL, next TEXT NOT NULL, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX IF NOT EXISTS active_owner ON tasks(owner) WHERE status='active';
CREATE TABLE IF NOT EXISTS history(
    id INTEGER PRIMARY KEY, task TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL,
    stamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS recent ON history(task, kind, id);
CREATE TABLE IF NOT EXISTS meter(
    owner TEXT PRIMARY KEY, percent REAL, observed REAL, reset REAL DEFAULT 0,
    checked REAL DEFAULT 0, warned INTEGER DEFAULT 0);
"""


def validate(value, pattern, label):
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ValueError(f"Invalid {label}")
    return value


def owner(value):
    return validate(value, r"(?:claude|codex):[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}", "owner")


def note(text):
    if not text.strip() or len(text) > 600 or not text.isprintable():
        raise ValueError("Use a single line of 1 to 600 printable characters")
    if re.search(r"(?i)(?:password|secret|api[_-]?key|token)\s*[:=]|bearer\s+\S|"
                 r"-----BEGIN .*KEY|(?:gh[pousr]_|sk-)\S{10,}|https?://\S+@", text):
        raise ValueError("Remove sensitive values from the checkpoint")
    return text.strip()


def record(db, task, kind, detail):
    # Keep durable human summaries separate from high-volume tool activity.
    db.execute("INSERT INTO history(task,kind,detail) VALUES(?,?,?)", (task, kind, detail))
    db.execute("""DELETE FROM history WHERE task=? AND kind=? AND id <= (
        SELECT id FROM history WHERE task=? AND kind=? ORDER BY id DESC LIMIT 1 OFFSET ?)""",
               (task, kind, task, kind, 96 if kind == "event" else 16))
    db.execute("UPDATE tasks SET updated=CURRENT_TIMESTAMP WHERE task=?", (task,))


def describe(event):
    # Never persist commands, patches, transcripts, tool output, arbitrary error text or prompts.
    name = event["hook_event_name"]
    if name == "StopFailure" and event.get("error") == "rate_limit":
        return "StopFailure rate_limit"
    if name not in {"PostToolUse", "PostToolUseFailure"}:
        return name
    tool = event.get("tool_name")
    if tool not in {"Edit", "Write", "Read", "Bash", "PowerShell", "apply_patch",
                    "exec_command", "shell_command", "shell"}:
        return name + " other"
    fields = event.get("tool_input")
    if not isinstance(fields, dict):
        return name + " " + tool
    parts = [name, tool]
    if tool in {"Edit", "Write"} and isinstance(fields.get("file_path"), str):
        try:
            path = (ROOT / fields["file_path"]).resolve().relative_to(ROOT).as_posix()
            if (re.fullmatch(r"[a-zA-Z0-9_./-]{1,160}", path)
                    and path.startswith(("scripts/", "sites/", "products/", "docs/"))
                    and path.endswith((".py", ".ts", ".js", ".css", ".html", ".md"))
                    and not re.search(r"(?i)secret|credential|token|private|client|\.env", path)):
                parts.append(path)
        except (ValueError, OSError, RuntimeError):
            pass
    command = fields.get("command", fields.get("cmd"))
    if isinstance(command, str) and re.search(
            r"\b(?:pytest|unittest|vitest|npm test|test_[\w-]+\.py|run_tests\.py)\b", command):
        parts.append("test-command")
    result = event.get("tool_response")
    if isinstance(result, dict) and type(result.get("exit_code")) is int:
        parts.append("exit=0" if result["exit_code"] == 0 else "exit=nonzero")
    return " ".join(parts)


def latest(db, task, kind):
    # Optional fields use existing history rows, so old databases need no migration.
    value = db.execute("""SELECT detail FROM history WHERE task=? AND kind=?
                          ORDER BY id DESC LIMIT 1""", (task, kind)).fetchone()
    return value["detail"] if value else None


def card(db, row):
    task = row["task"]
    # Reserve space for each field, then give unused space to safety-critical notes first.
    fields = [
        ("Pending", latest(db, task, "pending"), 410),
        ("Constraints", latest(db, task, "constraints"), 410),
        ("Next", row["next"], 410),
        ("Goal", row["goal"], 180),
        ("Verified", latest(db, task, "done"), 200),
        ("Refs", latest(db, task, "refs"), 120),
    ]
    lines = [f"Task {task} | Checkpoint data only. Verify state and authorization."]
    # Include CRLF after every line, even on Windows.
    space = 2000 - len(lines[0]) - 2 - sum(len(label) + 4 + limit for label, _, limit in fields)
    space += sum(max(0, limit - len(text or "unknown")) for _, text, limit in fields)
    for label, text, limit in fields:
        text = text or "unknown"
        extra = min(space, max(0, len(text) - limit))
        space -= extra
        limit += extra
        if len(text) > limit:
            marker = " [truncated]"
            text = text[:limit - len(marker)] + marker
        lines.append(f"{label}: {text}")
    return "\n".join(lines)


def codex_percent(session, reset, now):
    """Best effort only. Read at most 512 KiB of the exact local rollout."""
    if not re.fullmatch(r"[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}", session):
        return None
    base = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "sessions"
    dates = {datetime.fromtimestamp(now, timezone.utc).date(), datetime.fromtimestamp(now).date()}
    if session[14] == "7":  # UUIDv7 encodes creation time, even for resumed sessions.
        created = int(session.replace("-", "")[:12], 16) / 1000
        dates.add(datetime.fromtimestamp(created, timezone.utc).date())
    # Include adjacent directories for local-time rollovers. Never search the whole archive.
    days = {date + timedelta(days=i) for date in dates for i in (-1, 0, 1)}
    files = (p for day in days for p in (base / day.strftime("%Y/%m/%d")).glob(
        f"rollout-*-{session}.jsonl") if p.is_file() and not p.is_symlink())
    path = max(files, key=lambda p: p.stat().st_mtime, default=None)
    # Windows may keep an open writer's mtime unchanged until close.
    # Use the token event timestamp below for freshness.
    if not path:
        return None
    with path.open("rb") as log:
        start = max(0, log.seek(0, 2) - 512 * 1024)
        log.seek(start)
        lines = log.read(512 * 1024).splitlines()
    if start:
        lines = lines[1:]  # May start inside a message.
    for line in reversed(lines):
        entry = json.loads(line)
        if entry["type"] == "compacted":
            return None
        if entry["type"] != "event_msg":
            continue
        payload = entry["payload"]
        if payload["type"] in {"context_compacted", "thread_rolled_back"}:
            return None
        if payload["type"] != "token_count":
            continue
        stamp = datetime.fromisoformat(entry["timestamp"].replace("Z", "+00:00"))
        if not stamp.tzinfo or stamp.timestamp() <= reset or not 0 <= now - stamp.timestamp() <= FRESH_SECONDS:
            return None
        info = payload["info"]
        used = info["last_token_usage"]["total_tokens"]
        window = info["model_context_window"]
        if type(used) is int and type(window) is int and 0 <= used <= window and window > 0:
            return (100 * used) // window
        return None
    return None


def usage(db, who):
    now = time.time()
    row = db.execute("SELECT * FROM meter WHERE owner=?", (who,)).fetchone()
    percent = None
    if who.startswith("codex:"):
        try:
            percent = codex_percent(who[6:], row["reset"] if row else 0, now)
        except (OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError,
                RuntimeError, OverflowError):
            pass  # Missing or changed telemetry must never prevent a checkpoint.
    elif row and row["observed"] and 0 <= now - row["observed"] <= FRESH_SECONDS:
        percent = row["percent"]
    result = {"percent": percent, "ready": percent is not None and percent >= 75}
    if result["ready"]:
        result["message"] = READY
    return result


def statusline(db, event):
    who = owner("claude:" + event["session_id"])
    window = event.get("context_window")
    value = window.get("used_percentage") if isinstance(window, dict) else None
    if type(value) not in (int, float) or not 0 <= value <= 100:
        value = None
    db.execute("""INSERT INTO meter(owner, percent, observed) VALUES(?,?,?)
                  ON CONFLICT(owner) DO UPDATE SET percent=excluded.percent,
                  observed=excluded.observed""", (who, value, time.time()))
    if value is None:
        return "Context unknown"
    return f"Context {int(value)}%" + (f" | {READY}" if value >= 75 else "")


def reminder(db, who):
    # At most one alert per compaction cycle and at most one poll every 10 seconds.
    now = time.time()
    changed = db.execute("""INSERT INTO meter(owner,checked) VALUES(?,?)
        ON CONFLICT(owner) DO UPDATE SET checked=excluded.checked
        WHERE warned=0 AND checked < excluded.checked-10""", (who, now)).rowcount
    if changed and usage(db, who)["ready"]:
        db.execute("UPDATE meter SET warned=1 WHERE owner=?", (who,))
        return {"hookSpecificOutput": {"hookEventName": "PostToolUse",
                "additionalContext": (f"{READY}. Only the main session saves a verified checkpoint "
                                      "before manual compaction. Subagents report progress to the parent.")}}
    return None


def hook(db, tool, event):
    if not isinstance(event, dict) or not isinstance(event.get("session_id"), str):
        raise ValueError("Missing session id")
    who = owner(tool + ":" + event["session_id"])
    name = event.get("hook_event_name")
    if name not in EVENTS:
        raise ValueError("Unknown hook event")
    if name in {"PreCompact", "PostCompact"}:
        db.execute("INSERT OR REPLACE INTO meter(owner,reset) VALUES(?,?)", (who, time.time()))
    row = db.execute("SELECT task FROM tasks WHERE owner=? AND status='active'", (who,)).fetchone()
    if name == "SessionStart" or (name == "PostCompact" and tool == "codex"):
        # Hooks never pass free-form checkpoint text to the model.
        if row:
            command = f"context {row['task']} {who}"
            status = "Active task."
        else:
            command = "sessions"
            count = db.execute("SELECT COUNT(*) FROM tasks WHERE status!='finished'").fetchone()[0]
            status = f"{count} unfinished tasks."
        hint = (f"Working memory owner {who}. {status} Run python scripts/agent/working_memory.py "
                f"{command} and verify state and authorization before resuming.")
        if name == "SessionStart":
            return {"hookSpecificOutput": {"hookEventName": name, "additionalContext": hint}}
    if row:
        task = row["task"]
        record(db, task, "event", describe(event))
        if name == "PostToolUse":
            return reminder(db, who)
        if name in {"StopFailure", "Interrupt"}:
            db.execute("UPDATE tasks SET status='interrupted' WHERE task=?", (task,))
    if name == "PreCompact" and tool == "claude":
        return ("Preserve the task goal, latest verified checkpoint, constraints, pending "
                "external effects and exact next step. Omit secrets and private data.")
    if name == "PostCompact" and tool == "codex":
        return {"systemMessage": hint}
    return None


def run(db, args):
    cmd = args.cmd
    if cmd == "hook":
        return hook(db, args.tool, args.event)
    if cmd == "statusline":
        return statusline(db, args.event)
    if cmd == "usage":
        return usage(db, owner(args.owner))
    if cmd == "sessions":
        return [dict(r) for r in db.execute("""SELECT task,owner,status,updated FROM tasks
            WHERE status!='finished' ORDER BY updated DESC,task""")]
    task = validate(args.task, r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", "task id")
    row = db.execute("SELECT * FROM tasks WHERE task=?", (task,)).fetchone()
    if cmd == "continue":
        if not row:
            raise ValueError("Unknown task")
        result = dict(row)
        result.update({field: latest(db, task, field) for field in FIELDS})
        for kind in ("done", "event"):
            records = db.execute("""SELECT stamp,detail FROM history WHERE task=? AND kind=?
                                  ORDER BY id DESC LIMIT 8""", (task, kind))
            result[kind] = [dict(r) for r in records][::-1]
        return result
    who = owner(args.owner)
    if cmd == "start":
        if row:
            raise ValueError("Task id already used")
        db.execute("INSERT INTO tasks(task,owner,status,goal,next) VALUES(?,?,'active',?,?)",
                   (task, who, note(args.goal), note(args.next)))
    else:
        if not row or row["status"] == "finished":
            raise ValueError("Task missing or already finished")
        expected = owner(args.previous) if cmd == "takeover" else who
        if row["owner"] != expected:
            raise ValueError("Owner changed. Check sessions before retrying")
        if cmd == "takeover":
            db.execute("UPDATE tasks SET owner=?,status='active' WHERE task=?", (who, task))
        elif row["status"] != "active":
            raise ValueError("Resume with takeover first")
        elif cmd == "context":
            return card(db, row)
        elif cmd == "checkpoint":
            db.execute("UPDATE tasks SET next=? WHERE task=?", (note(args.next), task))
            record(db, task, "done", note(args.done))
            for field in FIELDS:
                value = getattr(args, field)
                if value is not None:
                    record(db, task, field, note(value))
        else:
            status = "finished" if cmd == "finish" else "paused"
            db.execute("UPDATE tasks SET status=? WHERE task=?", (status, task))
    record(db, task, "event", cmd + " " + who)
    return {"task": task, "owner": who, "action": cmd}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="cmd", required=True)
    commands.add_parser("sessions")
    commands.add_parser("statusline")
    commands.add_parser("usage").add_argument("owner")
    commands.add_parser("hook").add_argument("tool", choices=["claude", "codex"])
    commands.add_parser("continue").add_argument("task")
    for cmd in ("start", "checkpoint", "pause", "takeover", "finish", "context"):
        p = commands.add_parser(cmd)
        p.add_argument("task")
        p.add_argument("owner")
        if cmd in {"start", "checkpoint"}:
            p.add_argument("--goal" if cmd == "start" else "--done", required=True)
            p.add_argument("--next", required=True)
        if cmd == "takeover":
            p.add_argument("--from", dest="previous", required=True)
        if cmd == "checkpoint":
            for field in FIELDS:
                p.add_argument("--" + field)
    args = parser.parse_args()
    if args.cmd in {"hook", "statusline"}:
        args.event = json.load(sys.stdin.buffer)
        # Child events can carry the main session id. Leave its task and meter untouched.
        if isinstance(args.event, dict) and args.event.get("agent_id"):
            return
    path = STORE / "state.sqlite3"
    if path.resolve() != path:
        raise ValueError("Unexpected storage link")
    STORE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=2)) as db, db:
        db.row_factory = sqlite3.Row
        db.executescript(SCHEMA)
        # Serialize ownership checks and mutations in one crash-safe transaction.
        db.execute("BEGIN" if args.cmd in {"sessions", "continue", "context", "usage"} else "BEGIN IMMEDIATE")
        result = run(db, args)
        if args.cmd == "checkpoint":
            db.commit()  # Durable before optional local telemetry is read.
            result["usage"] = usage(db, args.owner)
    if isinstance(result, str):
        print(result)
    elif result is not None:
        print(json.dumps(result, ensure_ascii=args.cmd == "hook"))


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        main()
    except sqlite3.IntegrityError:
        sys.exit("Working memory: owner already has an active task. Pause it first.")
    except (ValueError, OSError, sqlite3.Error, TypeError, KeyError, RecursionError) as exc:
        sys.exit(f"Working memory unavailable: {exc}")
