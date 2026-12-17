---
name: setup
description: "Install, update or configure the azdev CLI and log in (binary, org, project, sign-in method, credential). Use when the user asks to install or set up azdev, or to log in; when an azdev command is not found or unknown, fails with 401, or exits 2 over a missing config or credential (a missing or invalid flows.json belongs to the conventions skill); when the installed version differs from this plugin's."
argument-hint: "[orgUrl] [project]"
---

# Set up the azdev CLI

Install the `azdev` binary that matches this plugin, configure where and how the user signs in, and have them log in. Installing and logging in are the core; the rest is optional. Run each step when its check fails or the user's arguments ask for a change, and confirm with the user before installing or overwriting anything.

The credential never passes through you: the user types it into `azdev login` in their own terminal. Keep it out of chat messages and out of every command run here, since command lines and their output land in the transcript.

## 1. Ask

Ask, in one batch, what the arguments and the current config (`azdev config show`, when the binary exists) leave open:

- Azure DevOps in the cloud (`dev.azure.com`, `*.visualstudio.com`) or a server of their own (Azure DevOps Server / TFS)?
- The sign-in method: a Personal Access Token (the default) · Entra ID through `az login` or a managed identity (cloud only) · NTLM or Basic with a user and a password (servers) — for these two, the user, and for NTLM the Windows domain when it is not part of the user.
- The organization URL and the default project — from the arguments when given (`/azdev:setup https://dev.azure.com/acme MyProject`).
- Where the credential lives: the OS keychain (macOS, or Linux with a secret service such as GNOME Keyring) or an environment variable (`AZDEV_PAT`, `AZDEV_PASSWORD`) for CI, containers and Linux without one.

Done when each has an answer or is already set.

## 2. Binary

1. Read the plugin version: `grep '"version"' "${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json"`.
2. Check the installed one: `command -v azdev && azdev --version`.
3. When it is missing or differs from the plugin version, ask the user, then install that version from its GitHub release (the script verifies the SHA256 and installs to `~/.local/bin/azdev`):

   ```bash
   curl -fsSL "https://raw.githubusercontent.com/renatoadorno/azdev/v<version>/install.sh" | AZDEV_VERSION="v<version>" bash
   ```

   If curl reports 404 (the pipeline still exits `0`), that tag has no release yet. Tell the user, and offer the latest release — the same command against `main` without `AZDEV_VERSION` — warning that it may be older than this plugin and lack commands its skills use.
4. Done when `azdev --version` prints the plugin version (or the version the user accepted). Known failures:
   - **Exit 137 with no output on macOS** — the ad-hoc signature is invalid and the kernel kills the process. Fix with `codesign --force --sign - ~/.local/bin/azdev` and run it again.
   - **`command not found` right after installing** — `~/.local/bin` is not on `PATH`. Show the line to add to the shell profile, and edit the profile only if the user asks.
   - **No `sha256sum` or `shasum`** — the script stops rather than install an unverified binary. Offer to install one; `AZDEV_SKIP_VERIFY=1` skips the check only if the user accepts the risk.

Supported platforms: macOS arm64 and Linux x64. On anything else, build for this machine from a clone of the repository at tag `v<version>`: `bun install && bun build --compile src/cli/index.ts --outfile ~/.local/bin/azdev` — `bun run build.js` only produces the two release binaries.

## 3. Organization, project and sign-in method

1. Run `azdev config show`. Exit `2` means the file is missing or not valid JSON; an output without `orgUrl` or `project` means it is incomplete (exit `0`). Either case runs this step, as does an answer from step 1 that differs from the config; confirm before overwriting.
2. Set what step 1 answered:

   ```bash
   azdev config set orgUrl https://dev.azure.com/<org>
   azdev config set project "<project>"
   azdev config set authType <entra|ntlm|basic>   # only when not a PAT
   azdev config set username '<user>'             # ntlm and basic
   azdev config set domain <DOMAIN>               # ntlm, when not part of the user
   ```

3. A server of their own (an org URL outside `dev.azure.com` and `visualstudio.com`) also takes `isOnPremises true`, `collection` and `apiVersion` — see `docs/configuration.md` in the repository.
4. The credential is stored per org URL, so after changing `orgUrl` run step 4 again.

## 4. Log in

1. Ask the user to run `azdev login` in their own terminal, outside Claude Code. The `!` prefix runs in this session, without a terminal, and `azdev login` refuses to read a credential there. It asks for the PAT (or the password of `username`) without echoing it, checks it against Azure DevOps and keeps it in the keychain only when it is accepted; a refused one is not stored, and the message names the PAT scopes.
2. A PAT needs the scopes *Work Items (Read & Write)* and *Project and Team (Read)* — `board members` and the `project` commands need the second.
3. Entra ID: the user runs `az login` first; `azdev login` then only checks who they are and stores nothing.
4. Without a keychain: the user puts `AZDEV_PAT` (or `AZDEV_PASSWORD`) in their shell profile or the CI's secrets, not through you.
5. A binary older than 0.13.0 has no `login` (`Unknown command`): update it (step 2). Only if the user stays on it, have them run this in their own terminal, after `orgUrl` is set — `read -s` keeps the token off the screen and out of the shell history, though it is still an argument to that one process; for NTLM or Basic, `password` replaces `personalAccessToken`; Entra ID needs nothing:

   ```bash
   printf 'PAT: '; read -rs AZDEV_TOKEN; echo; azdev config set personalAccessToken "$AZDEV_TOKEN"; unset AZDEV_TOKEN
   ```

## 5. Verify

When the user says it is done, run `azdev config show` — `credentialSource` must be `keychain` or `env` (with `authType entra` the field is absent) — and then `azdev workitem mine --limit 1`. Done when that call lists one item or none. A 401 means an expired token or a missing scope: step 4 again. Exit `2` means a setting or the credential is missing, and the message names the command that sets it.

## 6. Optional

- Offer `azdev config set richTextFormat markdown` when the team writes descriptions in Markdown.
- Team conventions: hand over to the **conventions** skill of this plugin. It creates `conventions.md` and, when the user wants story flows, `flows.json`, both next to `config.json` (`azdev config paths`).

## Report

End with one line per step: the installed version, the org and project, the sign-in method and credential source, and which convention files exist.
