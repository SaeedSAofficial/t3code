# Operations (long-term)

## Operations and build

- Repo `D:\code\t3code`, branch `split-chat-panes`, remote `fork`. Upstream remote `origin` = pingdotgg/t3code.
- Toolchain: vite-plus (`vp`), Node 26.14.0, pnpm store `D:\pnpm-store`. Keep build output on D:.
- Checks: `vp run check <paths>`, `vp test run <files>`, `vp build` in `apps/web`. Installer: `vp run dist:desktop:win:x64`; fork identity "T3 Code Fork" (commit 72d7f0c4).
- Dev servers: primary agent only, isolated home `D:\t3-split-proof\home`, offset 178.
- Hard rules (AGENTS.md): never write to `~/.t3/userdata`; never kill processes by name or pattern; no PRs unless asked.

## Usage and cost

- Codex limits reset on a schedule; record the reset time in NOW when hit.
