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

When you archive an activity, you can save a summary of its conversations.

## Supported agents

You can work with Claude Code, Codex, OpenCode, GitHub Copilot, or Google Antigravity.
When you switch agents, you can review the destination and choose whether to
send a summary or the conversation history. Mirai generates the summary after
you confirm. Both agents' replies stay in the same chat.

Install the agent’s CLI separately in the environment where you work. In
Settings → Sessions, select **Detect again** and sign in if prompted.

For Antigravity, use the official `agy` CLI.
Local CLI rules can skip approval requests, so Mirai requires full access to
send messages. Use history for handoffs from Antigravity, since automatic
summaries run with restricted access.

## Installation

Run the command for your terminal to install the latest release. The script chooses the package for your system, verifies its SHA-256 checksum, and starts the installer.

**Linux x64 or macOS terminal**

```sh
curl -fsSL https://github.com/Wuerike/mirai/releases/latest/download/install.sh | sh
```

**Windows PowerShell**

```powershell
Invoke-Expression ((New-Object Net.WebClient).DownloadString('https://github.com/Wuerike/mirai/releases/latest/download/install.ps1'))
```

You can also download the installer directly from [GitHub Releases](https://github.com/Wuerike/mirai/releases). Choose a release that includes your platform.

| Platform | Installer |
| --- | --- |
| Windows x64 | `Mirai-<version>-windows-x64.exe` (installs for the current user) |
| macOS on Apple silicon | `Mirai-<version>-macos-arm64.pkg` |
| macOS on Intel | `Mirai-<version>-macos-x64.pkg` |
| Linux x64 (including Arch) | `Mirai-<version>-linux-x64.AppImage` |
| Debian or Ubuntu x64 | `Mirai-<version>-linux-x64.deb` |

On Linux without APT, the script installs the AppImage at `~/.local/bin/Mirai.AppImage`. Run that file to start Mirai. For a direct download, mark the file executable with `chmod +x` first. AppImage updates are manual. Open the release notes from the update notice, close Mirai and replace the file or rerun the script.

Intel Mac installers are available starting with v0.2.0.

Each installer includes the service runtime, the native terminal and DuckDB. After installation, open **Mirai** from the Start menu on Windows, Applications on macOS, or your application menu on Linux. For local builds, see the [distribution guide](apps/desktop/packaging/README.md).

## Updates

Install the first release with the built-in updater using the instructions above. Older releases cannot detect it. Once installed, Mirai checks GitHub for stable releases on startup and every six hours. Use **Settings → Updates** to check manually or see the result of an installation.

Select **New version** in the footer to read the release notes or download the package. **Remind me tomorrow** hides the notice for that version for 24 hours. You can still download it from Settings. Mirai verifies the publisher’s signature and the package before offering **Install and restart**.

Wait for running agent turns to finish and close live terminals in all activities. Mirai keeps the verified download until you confirm. It saves your tabs and file drafts and reopens after installation. On macOS 13 or later and on Linux, the system may ask for permission. If the installation fails, try again in Settings or download the matching installer from [GitHub Releases](https://github.com/Wuerike/mirai/releases).
