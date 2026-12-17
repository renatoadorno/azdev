---
name: azdev-cli
description: "Azure DevOps work items through the azdev CLI. Use when the user refers to an Azure DevOps card, task, bug or story — a dev.azure.com or visualstudio.com link, or a #1234 id in a project tracked in Azure DevOps (not a GitHub issue or PR) — to read its spec, comments, images or history; list my work or a sprint; see what reached me (cards assigned to me that others changed, cards taken from me, changes to a story I watch and its cards, comments that mention me); create, update, comment on (or fix a comment), assign, move to another story or close cards; create a story's standard cards or check a story or sprint for missing ones; analyze someone's delivery by story; measure progress of a sprint or story, delivery per sprint or week, lead and cycle time, aging or work carried over between sprints; query or count cards by any field."
---

# azdev CLI

`azdev` is the Azure DevOps CLI on this machine — 63 subcommands across 8 groups (workitem, sprint, board, project, metadata, flow, stats, config). Output defaults to toon, compact and made for agents; keep it unless the user wants `--json` or `--markdown`. Long lists stop at 40 rows: the output then carries `more` (each cut list's `total` and how it splits, e.g. by state) and `all` (the command for every row). Answer from `total` and `by` when they suffice; `--limit N` or `--all` only when the rows are needed. `--project <name>` targets another project. Flags are camelCase: `--assignedTo`, `--descriptionFile`, `--dryRun`. `azdev serve` is a separate local daemon for long-lived clients; reading and writing cards goes through the commands below.

## Preflight

Run once per session, before the first command of the task.

1. `azdev config show`. Done when it prints `orgUrl`, `project` and a `credentialSource` of `keychain` or `env` — with `authType: entra` there is no `credentialSource`, and that is fine. Otherwise (`command not found`, exit `2`, no `orgUrl` or `project`, or `credentialSource: none`) hand over to the **setup** skill (`/azdev:setup`).
2. `azdev config paths`. If it fails as an unknown command, the binary is older than this plugin — hand over to the **setup** skill. When `conventions.exists` is true, Read that file — done when read. Its rules (state names, how to discard a card, backlog sprint, title markers, who reviews and publishes) override every generic default in this skill.
3. When `conventions.exists` is false and the task writes to the board or audits it, hand over to the **conventions** skill first. Read-only questions go ahead without it. `templates.exists` tells whether description templates are set up.

## Pick the command

One call answers each of these — reach for it before composing WIQL or chaining commands.

**Read a card**
- Whole context (fields, description as text, parent, children, links, PRs, latest comments, image URLs) → `azdev workitem view <id>`
- Many cards at once (a sprint review, a planning) → `azdev workitem view <id>,<id>,… --brief`: fields, parent, children and links whole, the description as its headings, the last comment clipped. Open the full `view <id>` only for the cards that need their text.
- Comments only → `azdev workitem comments <id>`
- Images and files → `azdev workitem attachments <id> --download "$(mktemp -d)"`, then Read each returned `path` (a temporary directory keeps attachments out of the repository)
- What changed, by whom, when → `azdev workitem history <id>` (several: `history <id>,<id>`, one table)
- Children → `azdev workitem children <id> [--recursive] [--open] [--type <t>]`

**List work**
- Mine, open, this sprint → `azdev sprint items --mine --open` (any sprint: `azdev sprint items 82 --mine`)
- A sprint by type, state or person → `azdev sprint items <sprint> --type <t> | --state <s> | --assignedTo <user>`
- Mine across sprints → `azdev workitem mine --open`
- What reached me since the last check — cards assigned to me that someone else created or changed, cards someone took from me, changes others made to a watched story and its cards, comments that mention me → `azdev workitem inbox`. It moves the last check forward and archives the watched stories finished with all their cards; `--peek` when only looking, so the user's next check still shows it.
- Follow a story whose cards are other people's (review, tests, publication) → `azdev workitem watch <id>`; no id lists them, `--remove` stops, `--archived` lists the finished ones. `flow apply` watches its story by itself.
- Text search → `azdev workitem search "<text>"`
- Any other question about cards — filters, counts, groups → `azdev workitem query` with `--type a,b`, `--state`, `--sprint`, `--assignedTo`, `--tags`, `--text`, `--parent`, `--changedSince 7d`, `--closedSince 2026-09-01` and a free `--where "[priority] = 1"`; `--count` or `--groupBy state,assignedTo` for numbers, `--fields` for columns. `--printWiql` shows the query built; a whole WIQL query goes in `--wiql`. Field names: `azdev metadata fields --search <text>`.

**Write**
- The model for a card's description → `azdev workitem template <type> --title <t> --parent <id>` (no name lists them)
- New card under a story → `azdev workitem create --type <t> --title <t> --parent <id> --descriptionFile <file> [--assignedTo @me] [--tags "a;b"] [--sprint <s>]`
- Change fields → `azdev workitem update <id> --title <t> | --descriptionFile <file> | --sprint <s> | --fields '<json>'`
- Comment → `azdev workitem comment <id> --file <file>`
- Fix your own comment (typo, wrong link) → `azdev workitem comment-edit <id> <commentId> --file <file>`, the id from `workitem comments`; the whole text is replaced, and new facts go in a new comment
- State → `azdev workitem set-state <id> --state <s> [--comment <t>]`
- Owner → `azdev workitem assign <id> --to <user>`
- Move cards to another story → `azdev workitem move <id>[,<id>…] --parent <storyId>` (`--noParent` only unlinks); sprint and area stay — change them with `update --sprint` when the new story is elsewhere

**Story cycle**
- Is the story complete? → `azdev flow status <storyId>`
- Which of my stories miss cards? → `azdev flow status --sprint current --mine`
- Create the missing cards → `azdev flow apply <storyId> --dryRun` (each row names the `template` its description follows); write one `<key>.md` per card in a temporary directory; show the plan and the descriptions, wait for the user's go-ahead, then `azdev flow apply <storyId> --descriptions <dir>`
- Card titles are the flows.json ones filled with the story title. A feature named apart from its story → `--name "<feature>"`; one card's whole title → `--titles '{"<key>":"<title>"}'` (it must still match the card's `match`, or the row comes back `conflict`)

