# Roadmap

Planned features, in the order they are expected to land.

One rule decides what gets in: azdev only shows what Azure DevOps already knows. A feature that needs someone to type data by hand (time spent, energy, focus) stays out: that data stops being filled in, and the feature goes stale with it.

## Done

- **`workitem activity`** (what I did, read from revisions) landed in 0.12.0 as `workitem changes --by <user>`: each card's revisions are read back to the window, only that person's are kept, and the result is one row per story or, with `--cards`, per card.
- **Skill recipes** for standup, weekly report and retrospective landed in 0.12.0 as the plugin's `management` skill, next to `sprint brief` and `workitem digest`.

## Next

### 2. `sprint scope`: what entered and left a sprint, by story

- **Problem:** `sprint progress --daily` shows the item count growing, but not why. On a real board the count tripled within four days of the sprint start. Almost all of that came from cards created under stories already planned, so counting cards labels normal work as unplanned.
- **What:** `azdev sprint scope [sprint] [--baseline <when>] [--mine]` compares the sprint at a baseline with now, or with its end once it is over. It lists the stories that entered after the baseline, the stories that left, and the items of `operationalTypes` (flows.json) created during the sprint, which are the unplanned work. A new card under a story that was already in the sprint is not new scope.
- **How:** WIQL `ASOF`, as `sprint carryover` already does (`src/services/StatsService.ts`). Each card's story comes from `System.Parent`. The classification is a pure function next to `src/services/stats.ts`.
- **Open:**
  - The default baseline. The end of the first day is the candidate, because planning spills over day one.
  - Counts only, no hours. Remaining and original work are rarely filled: on the same board, no closed item had Completed Work, and under 1% had Original Estimate.

## Later

### 3a. `sprint plan`: the next sprint against the team's capacity

- **Problem:** planning takes `sprint capacity`, `sprint carryover` and a `workitem digest` of the next sprint, then the arithmetic by hand.
- **What:** `azdev sprint plan <next>` sets each person's capacity against their load already in the next sprint and what is likely to slide from the current one, and lists the backlog candidates.
- **Open:** load in cards or in effort; effort is rarely filled on the board this was checked against.

### 3b. `sprint summary --team`: everyone's delivery in one call

- **Problem:** `sprint summary` covers one person; the whole team takes one call each.
- **What:** one compact row per person and story, the cycle cards left out.

### 4. `workitem link --url`

- **Problem:** `workitem link` only links work items, so a pull request or a document ends up as a URL inside a description.
- **What:** `azdev workitem link <id> --url <url> [--comment <t>]` adds a `Hyperlink` relation.
- **Open:** whether an `ArtifactLink` to a pull request is worth it. It needs the repository connected to the project, while a `Hyperlink` works for any URL. Finding which pull request belongs to which card stays outside azdev.

## Maybe

### 5. Flow for a card inside a shared parent

- **Problem:** hot fixes often live under one long-lived support story, and each hot fix has its own publication cards as siblings. `flow apply` matches cards among the parent's children, so the second hot fix finds the first one's `[PROD]` card and reports it as `exists`.
- **Idea:** a flow whose target is the card itself. Its cards are created under the target's parent and linked to the target with `Related`, and `flow status` finds them through that link instead of the title.
- **Open:** whether it pays off. Decide that before designing it.

### 6. Perennial cards in flows.json

- **Problem:** catch-all cards ("log your dailies here") stay open forever and move from sprint to sprint, so they show up in team-wide `sprint carryover` and `stats aging`.
- **Idea:** a list of ids to ignore in flows.json, like `backlogSprints`. It only matters for queries without `--mine`.

## Not planned

These ideas were considered and left out. They are listed so they are not proposed again:

- **Estimated vs actual time:** it needs Original Estimate and Completed Work, which the board this was checked against does not fill.
- **Energy, focus, deep-work hours, context switches, time blocking:** typed by hand, with no source in Azure DevOps.
- **Creating a daily-meeting card every day:** it is one `workitem create`; scheduling it belongs to cron or the agent.
- **Branch names and commit messages carrying the card id, matching pull requests to cards:** this is repository tooling, outside azdev.
- **Inferring type and tags from a description:** the agent's job, with `metadata types`, `metadata tags` and the user's `conventions.md`.
- **Notifications (Slack, Teams), scheduled syncs, HTML dashboards:** `azdev serve` already feeds live clients.
