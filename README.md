# Mirai

Mirai is a desktop app for working with coding agents across Git repositories.
You can ask an agent to fix a bug, open the changed files from the chat, review
the diff, and run tests in a terminal, all in the same window.

## Activities

An **activity** is a workspace for one task and can include multiple Git
repositories. For example, if a feature spans an API and a web app, you can
work on both repositories in the same conversation and test them together.

For each repository you add, Mirai creates a dedicated branch and checks it
out in a Git worktree inside the activity. Two activities can use the same
repository at the same time, each with its own working files. You can leave
edits in progress in one activity and switch to another without stashing
changes or switching branches in your original checkout.

Each activity keeps its conversations, files, and terminals together and
remembers its open tabs when you return.

## Supported agents

You can work with Claude Code, Codex, OpenCode, or GitHub Copilot. If you hand
a conversation over to another agent, you can review the handoff first and
keep both agents' replies in the same chat.

## Installation

Choose the installer for your computer from a release that includes your platform.

| Platform | Installer |
| --- | --- |
| Windows x64 | `Mirai-<version>-windows-x64.exe` (installs for the current user) |
| macOS on Apple silicon | `Mirai-<version>-macos-arm64.pkg` |
| macOS on Intel | `Mirai-<version>-macos-x64.pkg` |
| Debian or Ubuntu x64 | `Mirai-<version>-linux-x64.deb` |

Each installer includes the service runtime, the native terminal and DuckDB. Local build instructions are in the [distribution guide](apps/desktop/packaging/README.md). Published installers and SHA-256 checksums are available on the [releases page](https://github.com/Wuerike/mirai/releases).

To install Mirai on Debian or Ubuntu (x86-64), run this command in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/Wuerike/mirai/main/scripts/install/install.sh | sh
```

The script detects your platform, downloads the latest release, verifies its
SHA-256 checksum, and installs it with APT. Once installed, open **Mirai**
from your applications menu.
