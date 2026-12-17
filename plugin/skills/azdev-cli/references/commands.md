# azdev command reference

Every subcommand with every flag. Flags are camelCase. `azdev <group> <sub> --help` prints the same flags from the binary itself.

**Global flags (every API command):** `--json`, `--markdown` (output format; default toon), `--project <name>` (override the configured project).

**Value forms used below:**
- *sprint* — `current`, a bare number (`82`), a name (`Sprint 82`), a full path (`Project\Sprint 82`) or the iteration GUID. Unknown or ambiguous values fail before any write and suggest close names.
- *user* — email, display name, or `@me` for the authenticated account.
- *file* — a path, or `-` for stdin.

**Writes** (`create`, `update`, `set-state`, `assign`, `link`, `bulk-create`) print a compact confirmation — id, type, state, title, assignee, parent, sprint, tags, browser `url`. `--raw` returns the full work item.

**Long lists stop at 40 rows** on the commands that list `--limit` below. `--limit N` sets another number, `--all` (or `--limit 0`) shows every row; not both. A cut list is reported in the output itself: `more` has one row per cut list (`list`, `shown`, `total`, `by` — how the whole list splits, e.g. `State: New 206, Done 64`) and `all` is the exact command for every row. A result that is itself a list then prints as `{ items, more, all }`; uncut, it keeps its shape. Answer from `total` and `by` when they are enough; run `all` only when the rows themselves are needed. On `query`, `mine` and `search`, `--top` is the older name of `--limit`.

---

## workitem

### workitem view

`azdev workitem view <id>[,<id>…] [--brief] [--comments N]` — the one-call context of a card, or of several.

- `<id>` work item ID, or several comma-separated: one view per id, in the order given (one missing id fails the call).
- `--brief` small enough to read many cards: `description` and `acceptanceCriteria` become `{ chars, sections }` (their headings) or `{ chars, start }` when they have none; comment texts clipped to 400 characters; `artifacts`, `hyperlinks`, `attachments`, `images` become counts; no `url`. Fields, parent, children and links stay whole. About a fifth of the full view.
- `--comments N` latest comments to include (default 5, 1 with `--brief`; `0` = none).

Output: main fields (type, state, title, assignee, sprint, area, tags, priority, board column, dates) and `url`; `description` and `acceptanceCriteria` as text (Markdown fields decoded, HTML converted, images kept as `![](url)`); `parent`, `children`, `links` (id, type, state, title, assignee); `artifacts` (PRs, branches, commits), `hyperlinks`, `attachments`; `comments` (`total`, `shown`, `items`); `images` (every attachment URL found). Empty sections are omitted.

### workitem get

`azdev workitem get <id> [--fields <csv>] [--raw]`

- `--fields` only these fields — short (`title,state,assignedTo`) or full (`System.Title`) names.
- `--raw` the full API object (all fields, identities, links). Use it to read an identity `id` for mentions.

### workitem comments

`azdev workitem comments <id> [--top N] [--raw]` — `{ total, comments[] }` with `id`, `author`, `date`, `text`, oldest first.

- `--top N` latest comments to return (default 20).
- `--raw` keep the stored HTML/Markdown and add each comment's `format`.

### workitem attachments

`azdev workitem attachments <id> [--download <dir>]` — attached files plus images inline in the description, acceptance criteria and comments; `source` says which.

- `--download <dir>` saves every attachment with the configured credential (dir created if missing) and returns each local `path` and `bytes`. Files are named `<guid-prefix>-<fileName>` and stay inside `dir`.

### workitem history

`azdev workitem history <id>[,<id>…] [--fields <csv>] [--allFields] [--maxText N] [--limit N | --all] [--raw]` — one row per revision that changed a followed field or carries a comment: `rev`, `date`, `by`, `changes` (`Field: old → new | …`), `comment`. Several ids: one table, each row starting with its `id`.

- `--limit N` latest revisions kept per work item (default 40); `--all` every one.
- `--fields` fields to follow (short or full names). Default: title, type, state, reason, assignee, sprint, tags, board column, parent, activated/resolved/closed dates, scheduling dates and work, description.
- `--allFields` follow every field.
- `--maxText N` truncate long values (default 240; `0` = no limit).
- `--raw` the raw revisions (one full snapshot each).

### workitem template

`azdev workitem template [name] [--title <t>] [--parent <id>]` — description templates from the user's `templates/` directory (`azdev config paths`). A template is the **model** to write a card's description from — never the description itself.

- No `name`: lists the templates with their `sections` (headings).
- `name`: prints the template as raw Markdown. `--title` fills `{title}`; `--parent <id>` fills `{parentId}` and `{parentTitle}` (reads the parent). Placeholders not given stay visible.

