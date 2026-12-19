# Memory — T3 Code Fork

The project's memory lives here, in the repo, so any agent (Claude, Codex or the next one) can pick up where the last one stopped. Nothing about this project may live only in a tool's private memory, a chat or an unpushed branch. Same structure as Ai Automation Store.

## Four layers

| #   | Layer           | Where                                                                                  | Holds                                                                              | Updated                                                  | By                          |
| --- | --------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------- |
| 1   | **Working**     | local SQLite under ignored `inbox/working-memory/` (`scripts/agent/working_memory.py`) | The live task: owner, goal, done, next, constraints, refs, pending                 | Checkpoint at each subtask boundary                      | The session owning the task |
| 2   | **Short-term**  | [NOW.md](NOW.md)                                                                       | What happened last, what's next, blocked, open work, pending decisions             | End of every session (rewritten, under 6,000 characters) | CoS                         |
| 3   | **Medium-term** | [cycle/YYYY-MM.md](cycle/)                                                             | This month's phase plan, experiments with kill dates, risks, lessons, parked ideas | Weekly, and when the plan changes                        | CoS                         |
| 4   | **Long-term**   | [long-term/](long-term/)                                                               | Strategy, product, operations, Saeed's preferences                                 | Only when Saeed decides                                  | CoS                         |

Long-term files point to the official records (`plan-of-record.md`, `docs/operations/decisions.md`, `AGENTS.md`); they never copy them.

Every layer uses the same headings so a topic can be followed down: **Goal and plan · Features · Operations and build · Usage and cost · Upstream · Ideas.**

## Snapshots

`snapshots/YYYY-MM-DD.md` freezes layers 2–4 at the end of a day or when work moves between tools. Never edited; corrections go in a later snapshot.

## Working memory commands (from repo root)

```text
python -I scripts/agent/working_memory.py start <task> <owner> --goal "..." --next "..."
python -I scripts/agent/working_memory.py checkpoint <task> <owner> --done "..." --next "..." [--constraints --refs --pending]
python -I scripts/agent/working_memory.py context <task> <owner>
python -I scripts/agent/working_memory.py sessions
python -I scripts/agent/working_memory.py pause|finish <task> <owner>
python -I scripts/agent/working_memory.py takeover <task> <new-owner> --from <old-owner>
```

Hooks in `.claude/settings.json` and `.codex/hooks.json` report the session owner at start and remind after compaction. Review and trust them once in each client (`/hooks`). At 75% context: checkpoint, say **Ready to compact**, stop. Never store credentials, raw logs or private prompts.

## Moving between layers

- Short → medium: anything still true or open after a week.
- Medium → long: anything Saeed decides (logged in `decisions.md` first).
- Every medium-term item has a date; when it passes, close it or move it to that day's snapshot.

## Protocols

**Session start:** `plan-of-record.md` → `memory/NOW.md` → current cycle file → only what the task needs. Report gaps (uncommitted work not in NOW, decisions not logged) before working.

**Handoff** (session end or tool switch, CoS `handoff`):

1. Checkpoint or finish the working-memory task.
2. Rewrite NOW.md under 6,000 characters.
3. Update the cycle file if the plan moved.
4. Write or extend today's snapshot.
5. Append `diary/YYYY-MM.md`.
6. Commit memory/diary changes on `split-chat-panes` and push to `fork`.

**Agents:** every delegate brief names the snapshot date it works from; every report ends with "Lessons", which the CoS adds to the cycle file.

## What stays in a tool's private memory

Only machine-specific facts (a CLI path, a login method). Everything else goes here.