**Analyze**
- A manager's question — how a sprint is going, many stories at once, what changed since the last look, planning — → the **management** skill: `sprint brief`, `workitem digest`, `workitem changes` answer each in one call.
- Someone's delivery in a sprint → `azdev sprint summary <sprint> [--assignedTo <user>]` — grouped by story, with the rest of each story's cycle and operational work apart. Counting cards per assignee misreads delivery.
- How far a sprint is → `azdev sprint progress [<sprint>] [--mine] [--daily]` — done/doing/to do by state category, % done against time elapsed (`pace`), by type and by assignee; `--daily` adds a burn-up.
- How far a story is → `azdev workitem progress <storyId>` — its whole subtree, the sprints it spans and what is still open, for how long. Several stories: `progress <id>,<id>,…` in one call.
- Work pushed from sprint to sprint → `azdev sprint carryover [<sprint>] [--mine]` — items still unfinished at the end of earlier sprints, and, for a finished sprint, where its unfinished items went.
- Delivery over time → `azdev stats throughput [--by week] [--last 6] [--mine]`; speed → `azdev stats cycle-time [--since 90d | --sprint <s>] [--by assignedTo]` (read its `boardHabits`: with a `caveat`, cards moved on the board after the work, so lead over cycle time and the caveat goes along with the numbers); what is stuck → `azdev stats aging [--mine] [--inProgress]` (`sprintOver` marks items left behind in a finished sprint).
- Every stats command takes `--mine`, `--assignedTo`, `--type` and `--product` (leaves out flows.json `operationalTypes`). flows.json `backlogSprints` (waiting lists) and cards with `expectedCarryover` (a publication waiting for its window) keep normal process moves out of carry-over — say so when presenting the numbers.
- Valid states of a type → `azdev metadata types --type <name>`. Existing tags → `azdev metadata tags`. Emails → `azdev board members`.

