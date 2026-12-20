# Later: everything parked for a future session

Saved 20 Dec 2026. Nothing here is started. Take one small phase at a time (a few items), finish and check it as a user, then the next.

## Open items from Saeed's 19 Dec list

Full wording: [issues-2026-12-19.md](issues-2026-12-19.md). Items 1-4 and 12 are done.

- **Usage per session** (9): the meter should show the current session for each agent, not the week.
- **Usage as model icons** (10): show each provider's logo filling up or a ring, not numbers.
- **Designer** (8): design the fork's UI from the Ai Automation Store designer kit (not the brand kit). First ask Saeed what the "50 designer kit" is.
- **Direction** (5-7): built for how Saeed works with agents; make roles, commands, memory layers and providers configurable; check usability as a user on every change.

## Small follow-ups noticed while building

- Pane picker hint "↑↓ choose · Enter open · Esc close pane" shows garbled characters in the app.
- Main pane title can overlap the header icons in a narrow pane.
- File viewer icons (split, grid, comment, close, panel toggles) overlap the file tabs in a narrow pane. These are from T3 Code itself; ask Saeed whether to hide them.
- New strings ("New chat or open one") have no translations yet in the non-English catalogs.
- `!` commands: check they show in a new chat outside the fork project (user-level copies are in `~/.claude/commands`).

## Planned phases (from [plan-of-record.md](../plan-of-record.md))

- **Phase 4:** separate worktree per pane, review panel, pane templates, auto setup, fork a conversation.
- **Phase 5:** dashboard, Telegram alerts, daily spend, prompt library, voice input, theme colours.
- **Phase 6:** cloud hand-off, agents opening helper panes, weekly sync with the official T3 Code.
