<p align="center">
  <a href="https://t3.codes">
    <img src="./assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="T3 Code logo" />
  </a>
</p>

<h1 align="center">T3 Code</h1>

<p align="center">The open-source control plane for coding agents.</p>

> **About this fork · T3 Code Fork**
> The Windows x64 installer from this branch includes split chats by default. It uses a separate Windows profile and `~/.t3-fork` for local data. The download links below are for upstream T3 Code.
>
> - **Ctrl+Alt+N** starts a new draft in the focused pane. Select an open thread to focus it in place. Each pane has its own composer, terminal and diff controls.
> - The sidebar shows the highest usage percentage and its reset time for each connected provider, with warnings at 75% and 90%. Daily tokens are unavailable when multiple accounts share a provider total.
> - **Memory** opens project notes. Edit Now and Cycle, review long-term notes and snapshots, and append lessons from completed replies. Working runs the project script in the terminal on request. Only run it in projects you trust. Refresh the sessions list after checkpointing.
> - Projects with the Chief of Staff skill get **Brief** and command drafts. The decision timer counts foreground time on requests and turns amber after 50 minutes.
> - **Ctrl+Alt+D** splits right and **Ctrl+Alt+Shift+D** splits down. Pick a chat, drag the divider to resize, or double-click to equalize.
> - **Ctrl+Alt+Arrows** moves focus. Add **Shift** to swap panes. **Ctrl+Alt+Enter** maximizes or restores a pane without unloading the others. **Ctrl+Alt+W** closes a side pane.
> - Pane headers and sidebar numbers show a blue dot while working, an amber exclamation for input or approval, a green check for unseen completion, a red cross for errors, and a grey ring when idle. A moving line shows progress. Waiting panes glow until viewed and completions flash once. Reduced motion uses static indicators.
> - Click **Open thread** on a pane alert or press **Ctrl+Alt+J** to visit the oldest unseen request. Keep pressing to cycle through waiting agents. System notifications require OS or browser permission.
> - Pinch or use **Ctrl+wheel** over a chat to zoom its content. Click its percentage or press **Ctrl+0** in the pane to reset. **Shift+pinch** and **Ctrl+= / Ctrl+-** zoom the app. Layout and pane zoom survive restarts.
> - **Import sessions** in the sidebar or **Ctrl+Alt+U** opens Claude Code and Codex sessions on the selected machine. Pick one to copy its history into the matching project. Continue on a native fork when available, or in a new session with the imported messages as context. The source transcript stays untouched.
> - **Ctrl+Alt+I** opens the sidebar attention inbox for requests, unseen completions and errors. Its badge counts unread threads. **Ctrl+Alt+Q** opens the approval queue. Use **J/K** to select, **A** to approve once, **D** to deny and **Enter** to open a question or review special permissions.
> - Use **Saved layouts** beside the split controls or **Ctrl+Alt+L** to name, restore or delete a local snapshot of your panes, sizes, zoom and threads.
> - **Ask several agents** (**Ctrl+Alt+M**) sends one prompt to selected models in new panes. They share the source workspace in approval-required mode. Concurrent edits can conflict.
> - Headers show reported context tokens and turn amber at 75% usage. Click a tick below the header to jump to recent tool activity or its collapsed group. Blue means read or search, green edit, amber command, red error and grey other.
> - Right-click a header for pane actions. Press **?** outside a text field or **Ctrl+Alt+/** anywhere in chat to see the shortcuts. Split controls appear on windows wider than 980 pixels.

<p align="center">
  <a href="https://t3.codes/download"><strong>Download</strong></a> ·
  <a href="https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824">iOS</a> ·
  <a href="https://play.google.com/store/apps/details?id=com.t3tools.t3code">Android</a> ·
  <a href="https://app.t3.codes">Web</a> ·
  <a href="./docs/README.md">Docs</a> ·
  <a href="https://discord.gg/jn4EGJjrvv">Discord</a>
</p>

<p align="center">
  <a href="https://t3.codes">
    <img src="./.github/readme/hero.webp" width="100%" alt="T3 Code on desktop with a finished Claude thread, next to the phone app asking to approve a command from Codex" />
  </a>
</p>

T3 Code runs the coding agents on your machine and gives them one fast interface. Start a thread at your desk, then approve the next step from your phone.

It works with Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent. If an agent is set up on your computer, T3 Code can control it.

## What you get

- **Your subscriptions.** T3 Code does not resell tokens. It drives the agents you are already signed in to.
- **Every agent in one place.** Change models in the middle of a thread. Let Claude hand a task to Codex.
- **Desktop, web, and phone.** One server, and every client shows the same threads. There are apps for iOS and Android.
- **Remote ready.** Run agents on any machine. Connect over your local network, Tailscale, or [T3 Connect](./docs/user/remote-access.md).
- **Git built in.** Each thread can work in its own worktree. Review the diff, then commit, push, and open a pull request with one button.
- **Fast.** Performance is a feature here. We measure it, and we treat a dropped frame as a bug.
- **Open.** Source code is MIT licensed. If you don't like something, fork it under your own branding (see [Trademarks and forks](#trademarks-and-forks)).

## Install

### Desktop app

[Download T3 Code](https://t3.codes/download) for macOS, Windows, or Linux. You can also use a package manager:

| Platform       | Command                                                              |
| -------------- | -------------------------------------------------------------------- |
| macOS          | `brew install --cask t3-code`                                        |
| Windows        | `winget install T3Tools.T3Code` or `scoop install extras/t3code`     |
| Arch Linux     | `yay -S t3code-bin`                                                  |
| Nix            | `nix profile add github:NixOS/nixpkgs/nixos-unstable#t3code`         |
| Debian, Ubuntu | `.deb` from [Releases](https://github.com/pingdotgg/t3code/releases) |

If you haven't added the Extras bucket, run `scoop bucket add extras` before installing with Scoop.

### Command line

This installs the `t3` command. Run `t3` to start the server and open the web app.

```bash
curl -fsSL https://t3.codes/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://t3.codes/install.ps1 | iex
```

To try it once without an install, run `npx t3@latest`.

### Phone

Get the app from the [App Store](https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824) or [Google Play](https://play.google.com/store/apps/details?id=com.t3tools.t3code). Then follow [remote access](./docs/user/remote-access.md) to connect it to your computer.

### Sign in to an agent

T3 Code needs one agent that is installed and signed in. For example, install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`, or install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`.

[Provider setup](./docs/user/install.md#providers) has the steps for each agent. [Install T3 Code](./docs/user/install.md) covers nightly builds, AppImage, WSL, and NixOS.

## "Wait, what are you selling me?"

Nothing. We built T3 Code because we wanted the best possible development experience with agents. We were inspired by existing solutions like the Codex desktop app, Conductor, Claude Desktop and Cursor Glass, but none met our bar.

We wanted something performant, remote-ready, and truly open. If we ever go the wrong direction, we want you to have everything you need to fork the source code and build the tool that you want, under your own name and branding.

## Documentation

- [Install and first run](./docs/user/install.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[All docs](./docs/README.md) has the full list.

## Contributing

We have limited review capacity. Small, focused fixes are the most likely to be merged. Features need an approved discussion first.

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before you report a bug or open a pull request.
- Put feature requests in [Ideas](https://github.com/pingdotgg/t3code/discussions/categories/ideas).
- Build from source with the [development runbook](./docs/operations/00_development.md#first-checkout). The [architecture overview](./docs/internals/01_architecture.md) explains how it works.
- Get help in [Discord](https://discord.gg/jn4EGJjrvv).

## License

The source code in this repository is licensed under the [MIT License](./LICENSE).

## Trademarks and forks

The MIT license applies **only to the source code**. It does not grant any rights to T3 Tools, Inc.'s trademarks, branding, or trade dress, including the **T3 Code** name, wordmark, logos, and application icons.

If you fork, redistribute, or build on T3 Code's source code:

- **Use your own branding.** Replace the T3 Code name, wordmark, logos, and application icons in any public fork, redistributed build, website, package, or app store listing.
- **Be explicitly clear that your project is unofficial.** Do not use the T3 Code name, wordmark, logo, or branding in your own projects without making it unmistakably clear that your project is unofficial and not affiliated with or endorsed by T3 Tools, Inc.

Using our name, wordmark, logo, or branding in a way that suggests official status or affiliation is trademark infringement and unlawful. **Any project indicating or implying that it is an official version of T3 Code when it is not will be pursued to the full extent of the law.**

See [TRADEMARK.md](./TRADEMARK.md) for the full trademark and branding policy.
