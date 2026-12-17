# azdev — Azure DevOps CLI

Manage Azure DevOps work items, sprints, boards and projects from the terminal, with output made for AI agents (toon, compact by default) or for scripts and people (`--json`, `--markdown`).

Signs in with a Personal Access Token, Entra ID (Azure AD), NTLM or Basic. Credentials live in the OS keychain, never in a file.

## Setting up with an AI agent

Agent: install and configure azdev for the user in this order. Installing the binary and logging in are the whole of it; everything else is optional. Ask the user what the steps need instead of guessing. The credential is typed by the user in their own terminal: never ask for it in the chat, and never put it on a command line, where it would land in the shell history and in your transcript.

1. **Ask**, in one batch:
   - Azure DevOps in the cloud (`dev.azure.com`, `*.visualstudio.com`) or a server of their own (Azure DevOps Server / TFS: its URL, collection and API version)?
   - How do they sign in: a Personal Access Token (the default) · Entra ID through `az login` or a managed identity (cloud only) · NTLM or Basic with a user and a password (server; for NTLM, also the Windows domain when it is not part of the user)?
   - The organization URL and the default project.
   - Where the credential lives: the OS keychain (macOS, or Linux with a secret service), or an environment variable (`AZDEV_PAT`, `AZDEV_PASSWORD`) for CI, containers and Linux without one.
