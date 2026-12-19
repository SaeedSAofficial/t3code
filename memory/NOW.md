# NOW (short-term memory, under 6,000 characters)

Updated 19 Dec 2026 by Claude (CoS). [Snapshot](snapshots/2026-12-19.md)

## Goal and plan

- Phases 0–1 done and installed as **T3 Code Fork** (installer `D:\t3-split-proof\installer\T3-Code-Fork-0.1.15-x64.exe`).
- Saeed, 19 Dec: **build nothing until he says go**; plan only. Full plan: `plan-of-record.md`.

## Features

- Phase 2 partly committed: `8c0349b2` (attention inbox, saved layouts, ask several agents).
- **Uncommitted Phase 2 work in the tree** (~27 files): approval queue, token/cost meter, activity strip, Import sessions. Left by the Codex job started from the official app's chat; that job may still be running there and can only be stopped from that chat.
- Saeed's pane issues, 19 Dec (Phase 2.5, do first): (1) all panes must be equal "main" panes, not side panes; (2) switching between two panes swaps their places, and a chat open in two panes shows "This chat is open in the main pane"; (3) start a new chat inside a pane (today a pane only opens existing chats).
- Next when go: Phase 2.5, then Phase 3 "Saeed edition", sidebar usage meter first.

## Blocked

- Codex usage limits hit 3 times (18–19 Dec). Check reset time before delegating.

## Operations and build

- Repo `D:\code\t3code`, branch `split-chat-panes`, remote `fork` = github.com/SaeedSAofficial/t3code (default branch).
- Env: `. "$env:APPDATA\vite-plus\env.ps1"`, prepend Node 26.14.0 from `%LOCALAPPDATA%\vite-plus\data\js_runtime\node\26.14.0`. pnpm store `D:\pnpm-store`. Keep builds on D: (C: low).
- Isolated dev server: `T3CODE_PORT_OFFSET=178 vp run dev --home-dir D:\t3-split-proof\home --no-seed` (web 5911), started by the primary agent only.
- Installer: `vp run dist:desktop:win:x64`.
- Fork app data `~/.t3-fork` (copied from official on 19 Dec; earlier fork data backed up at `D:\t3-split-proof\fork-userdata-backup`). Official app still had Custom Frontend set to `apps/web/dist`; Saeed to use View → Restore Bundled Frontend.
- Working memory installed here and tested (19/19 pass). The Ai Automation Store copy fails with "unable to open database file"; here it works, so the store bug is likely path-specific there.

## Upstream

- pingdotgg/t3code auto-closes outside feature PRs. Route: Ideas discussion. Draft offered, not written.

## Pending decisions for Saeed

1. Go on finishing Phase 2 (commit the uncommitted work)?
2. Memory/CoS features in T3: only for projects with a `memory/` folder, or Ai Automation Store only?
3. Write the Ideas discussion draft?