Values: a sprint is `current`, `82`, `Sprint 82`, a path or a GUID; a user is an email, a display name or `@me`.

**Every subcommand and flag, with output shapes: [`references/commands.md`](references/commands.md).** Read it before using a command or flag not shown above; `azdev <group> <sub> --help` lists the same flags.

## Writing to the board

The board is shared and read by people. Make every write land right the first time.

- **One request per card.** `create --parent` sends parent, tags and sprint together; area and sprint come from the parent unless given. Check an unsure request with `--dryRun`.
- **Templates are models, the content is the task's.** When `templates/` has one for the card's type (`azdev workitem template`), read it, then write the description with this task's own facts — PRs, steps, scenarios, results — under the template's sections, leaving out a section only when it does not apply. `create` and `flow apply` refuse a missing description or the untouched template and warn on a section left out; `--template <name>` picks another model (`Publication [PROD]`), `--noTemplate` skips it.
- **Long text through a file.** Write the description or comment to a file and pass `--descriptionFile` or `comment --file`; shell-quoted JSON breaks on quotes and newlines.
- **Markdown.** Rich text is HTML unless `--format markdown` or config `richTextFormat=markdown`. Markdown keeps line breaks and lists; on `update` the format only sticks when the content changes in the same call.
- **`#<number>` links a work item.** Write `#1234` for work items only; reference a PR or any other id by its full URL.
- **Mentions** in a Markdown comment: `@<identity-id>`, the `id` of an identity field from `azdev workitem get <id> --raw`.
- **States differ per type.** A wrong state fails listing the valid ones; some types have no `Removed` — the conventions file says how the team discards those.
- **Tags:** reuse names from `azdev metadata tags`.
- **Evidence stays dated.** To complete or correct an old card that already has content (a retest, a reply to a report), add a comment rather than rewriting its description. An empty description that `flow status` flags is filled with `update --descriptionFile`.
- Writes print a compact confirmation with the browser `url` — give that link to the user.

## Reading

- `view` decodes descriptions: the storage keeps `&gt;`, `&quot;` even in Markdown fields, so compare text only after decoding.
- Attachments need the configured credential; `attachments --download` uses it from the keychain, so the token never has to be read or printed.

## Story flows

`flows.json` (next to `config.json`; `azdev config paths`) lists the child cards each story type must have. The **conventions** skill creates it when missing.

- `flow status` marks each card `done`, `open`, `missing` or `skipped` and lists `findings`: a missing card (naming a same-type child whose title misses the expected marker), a card whose description is empty or still the template, tests closed before a later fix with no retest recorded since.
- `flow apply` is idempotent: existing cards come back `exists` and are never duplicated, so re-run it after a failure. Optional cards need `--with <key>`. A `conflict` row means the story's own title would make the new card count as another one — report it to the user.
- Clear a finding by its kind:
  - missing card → `flow apply`; but when the finding names a same-type child with the wrong title, rename that child (`workitem update <id> --title`) — a new card would duplicate it;
  - empty or template description → fill it with `workitem update <id> --descriptionFile <file>` (a comment does not clear it);
  - tests closed before a later fix → a retest comment on the tests card (`comment --file`) or a new tests card.

## Limits

Pull requests, repositories and pipelines are outside the CLI — use the web UI. Exit codes: `0` ok · `1` API error or invalid flag/ID (one stderr line; 401 means the credential: the user runs `azdev login` again in their own terminal) · `2` config or credential missing (→ **setup**) or flows.json missing or invalid (→ **conventions**). A credential never passes through the chat or a command line here.