2. **Install** the binary — macOS arm64 or Linux x64 (other platforms: [build from source](./docs/getting-started.md#other-platforms)):

   ```bash
   curl -fsSL https://raw.githubusercontent.com/renatoadorno/azdev/main/install.sh | bash
   ```

   Done when `azdev --version` prints 0.13.0 or later — older binaries have no `azdev login`; run the installer again. `command not found` means `~/.local/bin` is not on `PATH`: show the user the line to add to their shell profile.
3. **Configure** what they answered:

   ```bash
   azdev config set orgUrl https://dev.azure.com/<org>
   azdev config set project "<project>"
   azdev config set authType entra          # only when not a PAT: entra, ntlm or basic
   azdev config set username '<user>'       # ntlm and basic only
   azdev config set domain <DOMAIN>         # ntlm, when not part of the user
   ```

   A server of their own also takes `isOnPremises true`, `collection` and `apiVersion` ([configuration](./docs/configuration.md#on-premises--tfs-setup)).
4. **Log in**: ask the user to run `azdev login` in their own terminal. It asks for the token (or password) without echoing it, checks it against Azure DevOps and keeps it in the keychain only if it works. With Entra ID they run `az login` first; `azdev login` then only checks who they are. Without a keychain, they export `AZDEV_PAT` in their shell profile or CI secrets instead. A PAT needs the scopes **Work Items (Read & Write)** and **Project and Team (Read)**.
5. **Verify**: `azdev config show` reports `credentialSource: keychain` or `env` (no such line with Entra ID), and `azdev workitem mine --limit 1` lists one item or none. A 401 means an expired token or a missing scope: `azdev login` again. Exit `2` means a setting or the credential is missing, and the message names the command that sets it.

Then, if the user wants: descriptions and comments in Markdown (`azdev config set richTextFormat markdown`), and in Claude Code the plugin below, whose `conventions` skill records the team's rules.

In Claude Code, the plugin's `/azdev:setup` runs these steps for you. Other agents find the step-by-step procedure in [`plugin/skills/setup/SKILL.md`](./plugin/skills/setup/SKILL.md) and how to use the CLI in [`plugin/skills/azdev-cli/SKILL.md`](./plugin/skills/azdev-cli/SKILL.md).

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/renatoadorno/azdev/main/install.sh | bash
```

Downloads the latest release for your platform (macOS arm64 or Linux x86-64), verifies its SHA256 checksum and installs to `~/.local/bin/azdev`.

To install a specific version (the variable goes to `bash`, which runs the script):

```bash
curl -fsSL https://raw.githubusercontent.com/renatoadorno/azdev/main/install.sh | AZDEV_VERSION=v0.13.0 bash
```

Add `~/.local/bin` to your PATH if not already present:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

## Log in

```bash
azdev config set orgUrl https://dev.azure.com/myorg
azdev config set project MyProject
azdev login                     # asks for the token without echoing it, checks it, keeps it in the OS keychain
azdev workitem mine --limit 5
```

[Create a Personal Access Token](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate) with the scopes **Work Items (Read & Write)** and **Project and Team (Read)**. Entra ID, NTLM, Basic, servers of your own and CI: [docs/configuration.md](./docs/configuration.md).

## Claude Code plugin

The repository is also a Claude Code marketplace with one plugin, `azdev`, that teaches the agent the CLI:

- **`setup`** (`/azdev:setup [orgUrl] [project]`) — installs the binary matching the plugin version, asks how you sign in, configures org and project, and has you run `azdev login` in your own terminal, so the token never passes through the chat.
- **`azdev-cli`** — which command answers which question in one call, how to write descriptions and comments, how to create and audit a story's cards.
- **`management`** — a manager's questions (how the sprint is going, many stories at once, what changed since the last look, planning) answered in one call each, at low token cost.
- **`conventions`** — reads, or creates by inspecting the board and asking you, a personal `conventions.md` with your team's rules (types without `Removed`, backlog sprint, title markers, who reviews and publishes), a `flows.json` for `azdev flow`, and `templates/` with the model of each card type's description. All stay next to `config.json`, outside any repository.

```text
/plugin marketplace add renatoadorno/azdev
/plugin install azdev@azdev
/azdev:setup
```

The plugin version follows the CLI version. Only `plugin/` is installed — the CLI source stays out.

## Output Formats

All commands support three output formats:

| Flag | Format | Use case |
|---|---|---|
| *(default)* | toon — compact, token-efficient | AI consumers, terminal scanning |
| `--json` | JSON | scripting, jq pipelines |
| `--markdown` | Markdown table / key:value | reports, copy-paste |

Override the default project for any command with `--project <name>`.

## Commands

| Group | Subcommands | Description |
|---|---|---|
| `workitem` | 26 | Free `query` (filters, `--where`, WIQL, counts, groups), search, create (with parent/tags/sprint), update, comment and edit a comment, link, `move` cards to another story; one-call `view` (several cards with `--brief`), comments, attachments, history timeline, story `progress`, `digest` (one row per story), description templates; `inbox` of what reached you since the last check, `watch` to follow a story whose cards are other people's, and `changes` — what the team did since the last look |
| `sprint` | 8 | `brief` (the sprint at a glance in one call), list sprints, current sprint, hydrated items, per-person summary by story, `progress` (pace, burn-up), `carryover` between sprints, capacity |
| `board` | 5 | List boards, columns, cards; move cards between columns; team members |
| `project` | 10 | Manage projects, areas, iterations, processes, work item types |
| `metadata` | 3 | Work item types (with states), fields and tags of the current project |
| `flow` | 3 | Story cycles from `flows.json`: create a story's standard cards, audit a story or a sprint |
| `stats` | 3 | Throughput per sprint or week, lead and cycle time, aging of open items |
| `config` | 5 | Show, get, set and unset CLI configuration; locate config, flows and conventions files |

Two commands stand alone, outside the groups: `azdev login` stores the credential (see [Log in](#log-in)), and `azdev serve [start|stop|status]` is a local daemon with a cache for long-lived clients such as a terminal panel (NDJSON over TCP on 127.0.0.1; protocol in [docs/serve.md](./docs/serve.md)).

Long lists stop at 40 rows; `--limit N` or `--all` change it, and a cut list says in the output itself how many rows there are and the command for all of them.

Full command reference: [docs/commands.md](./docs/commands.md)

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Success |
| `1` | Error — API failure, invalid ID or flag value |
| `2` | Config file missing or incomplete (`orgUrl`/`project`), no credential stored (`azdev login`), or `flows.json` missing/invalid for `flow` |
| `75` | `azdev serve` while another daemon holds the lock |

## Documentation

- [Getting Started](./docs/getting-started.md) — installation, initial setup, first commands
- [Configuration](./docs/configuration.md) — all config keys, auth types (PAT, Entra ID, NTLM, Basic), on-premises setup
- [Command Reference](./docs/commands.md) — all subcommands with arguments, options, and examples
- [Serve protocol](./docs/serve.md) — the local daemon: messages, methods, errors, watch semantics, lifecycle and files
- [Roadmap](./docs/roadmap.md) — planned features in order, and ideas left out
- [Changelog](./CHANGELOG.md) — notable changes in each release

## Development

Requires [Bun](https://bun.sh) >= 1.2.

```bash
bun install
bun run dev:cli -- --help     # Run CLI without building
bun run build.js              # Compile binaries to dist/
bash scripts/install-dev.sh  # Install local build to ~/.local/bin
bunx tsc --noEmit             # Type-check
```

See [CLAUDE.md](./CLAUDE.md) for architecture and full developer documentation.

## License

[MIT](./LICENSE) © Renato Adorno