### workitem children

`azdev workitem children <id> [--recursive] [--mine] [--open] [--state <s>] [--type <t>] [--limit N | --all]` — hydrated rows: id, type, state, title, assignee, parent.

- `--recursive` the whole subtree.
- `--mine` only mine. `--open` exclude Done/Closed/Removed/Completed. `--state` exact state. `--type` exact type.
- `--limit N` rows (default 40; a cut list counts them by state in `more`); `--all` every row.

### workitem progress

`azdev workitem progress <storyId>[,<storyId>…] [--limit N | --all]` — how far a story is, over its whole subtree. Several ids: one result per story, in the order given.

- `--limit N` rows of `open[]` per story (default 40); `--all` every one.

Output: `story` (type, state, title, assignee, `sprint`, `ageDays`, `leadTimeDays` once done, `firstActivity`, `lastDelivery`), `totals` (`items`, `todo`, `doing`, `done`, `donePct`, `removed` — removed items are left out of `items`), `effort` when items carry Effort/Story Points or Remaining Work, `sprints` the children span, `byType` and `byAssignee` (items, todo, doing, done, donePct), `open[]` with `ageDays`, `daysInState`, `daysSinceChange`, longest wait first. Buckets come from each type's state categories, so a custom state (`staging`, `Committed`) lands where the process puts it.

### workitem digest

`azdev workitem digest <id>[,<id>…] | --sprint <sprint> [--mine] [--type <csv>] [--flow <name>] [--limit N | --all] [--teamId <id>]` — one row per story, for reading many at once: what a `view`, a `progress` and a `flow status` per story would say, in one table.

- `<id>` story IDs, comma-separated, kept in that order (a missing id fails the call). Or `--sprint` the stories of a sprint, most idle first: its items of the flows.json `parentTypes`, or `--type <csv>` to say which types are stories; `--mine` the stories holding one of my cards in it.
- `--flow` audit every story with this flow (default: the one for its type).
- `--limit N` rows (default 40; a cut list counts every story by state in `more`); `--all` every row.

