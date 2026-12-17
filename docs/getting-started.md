# Getting Started with azdev

`azdev` is a CLI tool for managing Azure DevOps work items, sprints, boards, and projects directly from the terminal.

## Prerequisites

- Access to an Azure DevOps organization
- A Personal Access Token (PAT) or another supported auth method (see [configuration.md](./configuration.md))

## Installation

### Option 1: Installer script (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/renatoadorno/azdev/main/install.sh | bash
```

Detects your platform (macOS arm64 or Linux x86-64), downloads the binary from the latest GitHub Release, verifies the SHA256 checksum, and installs to `~/.local/bin/azdev`.

To install a specific version, give the variable to `bash`, which runs the script (given to `curl`, it would be ignored):

```bash
curl -fsSL https://raw.githubusercontent.com/renatoadorno/azdev/main/install.sh | AZDEV_VERSION=v0.13.1 bash
```

Without `sha256sum` or `shasum` on the machine the script stops rather than install an unverified binary; `AZDEV_SKIP_VERIFY=1` installs anyway.

### Option 2: Manual download

Download the binary for your platform from the [Releases page](https://github.com/renatoadorno/azdev/releases):

| Binary | Platform |
|---|---|
| `azdev-darwin-arm64` | macOS Apple Silicon |
| `azdev-linux-x64` | Linux x86-64 |

Then install manually:

```bash
chmod +x azdev-darwin-arm64
mv azdev-darwin-arm64 ~/.local/bin/azdev
```

### Other platforms

Releases are built for macOS arm64 and Linux x86-64 only. Anywhere [Bun](https://bun.sh) >= 1.2 runs (an Intel Mac, Linux arm64, Windows), build the binary from the release's tag:

```bash
git clone --depth 1 --branch v0.13.1 https://github.com/renatoadorno/azdev.git
cd azdev && bun install
bun build --compile src/cli/index.ts --outfile ~/.local/bin/azdev
```

### Add to PATH

If `~/.local/bin` is not already in your PATH, add this to `~/.zshrc` or `~/.bashrc`:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Verify the installation — `azdev login` needs 0.13.0 or later:

```bash
azdev --version
```

### Development setup (contributors only)

If you're contributing to azdev, build the binary locally with [Bun](https://bun.sh) >= 1.2:

```bash
bun install
bun run build.js
bash scripts/install-dev.sh
```

## Initial Configuration

azdev reads its non-secret configuration from `~/.config/azdev/config.json` and its credentials from the OS keychain. Set it up with:

```bash
# Required: Azure DevOps organization URL
azdev config set orgUrl https://dev.azure.com/myorg

# Required: default project
azdev config set project MyProject

# The credential: typed without echo, checked against Azure DevOps, kept in the OS keychain
azdev login
```

`azdev login` asks for a Personal Access Token by default ([create one](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate) with the scopes **Work Items (Read & Write)** and **Project and Team (Read)**). It keeps the token only when Azure DevOps accepts it, so a mistyped one never replaces a working one. Run it in your own terminal: it refuses to read the token from a pipe or a script, which is also where an AI agent would run it.

Confirm the config is correct. `config show` prints where the credential comes
from (`credentialSource`), never the credential itself:

```bash
azdev config show
```

If you already had a `config.json` with the token in plain text, the next command
moves it to the keychain automatically and tightens the file to `0600`. Rotate that
token afterwards — it was readable on disk.

For other authentication methods (Entra ID, NTLM, Basic), a machine without a keychain, or CI, see [configuration.md](./configuration.md).

## First Commands

Once configured, try:

```bash
# Work items assigned to you
azdev workitem mine

# The current sprint at a glance
azdev sprint brief

# Current sprint
azdev sprint current

# List projects in the organization
azdev project list

# List all sprints
azdev sprint list
```

## Output Formats

All commands default to **toon-format** — a compact, token-efficient encoding suitable for piping to AI tools. You can switch to standard formats with flags:

```bash
# JSON output
azdev workitem mine --json

# Markdown table
azdev sprint list --markdown

# Override the default project for a single command
azdev workitem mine --project OtherProject
```

For a full list of commands and flags, see [commands.md](./commands.md).
