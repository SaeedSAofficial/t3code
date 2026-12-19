"""Exercise the actual hook and CLI in fresh, isolated checkouts."""
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


SOURCE = Path(__file__).resolve().with_name("working_memory.py")
ROOT = SOURCE.parents[2]
TASK = "rehearsal"
CLAUDE = "claude:abc"
CODEX = "codex:def"
LIVE = "codex:0199a551-8a12-7c45-8423-99a4abd56789"
PROBE = "UNTRUSTED_TEXT_MUST_NEVER_LAND_IN_MEMORY"


class WorkingMemory(unittest.TestCase):
    def setUp(self):
        self.assertTrue(SOURCE.is_file(), "Missing working memory CLI and hook handler")
        tmp = tempfile.TemporaryDirectory(prefix="working memory ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.state = self.root / "inbox" / "working-memory"
        script = self.root / "scripts" / "agent" / SOURCE.name
        script.parent.mkdir(parents=True)
        shutil.copyfile(SOURCE, script)
        self.cmd = [sys.executable, "-I", str(script)]
        self.home = self.root / "codex-home"
        self.env = dict(os.environ, CODEX_HOME=str(self.home))

    def cli(self, *args, event=None, ok=True):
        result = subprocess.run(
            self.cmd + list(args), cwd=self.root, capture_output=True, env=self.env,
            input=json.dumps(event) if event is not None else "",
            text=True, encoding="utf-8", timeout=15,
        )
        self.assertEqual(result.returncode == 0, ok, (args, result.stdout, result.stderr))
        self.assertNotIn("Traceback", result.stderr)
        return result.stdout

    def hook(self, owner, name, **fields):
        tool, session = owner.split(":")
        return self.cli("hook", tool, event=dict(
            session_id=session, hook_event_name=name, cwd=str(self.root), **fields))

    def start(self, task=TASK, owner=CLAUDE):
        self.cli("start", task, owner, "--goal", "verify drafts", "--next", "check email")

    def test_save_pause_transfer_and_finish(self):
        self.start()
        self.cli("checkpoint", TASK, CLAUDE, "--done", "email verified", "--next", "verify rejection")
        self.cli("pause", TASK, CLAUDE)
        self.assertIn(TASK, self.cli("sessions"))
        self.cli("takeover", TASK, CODEX, "--from", CLAUDE)
        restored = self.cli("continue", TASK)
        for marker in ("verify drafts", "email verified", "verify rejection", CODEX):
            self.assertIn(marker, restored)
        self.cli("finish", TASK, CODEX)
        self.assertNotIn(TASK, self.cli("sessions"))

    def test_concurrent_takeover_has_one_winner(self):
        self.start()
        candidates = [CODEX, "codex:ghi"]
        processes = [subprocess.Popen(
            self.cmd + ["takeover", TASK, owner, "--from", CLAUDE],
            cwd=self.root, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ) for owner in candidates]
        for proc in processes:
            proc.communicate(timeout=15)
        winners = [owner for owner, proc in zip(candidates, processes) if proc.returncode == 0]
        self.assertEqual(len(winners), 1)
        self.assertIn(winners[0], self.cli("continue", TASK))
        self.cli("finish", TASK, CLAUDE, ok=False)

    def test_lost_process_without_stop_hook(self):
        self.start(owner=CODEX)
        self.cli("checkpoint", TASK, CODEX, "--done", "draft created", "--next", "inspect preview")
        # A separate process opens the checkout without any handoff or Stop event.
        self.assertNotIn(TASK, self.hook(CLAUDE, "SessionStart", source="startup"))
        self.cli("takeover", TASK, CLAUDE, "--from", CODEX)
        self.assertIn("inspect preview", self.cli("continue", TASK))

    def test_rate_limit_and_private_tool_content(self):
        self.start()
        marker = "RAW_SECRET_PROBE_321"
        self.hook(CLAUDE, "PostToolUse", tool_name="Bash",
                  tool_input={"command": marker}, tool_response={"stdout": marker})
        self.hook(CLAUDE, "StopFailure", error="rate_limit", error_details=marker)
        self.assertIn("interrupt", self.cli("continue", TASK).lower())
        self.assertNotIn(TASK, self.hook(CODEX, "SessionStart", source="startup"))
        self.assertTrue(self.state.is_dir())
        for path in self.state.rglob("*"):
            if path.is_file():
                self.assertNotIn(marker.encode(), path.read_bytes(), path)

    def test_context_card_tracks_latest_checkpoint(self):
        self.start()
        self.cli("checkpoint", TASK, CLAUDE, "--done", "obsolete step", "--next", "obsolete plan",
                 "--constraints", "draft only", "--refs", "ticket 12", "--pending", "await reply")
        self.cli("checkpoint", TASK, CLAUDE, "--done", "preview verified", "--next", "check vote")
        self.hook(CLAUDE, "PostToolUse", tool_name="Read")
        card = self.cli("context", TASK, CLAUDE)
        for marker in ("verify drafts", "preview verified", "check vote", "draft only",
                       "ticket 12", "await reply"):
            self.assertIn(marker, card)
        self.assertNotIn("obsolete", card)
        self.assertNotIn("PostToolUse", card)
        self.assertLessEqual(len(card.rstrip()), 2000)

    def test_card_remains_bounded(self):
        self.cli("start", TASK, CLAUDE, "--goal", "a" * 600, "--next", "check")
        self.cli("checkpoint", TASK, CLAUDE, "--done", "b" * 600, "--next", "c" * 600,
                 "--constraints", "d" * 600, "--refs", "e" * 600, "--pending", "f" * 600)
        card = self.cli("context", TASK, CLAUDE)
        self.assertLessEqual(len(card.rstrip()), 2000)
        for marker in "abcdef":
            self.assertIn(marker * 10, card)

    def test_context_requires_current_active_owner(self):
        self.start()
        self.assertIn("verify drafts", self.cli("context", TASK, CLAUDE))
        self.cli("pause", TASK, CLAUDE)
        self.cli("context", TASK, CLAUDE, ok=False)
        self.cli("takeover", TASK, CODEX, "--from", CLAUDE)
        self.assertNotIn("verify drafts", self.cli("context", TASK, CLAUDE, ok=False))
        self.assertIn("verify drafts", self.cli("context", TASK, CODEX))
        self.cli("finish", TASK, CODEX)
        self.cli("context", TASK, CODEX, ok=False)

    def test_startup_scopes_task_hints_to_owner(self):
        self.start()
        self.cli("start", "otherjob", CODEX, "--goal", "review evidence", "--next", "check proof")
        owned = self.hook(CLAUDE, "SessionStart", source="startup")
        self.assertIn(f"context {TASK} {CLAUDE}", owned)
        unowned = self.hook("codex:xyz", "SessionStart", source="startup")
        self.assertIn("sessions", unowned)
        self.assertRegex(unowned, r"\b2\b")
        self.assertNotIn(TASK, unowned)
        for marker in ("otherjob", CODEX, "verify drafts", "review evidence", "check proof"):
            self.assertNotIn(marker, owned + unowned)

    def test_compaction_recovers_without_injecting_notes(self):
        for agent in (CLAUDE, CODEX):
            task = agent.split(":")[0] + "job"
            self.start(task=task, owner=agent)
            pre = self.hook(agent, "PreCompact", trigger="auto")
            post = self.hook(agent, "PostCompact", trigger="auto", compact_summary="raw summary")
            self.assertIn("PostCompact", self.cli("continue", task))
            if agent == CLAUDE:
                self.assertRegex(pre.lower(), r"checkpoint|context")
                hint = self.hook(agent, "SessionStart", source="compact")
            else:
                hint = post
            self.assertIn(f"context {task} {agent}", hint)
            for marker in ("verify drafts", "check email", "raw summary"):
                self.assertNotIn(marker, pre + post + hint)

    def check_usage(self, owner, percent):
        value = json.loads(self.cli("usage", owner))
        self.assertEqual(value["percent"], percent)
        self.assertIs(value["ready"], percent is not None and percent >= 75)

    def test_unknown_usage(self):
        self.check_usage(CLAUDE, None)
        self.check_usage(CODEX, None)
        self.start()
        self.assert_checkpoint(CLAUDE, None)

    def assert_checkpoint(self, owner, percent):
        out = self.cli("checkpoint", TASK, owner, "--done", "saved", "--next", "wait for review")
        self.assertIn("usage", out.lower())
        self.assertEqual("Ready to compact" in out, percent is not None and percent >= 75)
        if percent is not None:
            self.assertIn(str(percent), out)
        self.assertIn("wait for review", self.cli("context", TASK, owner))

    def no_raw_data(self):
        for path in self.state.rglob("*"):
            if path.is_file():
                self.assertNotIn(PROBE.encode(), path.read_bytes(), path)

    def test_claude_threshold_and_reset(self):
        self.start()
        for percent in (74, 75):
            status = self.cli("statusline", event={
                "session_id": "abc", "context_window": {"used_percentage": percent},
                "model": {"display_name": PROBE}, "transcript_path": PROBE,
            })
            self.assertNotIn(PROBE, status)
            self.check_usage(CLAUDE, percent)
            self.check_usage("claude:other", None)
            self.assert_checkpoint(CLAUDE, percent)
        self.hook(CLAUDE, "PostCompact", trigger="manual")
        self.check_usage(CLAUDE, None)
        self.cli("statusline", event={"session_id": "abc", "context_window": {"used_percentage": 101}})
        self.check_usage(CLAUDE, None)
        self.no_raw_data()

    def rollout(self, owner, tokens, age=0):
        now = datetime.now(timezone.utc)
        stamp = (now - timedelta(days=age)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        path = self.home / "sessions" / now.strftime("%Y/%m/%d")
        path.mkdir(parents=True, exist_ok=True)
        session = owner.split(":")[1]
        log = path / f"rollout-{now:%Y-%m-%dT%H-%M-%S}-{session}.jsonl"
        with log.open("a", encoding="utf-8") as file:
            for payload in (
                {"type": "token_count", "info": {"model_context_window": 100000,
                 "last_token_usage": {"total_tokens": tokens},
                 "total_token_usage": {"total_tokens": 999999}}},
                {"type": "agent_message", "message": PROBE},
            ):
                print(json.dumps({"timestamp": stamp, "type": "event_msg", "payload": payload}), file=file)
        os.utime(log, (now.timestamp(), now.timestamp()))

    def test_codex_stale_and_session_mismatch(self):
        self.start(owner=LIVE)
        self.rollout(LIVE.replace("6789", "6790"), 90000)
        self.check_usage(LIVE, None)
        self.rollout(LIVE, 80000, age=2)
        self.check_usage(LIVE, None)

    def test_codex_usage_latest_reset_and_refresh(self):
        self.start(owner=LIVE)
        self.rollout(LIVE, 75000)
        self.check_usage(LIVE, 75)
        self.assert_checkpoint(LIVE, 75)
        self.hook(LIVE, "PostCompact", trigger="manual")
        self.check_usage(LIVE, None)
        self.rollout(LIVE, 18000)
        self.check_usage(LIVE, 18)
        self.no_raw_data()

    def test_open_windows_rollout_can_have_stale_mtime(self):
        self.start(owner=LIVE)
        self.rollout(LIVE, 75000)
        log, = self.home.rglob("*.jsonl")
        old = (datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()
        os.utime(log, (old, old))
        self.check_usage(LIVE, 75)

    def test_child_hooks_leave_parent_usage_and_reminder_intact(self):
        self.start(owner=LIVE)
        self.rollout(LIVE, 80000)
        self.check_usage(LIVE, 80)
        child = {"agent_id": "child_123"}
        alert = self.hook(LIVE, "PostToolUse", tool_name="exec_command", **child)
        with self.subTest("child does not consume reminder"):
            self.assertNotIn("Ready to compact", alert)
        self.hook(LIVE, "PostCompact", trigger="auto", **child)
        with self.subTest("child does not reset parent"):
            self.check_usage(LIVE, 80)
        parent = self.hook(LIVE, "PostToolUse", tool_name="exec_command")
        self.assertIn("Ready to compact", parent)
        self.assertIn("main session", parent.lower())

    def test_claude_tool_reminder_once_per_compaction(self):
        self.start()
        for cycle in range(2):
            if cycle:
                self.hook(CLAUDE, "PostCompact", trigger="manual")
            self.cli("statusline", event={"session_id": "abc", "context_window": {"used_percentage": 80}})
            first = self.hook(CLAUDE, "PostToolUse", tool_name="Read")
            self.assertIn("Ready to compact", first)
            self.assertNotIn("Ready to compact", self.hook(CLAUDE, "PostToolUse", tool_name="Read"))

    def test_damaged_codex_log_never_blocks_checkpoint(self):
        self.start(owner=LIVE)
        self.rollout(LIVE, 80000)
        log, = self.home.rglob("*.jsonl")
        for index, bad in enumerate((b'{"type":"event_msg","payload":', b'\xff\xfe\x00\ninvalid\n')):
            log.write_bytes(bad)
            step = f"inspect damaged log {index}"
            result = self.cli("checkpoint", TASK, LIVE, "--done", "draft saved", "--next", step)
            self.assertIn("usage", result.lower())
            self.assertNotIn("Ready to compact", result)
            self.assertIn(step, self.cli("context", TASK, LIVE))

    def test_separate_tasks_and_invalid_writes(self):
        self.start()
        self.cli("start", "review", CODEX, "--goal", "check permits", "--next", "review evidence")
        self.cli("checkpoint", TASK, CODEX, "--done", "oops", "--next", "oops", ok=False)
        self.cli("start", "../escape", CLAUDE, "--goal", "x", "--next", "y", ok=False)
        self.assertNotIn("check permits", self.cli("continue", TASK))
        self.assertNotIn("oops", self.cli("continue", TASK))
        self.assertNotIn("verify drafts", self.cli("continue", "review"))


class Wiring(unittest.TestCase):
    def test_registrations_preserve_guard(self):
        for tool, config in (("claude", ".claude/settings.json"), ("codex", ".codex/hooks.json")):
            with self.subTest(tool=tool):
                path = ROOT / config
                self.assertTrue(path.is_file(), f"Missing {config}")
                hooks = json.loads(path.read_text(encoding="utf-8-sig"))["hooks"]
                events = ["SessionStart", "PostToolUse", "PreCompact", "PostCompact", "Stop"]
                if tool == "claude":
                    status = json.loads(path.read_text(encoding="utf-8-sig")).get("statusLine", {})
                    self.assertEqual(status.get("type"), "command")
                    self.assertIn("working_memory.py", status["command"])
                    self.assertIn("statusline", status["command"])
                    events.append("StopFailure")
                for name in events:
                    handlers = json.dumps(hooks.get(name, []))
                    self.assertIn("working_memory.py", handlers, name)
                    self.assertIn(f"hook {tool}", handlers, name)


if __name__ == "__main__":
    unittest.main()