Rows: `id`, `type`, `state`, `title`, `assignedTo`, `sprint`; the direct children as `cards` (removed left out), `todo`, `doing`, `done`, `donePct` by state category; `missing` (flow card keys with no card) and `findings` (how many the audit has) — empty when no flow applies or there is no flows.json; `lastMove`, `lastBy` (the story or card that changed last, and who), `idleDays` since then; `comments` (the story's) and `lastComment` (`author date: text`, clipped to 160 characters). The full text of a story: `workitem view <id>` (`--brief` for several).

### workitem changes

`azdev workitem changes [--sprint <sprint> | --story <id>] [--by <user>] [--assignedTo <user>] [--cards] [--since <when>] [--checkpoint <name>] [--peek] [--teamId <id>]` — what was done since the last check, read from each card's revisions: the team's monitor. Like `inbox`, it moves its last check forward and is never cut, since a row left out would be lost.

- Scope: `--sprint` the cards in a sprint (the default: `current`); `--story <id>` the story and its direct children; `--by <user>` only what this person did — alone, across the project (`--by @me --since 7d` is what I did this week). `--assignedTo` only cards assigned to that user now.
- `--cards` one row per card instead of one per story; `--story` always gives cards.
- `--since` look back from `7d`, `2w`, `today`, `yesterday`, `YYYY-MM-DD` or an exact instant instead of the last check (first check: `1d`).
- `--checkpoint <name>` which last check to read and move. Default: one per scope (`sprint:current`, `story:123`, `by:@me`), so a sprint monitor and a look at one story keep separate windows. Kept per project in `changes.json`, next to `config.json`.
- `--peek` leave the last check where it is.

Output: `since`, `cards` (how many changed), `checkpoint`, `next`.
- Per story (default): `stories[]` — `id`, `type`, `state`, `title` of the story (`(no story)` for cards with no parent), `cards` changed, `new` (created in the window), `finished` (reached a done state, by state category), `reassigned` (owner changed), `comments`, `states` (transitions, e.g. `Active→Done 3, New→Active 2`), `by` (who, by how many cards), most changed first. `next` is the per-card detail of the same window: `--cards --since <since> --peek`.
- Per card (`--cards`, `--story`): `stories[]` (`id`, `type`, `state`, `title`, `cards`) and `changes[]` grouped by story: `id`, `story`, type, state, title, assignee, `change` (`new` or `changed`), `by` (latest first), `last`, `comments`, `changes` — each followed field from its value before the window to its value now (`State: New → Active | AssignedTo: ∅ → Ana | Description: edited`); empty for a new card, whose state and owner are in the row. `next` reads those stories with `workitem digest`.

### workitem query

`azdev workitem query [filters] [--where <wiql>] [--fields <csv>] [--orderBy <order>] [--limit N | --all] [--count | --groupBy <csv>] [--printWiql]` — a free query, newest change first. Filters combine with AND:

- `--type`, `--state` one value or several, comma-separated. `--open` exclude finished states.
- `--mine`, `--assignedTo <user>` or `--unassigned` (one of them).
- `--sprint <sprint>`, `--area <path>` (subareas included), `--parent <id>` (direct children).
- `--tags a,b` carrying every tag. `--text <t>` in title or description.
- `--createdSince`, `--changedSince`, `--closedSince`: `7d`, `2w`, `3m`, `1y`, `today`, `yesterday` or `YYYY-MM-DD`.
- `--where "<condition>"` any extra WIQL condition, ANDed. Field names in brackets may be short: `[priority] = 1`, `[assignedTo] = @me`, `[Remaining Work] > 4`, `[Custom.Squad] = 'Core'`; quoted text is left alone (`[title] CONTAINS '[PROD]'`). Macros work: `@me`, `@today - 7`.
- `--wiql "<query>"` or `--wiqlFile <file>` a whole WIQL query (starting with `SELECT`), run as given — no filter flags with it. Its `SELECT` columns are returned unless `--fields` says otherwise; `FROM WorkItemLinks` queries return their targets.

Output:
- Rows (default): id, type, state, title, assignee, parent; `--fields` exactly these columns, in that order, empty where an item has no value. `--orderBy "closed desc, id"` (default `changed desc`). `--limit N` max rows (default 40; `--top` is its older name); `--all` or `--limit 0` every match. Reaching the limit adds `more` with the `total` that match and `all`, the command for every row.
- `--count` → `{ count }` over every match. `--groupBy state,assignedTo` → `{ total, groups[] }`, one row per combination with its `count`, largest first.
- `--printWiql` → `{ wiql }`, the query the flags build, without running it.

Field names (`--fields`, `--groupBy`, `--orderBy`, `[…]` in `--where`): aliases `id, title, state, reason, type, assignedTo, createdBy, changedBy, tags, parent, area, sprint, created, changed, activated, resolved, closed, stateChange, priority, severity, effort, storyPoints, remaining, originalEstimate, completedWork, description, history, boardColumn, boardLane, commentCount`; else a reference name, a display name (`Remaining Work`) or the last segment of a custom field (`squad` for `Custom.Squad`). Unknown names fail with suggestions; `azdev metadata fields` lists them all. More than 20,000 matches fails asking to narrow the filters.

### workitem mine

`azdev workitem mine [--sprint <sprint>] [--state <s>] [--open] [--limit N | --all]` — my items, newest first.

- `--sprint` only that sprint. `--path` full iteration path instead (not both).
- `--state` exact state. `--open` exclude finished states. `--limit N` max rows (default 40; `--top` is its older name); `--all` every item.

### workitem inbox

`azdev workitem inbox [--since <when>] [--peek]` — what reached me since the last check (cards others changed, cards taken from me, watched cards, mentions), then moves the last check to now and archives the watched cards that finished. The last check is kept per project in `inbox.json`, next to `config.json` (`azdev config paths`).

- `--since` look back from `7d`, `2w`, `today`, `yesterday`, `YYYY-MM-DD` or an exact instant (`2026-12-16T03:00:00Z`) instead of the last check. The first check looks back `1d`.
- `--peek` leave the last check and the watch list where they are.

Output: `since` (start of the window); `urlBase` (a card's browser url is it plus the card's id — rows carry only the id); `assigned[]` — cards assigned to me that someone else changed in the window, read from each card's history, so a later change of mine does not hide theirs: id, type, state, title, `ChangedBy` (everyone else who changed it, latest first), `ChangedDate` (the latest of their changes), `change` (`new` when created in the window, else `changed`); `removed[]` — cards someone else took from me in the window (reassigned or left with no assignee; not the ones I handed over), from each card's history: id, type, state, title, `AssignedTo` (now; empty when nobody), `RemovedBy`, `RemovedDate` (the latest time it left me); `watched[]` — the watched cards (`workitem watch`) and their direct children, not assigned to me, that someone else changed in the window, read from each card's history: id, `Watched` (the watched card it belongs to), type, state, title, `AssignedTo`, `ChangedBy`, `ChangedDate`, `change` — a card already in `assigned` or `removed` is not repeated; `closed[]` — watched cards finished: done or removed by state category (a custom state counts by its category), **and so is every direct child** — a story whose review or publication card is still open stays watched: id, type, state, title. A check without `--peek` moves them to the archive (`workitem watch --archived`); `mentions[]` — comments made in the window that mention me, not my own, newest first: card `id`, `Title`, `author`, `date`, `text`. A mention is found by my identity id in the comment, in HTML or Markdown. Mentions are looked up among the cards the `@RecentMentions` WIQL macro returns (last 30 days).

### workitem watch

`azdev workitem watch [<id>] [--remove] [--archived]` — follow a card besides my own cards: the inbox lists the changes others make to it and to its direct children (a story whose review, tests and publication cards are other people's). Prints the watch list after the change. The list is kept per project in `watch.json`, next to `config.json`; a malformed file exits `1` and is left untouched.

- `<id>` start watching it (a card that does not exist exits `1`); watching an archived card brings it back. No id lists the watched cards: id, type, state, title, `AssignedTo`, `since` (when watching started), `url`.
- `--remove` stop watching the card given (also drops it from the archive); a card not watched exits `1`.
- `--archived` list the archive instead — watched cards that finished with all their children, which `workitem inbox` moved there; rows add `archivedAt`.
- `flow apply` (without `--dryRun`) watches its story by itself.

### workitem search

`azdev workitem search <query> [--limit N | --all]` — text in title or description, newest first. `--limit N` max rows (default 40; `--top` is its older name); `--all` every match.

### workitem recent

`azdev workitem recent [--top N] [--skip N]` — recently changed items (default `--top 10 --skip 0`).

### workitem list

`azdev workitem list [--query <wiql>] [--limit N | --all]` — raw WIQL, hydrated with the queried columns; rows cut at `--limit` (default 40). Default query: every item of the project, newest first. Prefer `workitem query`, which builds the WIQL from flags and also counts and groups.

### workitem create

`azdev workitem create --type <t> --title <t> [options]` — one request, parent link included.

- `--type`, `--title` required. Unsure of the type name: `azdev metadata types`.
- `--parent <id>` child of this item; area and sprint come from the parent unless given.
- `--tags` separated by `;` or `,`.
- `--sprint <sprint>` or `--iterationPath <path>` (not both). `--areaPath <path>`.
- `--description <text>` or `--descriptionFile <file>` (not both).
- **Template check.** When `templates/<type>.md` exists (or `--template <name>` picks another), the description is required and written from it: a missing description, or the untouched template, fails before anything is sent; a template section left out prints a warning. The confirmation says which `template` was used. `--noTemplate` skips the check.
- `--assignedTo <user>`. `--state` initial state.
- `--format html|markdown` format of the description; default: Markdown when a template applies, else config `richTextFormat`, else HTML.
- `--dryRun` print the resolved request (fields, parent link, resolved user and sprint) without creating.
- `--raw` full created item.

### workitem update

`azdev workitem update <id> [--fields <json>] [--title <t>] [--descriptionFile <file>] [--sprint <sprint>] [--format html|markdown] [--raw]` — at least one change is required.

- `--fields` JSON object keyed by reference name: `'{"System.State":"Active","System.Tags":"a; b"}'`. An empty string clears a field.
- `--title`, `--descriptionFile`, `--sprint` shortcuts for the common fields.
- `--format` only sticks when the field's content also changes in the same call.

### workitem comment

`azdev workitem comment <id> (--text <t> | --file <file>) [--format html|markdown] [--raw]`

- `--format markdown` keeps line breaks and `#id` links; HTML (the API default) collapses `\n` into spaces. Default: config `richTextFormat`. A warning is printed if the server still stores HTML.
- `--raw` the full comment object.

### workitem comment-edit

`azdev workitem comment-edit <id> <commentId> (--text <t> | --file <file>) [--format html|markdown] [--raw]` — replaces the whole text of a comment; `<commentId>` is the `id` from `workitem comments`. Only the comment's author can edit it. A missing comment fails with `Comment <commentId> not found on work item <id>`.

- `--format` as in `workitem comment`: give the format the new text is written in.
- `--raw` the full comment object.

### workitem set-state

`azdev workitem set-state <id> --state <s> [--comment <t>] [--raw]` — an invalid state fails with the valid states of that item's type. `--comment` goes to the item's history.

### workitem assign

`azdev workitem assign <id> --to <user> [--raw]`

### workitem link

`azdev workitem link <id> --targetId <id> --linkType <type> [--comment <t>] [--raw]` — `<id>` is the source.

Link types: `System.LinkTypes.Hierarchy-Forward` (child), `System.LinkTypes.Hierarchy-Reverse` (parent), `System.LinkTypes.Related`, `System.LinkTypes.Dependency-Forward` (successor), `System.LinkTypes.Dependency-Reverse` (predecessor), `System.LinkTypes.Duplicate-Forward` / `-Reverse`. A card has one parent: linking a second one fails — to change it, use `workitem move`.

### workitem move

`azdev workitem move <ids> (--parent <id> | --noParent) [--dryRun] [--raw]` — moves cards to another parent (story). `<ids>` is one id or a comma-separated list (`101,102`). One request per card removes the current parent link and adds the new one, so a card is never left without a parent halfway; sprint, area and the rest of the card stay as they are.

- `--parent <id>` the new parent. `--noParent` only removes the current parent link.
- The new parent and every card are read before anything is written: a wrong id fails without moving any card.
- Each row has `from` (the previous parent, `null` when there was none) and `action`: `moved`, or `unchanged` when the card already hangs where asked — nothing is sent for it, so re-running after a failure is safe.
- `--dryRun` prints `{ dryRun, to, cards[] }`, each card with `from` and `action` `move` or `unchanged`, without moving.
- `--raw` the full work items.

### workitem bulk-create

`azdev workitem bulk-create --items '<json-array>' [--raw]` — one entry per item, run in order and not atomic: after a failure the earlier items already exist, so check with `workitem children <parentId>` before re-running (unlike `flow apply`, a re-run creates them again).

- Create: `{"workItemType":"Task","title":"A","parentId":1200,"tags":"x","sprint":"current","assignedTo":"@me","description":"…","format":"markdown"}`. Each create goes through the same template check as `create`; `"template":"<name>"` picks another, `"noTemplate":true` skips it.
- Update: `{"id":42,"fields":{"System.State":"Done"}}`.
- `--raw` returns `{ count, workItems }` with full objects. For a story's standard cards, prefer `flow apply`.

---

## sprint

### sprint brief

`azdev sprint brief [sprint] [--mine | --assignedTo <user>] [--type <csv>] [--product] [--stuckDays N] [--top N] [--teamId <id>]` — the sprint at a glance in one call (about 2 KB), where `progress`, `aging`, `carryover`, `flow status --sprint` and `query --unassigned` would take five.

- `--mine`, `--assignedTo`, `--type`, `--product` as in `sprint progress`. With a person, `unassigned` is left out; with `--assignedTo`, the flow audit too.
- `--stuckDays N` an item in progress this many days or more in its state is stuck (default 5).
- `--top N` rows listed per risk (default 5); each `count` covers them all.

Output: `sprint`, `totals` and `pace` (as `sprint progress`), `byAssignee` (items, todo, doing, done, donePct); `stuck` (`count`, `items`: in progress the longest), `unassigned` (`count`, `items`: open with no assignee), `carriedIn` (`count`, `pct`, `items`: the most carried, with `carried` and `since`), `flow` when flows.json declares `parentTypes` (`stories`, `missingCards` — stories missing a card, `findings`, `byCard` — findings per card key); `next` — the command that lists each part whole, with the same filters.

### sprint items

`azdev sprint items [sprint] [--mine] [--assignedTo <user>] [--type <t>] [--state <s>] [--open] [--limit N | --all] [--teamId <id>]` — hydrated rows of the sprint (default `current`). `--limit N` rows (default 40; a cut list counts every item by state in `more`); `--all` every item. For numbers alone, `sprint progress` or `workitem query --groupBy` answer without the rows.

### sprint summary

`azdev sprint summary [sprint] [--assignedTo <user>] [--operational <csv>] [--limit N | --all] [--teamId <id>]` — a person's delivery grouped by story. `--limit N` rows per list (`stories`, `orphans`, `operational`; default 40); `--all` every row.

Output: `sprint`, `assignee`, `totals` (cards, done, product, operational, stories, byType), `stories[]` (`story`, `inSprint` — the person's cards in the sprint, `cycle` — the story's other cards, any assignee and sprint, with `Sprint`), `orphans` (cards with no parent), `operational`. Removed cards are left out. `--assignedTo` defaults to you; `--operational` defaults to `operationalTypes` in flows.json.

### sprint progress

`azdev sprint progress [sprint] [--mine] [--assignedTo <user>] [--type <csv>] [--product] [--daily] [--teamId <id>]` — how far a sprint is (default `current`).

Output: `sprint` (`startDate`, `finishDate`, `workingDays`, `daysElapsed` — today not counted, `daysLeft`, `timeElapsedPct`, `state` not started|running|finished), `totals` (`items`, `todo`, `doing`, `done`, `donePct`, `removed` apart), `pace` (`expectedDonePct` = time elapsed, `actualDonePct`, `gap`, `status` ahead | on track | behind), `effort` when items carry estimates, `byState` (state, bucket, count), `byType`, `byAssignee`.

- Buckets follow each type's state categories: Proposed → todo, InProgress/Resolved → doing, Completed → done.
- `--daily` adds `daily[]` (`date`, `items`, `done`, `donePct`) at the end of each working day so far — a burn-up that also shows scope added mid-sprint. Two queries per day.
- `--product` leaves out the `operationalTypes` of flows.json. `--type` only these types.

### sprint carryover

`azdev sprint carryover [sprint] [--mine] [--assignedTo <user>] [--type <csv>] [--product] [--open] [--lookback N] [--limit N | --all] [--teamId <id>]` — work pushed from sprint to sprint (default `current`).

- `--limit N` rows per list (`carriedIn`, `expected`, `carriedOut.items`; default 40); `--all` every row. `carriedIn` comes most carried first, so a cut keeps the worst; `totals` and `byAssignee` count every item.

- An item is **carried** once for every earlier sprint (the team's, by dates) it was still unfinished in at that sprint's end — read with ASOF queries, so it reflects the board as it was. `--lookback N` earlier sprints to check (default 6). `--open` only items not finished yet.
- flows.json `backlogSprints` (waiting lists such as a parking-lot sprint) are never counted as a sprint an item was carried from. Items fitting a card with `expectedCarryover: true` (a production publication waiting for its deploy window) go to `expected[]` instead of the count.
- Output: `lookedBack`, `totals` (`items`, `carriedIn`, `carriedInPct`, `timesCarried`, `expected`), `byAssignee`, `carriedIn[]` (`carried` — how many earlier sprints it was left unfinished in — and `since`, the first of them), `expected[]`.
- A finished sprint adds `carriedOut`: the items unfinished at its end and where each is now — `moved` (to another sprint), `parked` (in a backlog sprint), `expected`, `closed late` (still in the sprint, finished after its end), `still open`, `removed` — with counts per kind.
- Earlier sprints are the team's sprints that started before this one and ended by its first day; overlapping sprints are not earlier. `--lookback` must be at least 1.

### sprint current

`azdev sprint current [--teamId <id>]` — `id`, `name`, `path`, start and finish dates.

### sprint list

`azdev sprint list [--teamId <id>]` — the team's iterations.

### sprint capacity

`azdev sprint capacity [sprint] [--teamId <id>]` — per member: activities (`name`, `capacityPerDay`) and days off; team totals.

`--teamId` everywhere: the team whose `current` sprint (or capacity) to use; default: the project's default team.

---

## flow

Driven by `flows.json` (path: `azdev config paths`). A missing or invalid file exits `2` listing every problem.

### flow status

`azdev flow status <storyId> [--flow <name>]` or `azdev flow status --sprint <sprint> [--mine] [--flow <name>] [--teamId <id>]`

- Per story: `cards[]` (`key`, `type`, `status` done|open|missing|skipped, `ids`, `state`, `assignedTo`), `findings[]`, `others[]` (children that fit no card).
- `--sprint`: one row per story (`missing` keys, number of `findings`) plus the findings list. `--limit N` rows of `stories` and `findings` (default 40; a cut `findings` list counts them by card key in `more`); `--all` every row. `--mine` only stories holding one of my cards in that sprint. `--flow` audits every story with that flow; several flows applying to one type is an error asking for it.

### flow apply

`azdev flow apply <storyId> [--flow <name>] [--only <keys>] [--skip <keys>] [--with <keys>] [--sprint <sprint>] [--name <feature>] [--titles <json>] [--descriptions <dir>] [--noTemplate] [--dryRun]`

- Rows: `key`, `action` (exists | created | would-create | skipped | conflict), `ids`, `type`, `title`, `assignedTo`, `state`, `sprint`, `template` (the model the card's description follows), `description` (provided | missing | invalid); `conflicts[]` explains each conflict, `warnings[]` lists template sections left out.
- `--descriptions <dir>` one `<key>.md` per card to create, written from that card's template (`template` in the row). The model is the card's inline `description` in flows.json, else `templates/<card template or type>.md`. A missing, untouched or unknown-key description fails before **any** card is created. `--noTemplate` creates without descriptions.
- `--only` only these keys (optional ones included). `--skip` all but these. `--with` optional cards to create too.
- `--sprint` sprint for every created card, over the card's own and the story's.
- `--name "<feature>"` fills `{title}` in the cards' titles (and inline descriptions) with the feature's name instead of the story's title — a feature spanning repositories under a story named otherwise. `{parentTitle}` in templates stays the story's title. The output echoes `name`.
- `--titles '{"pub-prod":"Deploy API + app [PROD]"}'` whole titles by card key (`{title}`/`{id}` allowed). A title must still match its card's `match`, or the row is a `conflict` and the card is not created; an unknown key or an empty title exits before anything is created; a title for a card that already exists or is skipped is not applied and comes back in `warnings`.
- `--dryRun` the plan without creating — run it first to see which templates to write. An unknown key exits `1` before anything is created.
- Without `--dryRun` the story is added to the watch list (`workitem watch`) and the output carries `watching: true`, so the inbox brings the changes others make to its cards.

### flow list

`azdev flow list` — the defined flows and their cards.

---

## board

### board list

`azdev board list [--teamId <id>]` — boards of the team (IDs and names for the other board commands).

### board columns

`azdev board columns <boardId> [--teamId <id>]`

### board items

`azdev board items <boardId> [--limit N | --all] [--teamId <id>]` — cards with id, title, state, type, assignee and board column; at most 200 are read (a warning on stderr when hit), and `--limit N` of them shown (default 40); `--all` every card read.

### board move

`azdev board move <cardId> --boardId <id> --columnId <id-or-name> [--teamId <id>]` — sets the board's column field; returns `{ id, board, column }`. A wrong column fails listing the available ones.

### board members

`azdev board members [--teamId <id>]` — `displayName`, `uniqueName` (the email for `--assignedTo`), `isTeamAdmin`.

---

## metadata

### metadata types

`azdev metadata types [--type <name>] [--raw]` — types with their states. `--type` one type (case-insensitive; unknown exits `1` listing the types). `--raw` colors, icons, fields, transitions.

### metadata fields

`azdev metadata fields [--search <text>] [--raw]` — the project's fields: `referenceName`, `name`, `type` — the names `workitem query` takes. `--search` keeps fields whose name or reference name contains the text. `--raw` the full field objects.

### metadata tags

`azdev metadata tags [--raw]` — existing tag names; reuse them instead of inventing variants.

---

## stats

Numbers over time. Every stats command takes `--mine`, `--assignedTo <user>`, `--type <csv>`, `--product` (leaves out flows.json `operationalTypes`) and `--teamId <id>` (whose sprints). Done means the Completed state category of each type; removed items never count. Sprint progress and carry-over live under `sprint`, a story's progress under `workitem progress`.

### stats throughput

`azdev stats throughput [--by sprint|week] [--last N] [--mine] [--assignedTo <user>] [--type <csv>] [--product] [--teamId <id>]` — delivered items.

- `--by sprint` (default): the team's last `N` sprints that have started (default 6; flows.json `backlogSprints` left out). Each row: `sprint`, `start`, `finish`, `planned` (items in it at its end), `done` (done at its end), `donePct`, `notDone`, `current` (still running). Read as of each sprint's end, so later moves do not rewrite it.
- `--by week`: items closed per ISO week, the last `N` weeks; the running week is `current`. The close day is ClosedDate, or the last state change for a type that does not set it (same in `cycle-time`).
- `avgDone`, `medianDone` (and `avgDonePct` by sprint) over the finished periods only.

### stats cycle-time

`azdev stats cycle-time [--since <date> | --sprint <sprint>] [--by type|assignedTo|none] [--mine] [--assignedTo <user>] [--type <csv>] [--product] [--teamId <id>]` — how long delivered items took.

- Scope: items closed since `--since` (default `90d`; `3m`, `1y`, `YYYY-MM-DD`), or the done items of `--sprint`.
- `leadTimeDays` (created → closed) and `cycleTimeDays` (activated → closed): `items`, `avg`, `median`, `p85`, `max`.
- `boardHabits`: how far those numbers measure the work rather than the board — `createdNearClose` (created less than an hour before closing: registered after the work), `activatedNearClose` (entered an in-progress state less than an hour before closing), `neverActivated` (no cycle time). A `caveat` appears when at least 20% of the activated items or 10% of all items moved that late; then prefer lead time and pass the caveat on with the numbers.
- `byType` / `byAssignee` (`--by`, default type): `items`, `leadMedian`, `leadP85`, `cycleMedian`, `cycleP85`. `slowest[]` the five longest.

### stats aging

`azdev stats aging [--sprint <sprint>] [--state <csv>] [--inProgress] [--minDays N] [--top N] [--includeParked] [--mine] [--assignedTo <user>] [--type <csv>] [--product] [--teamId <id>]` — open items by how long they have sat in their current state.

- `--inProgress` only items already started (what is stuck rather than waiting to start). `--minDays N` only items at least `N` days in their state. `--top N` items listed (default 20).
- Items in flows.json `backlogSprints` are left out (`parkedLeftOut` counts them) unless `--includeParked`.
- Output: `open`, `inFinishedSprints` (open items sitting in a sprint already over — left behind), `daysInState` summary, `distribution` (`0-7`, `8-14`, `15-30`, `31-90`, `91+` days), `items[]` (`sprint`, `sprintOver`, `ageDays`, `daysInState`, `daysSinceChange`), longest wait first.

---

## project

### project list

`azdev project list [--top N] [--skip N] [--state <state>]` — `--state` one of `all`, `wellFormed`, `createPending`, `deleted`, `deleting`, `new`, `unchanged`.

### project get

`azdev project get <projectId> [--capabilities]`

### project create

`azdev project create --name <name> [--description <d>] [--visibility private|public]` — visibility defaults to `private`; anything else exits `1`.

### project areas

`azdev project areas <projectId>` — `{ name, path }`; `path` is ready for `System.AreaPath`.

### project iterations

`azdev project iterations <projectId>` — `{ id, name, path, startDate, finishDate }`; `path` is ready for `System.IterationPath`.

### project create-area

`azdev project create-area --projectId <id> --name <name> [--parentPath <path>]`

### project create-iteration

`azdev project create-iteration --projectId <id> --name <name> [--parentPath <path>] [--startDate <ISO>] [--finishDate <ISO>]`

### project processes

`azdev project processes` — `{ id, name, description, isDefault }`.

### project work-item-types

`azdev project work-item-types <processId>` — types of a process. For the current project's types and states, `azdev metadata types`.

### project work-item-fields

`azdev project work-item-fields --processId <id> --witRefName <ref>` — `{ referenceName, name, type, required }`.

---

## login

### login

`azdev login` — the user runs it in their own terminal: it reads the credential the configured `authType` needs (the PAT by default, or the password of `username` for NTLM and Basic) without echo, checks it against Azure DevOps and stores it in the OS keychain only when it is accepted. It refuses to run without a terminal (exit `1`), so an agent never runs it: ask the user to. With `authType entra` it only checks who they are, after `az login`. A missing `orgUrl`, `project` or `username` exits `2` naming the command that sets it. Output: `orgUrl`, `project`, `user`, `email`, `credentialSource`.

---

## config

### config show

`azdev config show` — the config file with credentials redacted, plus `credentialSource` (`env`, `keychain` or `none`).

### config paths

`azdev config paths` — `config`, `flows`, `conventions`, `templates` (the directory), `inbox` (last check of `workitem inbox`), `watch` (cards followed by `workitem watch`), `changes` (last checks of `workitem changes`), each with `path` and `exists`.

### config get

`azdev config get <key>` — credential keys print `***`.

### config set

`azdev config set <key> <value>` — `personalAccessToken` and `password` go to the OS keychain, but from the command line, so they land in the shell history and the transcript: the user stores them with `azdev login` instead. Every other key goes to `config.json` (mode 0600). Keys: `orgUrl`, `project`, `authType` (pat, entra, ntlm, basic), `richTextFormat` (html, markdown), `isOnPremises`, `collection`, `apiVersion`, `username`, `domain`.

### config unset

`azdev config unset <key>` — exits `1` when the key was not set.

---

## serve

Not a group of subcommands: one command that takes an action as a positional. It is a local daemon with a cache for long-lived clients such as a terminal panel; a skill rarely needs it, and the protocol is in `docs/serve.md` of the repository.

### serve

`azdev serve [start|stop|status] [--port N] [--idleExit D]` — the action decides what it does; `--json` and `--markdown` change the output format.
- `start` runs the daemon in the background and returns once it answers, without waiting for a sync. One of the same version already running is left alone; one of another version is replaced. Prints `started`, `port` and the status, never the token.
- `stop` ends the daemon that answers.
- `status` prints `running` and, when one answers, its port, version, login, cache and sync state.
- No action runs the daemon in the foreground. A second daemon exits `75`.
- `--port` — TCP port on 127.0.0.1 (default: any free port).
- `--idleExit` — exit after this long with no client and no request: `30m`, `2h`, `0` for never (default `2h`).

---

## Exit codes

`0` success · `1` API error (one stderr line, status code prefix; a 401 adds a credential hint) or an invalid flag/ID · `2` config or flows.json missing/invalid, or no credential found · `75` `azdev serve` while another daemon holds the lock.
