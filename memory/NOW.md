# NOW (short-term memory, under 6,000 characters)

Updated 19 Dec 2026 by Claude (CoS). [Snapshot](snapshots/2026-12-19.md)

- **Parked work:** everything for later is in `later/README.md` (20 Dec).

## Goal and plan

- Phases 0, 1, 2, 2.5 and 3 built and committed on `split-chat-panes`. Full plan: `plan-of-record.md`.
- Saeed, 19 Dec: **stop using Codex**; Claude builds directly.

## Features

- Phase 2: inbox, saved layouts, ask several agents, approval queue, token/cost meter, activity strip, Import sessions (136e1266, eb99f12a).
- Phase 2.5: every pane a full chat; no swapping; new chat in focused pane, Ctrl+Alt+N (64ee84b6, f173fa98).
- Phase 3: sidebar usage per connected provider (f21b53ef); Memory panel, Brief/CoS buttons, working-memory chip, decision timer, lessons append (e70704ae).
- Not built from Phase 3 plan: a dedicated Handoff walkthrough (the button only starts a chat with `handoff`).

## Blocked

- **Saeed, 19 Dec after installing: "there is a lot of issues"**. Issue list written: [issues-2026-12-19.md](../later/issues-2026-12-19.md) (panes can't close; new-pane flow backwards; remove decision timer and header buttons; make everything customizable; add a designer from the Ai Automation Store kit, not the brand kit). Paused; fix in a later session.
- Installed 19 Dec 04:26 from `D:\t3-split-proof\installer-new` (built with T3CODE_DESKTOP_UNTRUSTED_BUNDLE=true to skip the compile cache, and REUSE_RESOURCE_MONITOR=true because the Spectre libs are missing; Rust is in `D:\t3-split-proof\cargo`).

## Operations and build

- Installer build for e70704ae started 19 Dec; install via Windows scheduled task `T3CodeForkUpdate` (script `D:\t3-split-proof\install-new.ps1`), since installing from inside the fork kills the session.
- Repo `D:\code\t3code`, remote `fork` = github.com/SaeedSAofficial/t3code. Env and dev-server rules: `memory/long-term/operations.md`.
- Proof screenshots: `D:\t3-split-proof\p25-*.png`, `p3-*.png` (dev copy had no signed-in providers, so usage shows "not available").

## Upstream

- pingdotgg/t3code auto-closes outside feature PRs. Route: Ideas discussion. Draft offered, not written.

## Pending decisions for Saeed

1. After trying the new version: what to fix first?
2. Start Phase 4 (worktree per pane, review panel, pane templates)?
3. Write the Ideas discussion draft?
