# Plan of record â€” T3 Code Fork

Owner: Saeed. Changed only by Saeed's decision (logged in `docs/operations/decisions.md`).

## Goal

Make T3 Code Fork Saeed's agentic builder window: many agents on one screen, the right one surfacing when it needs him, and his Chief of Staff workflow and memory built in. Keep the fork installable on Windows and close to the official T3 Code so updates stay cheap.

## Phases

| Phase | Scope                                                                                                                                                                                                                                                                      | Status          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 0     | Split chat panes like terminal splits                                                                                                                                                                                                                                      | Done, installed |
| 1     | Pane status colors, amber glow, completion flash, alerts, Ctrl+Alt+J, per-pane and app zoom, maximize/swap, shortcut list, pane menu; own installer                                                                                                                        | Done, installed |
| 2     | Attention inbox, saved layouts, ask several agents (committed 8c0349b2); approval queue, token/cost meter, activity strip, Import sessions (uncommitted work in tree)                                                                                                      | Done            |
| 2.5   | Pane fixes (Saeed, 19 Dec): every pane is a full "main" pane (same header, terminal, diff, composer; no side-pane limits); focusing or selecting a chat must never swap panes or leave "This chat is open in the main pane" placeholders; start a new chat inside any pane | Done            |
| 3     | Saeed edition: sidebar usage meter (first), memory panel, working-memory status per pane, CoS brief home, command buttons, one-hour decision timer, handoff flow, lessons box                                                                                              | Done, installed |
| 3.1   | Fixes from the 19 Dec issue list: close any pane, New chat first in a new pane, timer and header buttons removed, tool-call dot strip removed, !handoff !brief !memory !checkpoint commands                                                                                | Done, installed |
| 4     | Separate worktree per pane, review panel, pane templates, auto setup, fork a conversation                                                                                                                                                                                  | Planned         |
| 5     | Dashboard, Telegram alerts, daily spend, prompt library, voice input, theme colors                                                                                                                                                                                         | Planned         |
| 6     | Cloud hand-off, agents opening helper panes, weekly upstream sync                                                                                                                                                                                                          | Planned         |

## Rules

- Build nothing until Saeed says go (Saeed, 19 Dec 2026).
- Upstream (pingdotgg/t3code) does not accept outside feature PRs; share ideas in their Ideas discussions only.
- Codex builds, Claude manages and verifies.
- Never write to `~/.t3/userdata` or `~/.t3-fork/userdata` from agents; never kill processes by pattern.
