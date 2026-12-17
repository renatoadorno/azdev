---
name: management
description: "A manager's questions about an Azure DevOps board, answered through azdev in one call each, at low token cost. Use for how a sprint is going; reading or comparing many stories at once; what the team did since the last look (a daily or recurring monitor); planning the next sprint; one person's delivery or activity; a sprint retrospective."
---

# Managing a board with azdev

Preflight, value forms (sprint, user) and writing to the board follow the **azdev-cli** skill. This one picks the command for a manager's question: each question below has one command that answers it, and every further call is a **drill-down** the previous output named.

## Drill down

1. Run the widest command for the question (Recipes).
2. Answer from its counts first: `totals`, `count`, and for a cut list `more[].total` and `more[].by` (how the whole list splits) usually settle it.
3. Drill down only where the answer needs rows or text, with the command the output names: `next` (`sprint brief`, `workitem changes`) or `all` (a list cut at 40). Rows before text: `workitem digest` → `workitem view <ids> --brief` → `workitem view <id>` for the one card whose wording matters.

Done when the question is answered with the numbers and ids the outputs gave, and each call after the first was named by a `next` or `all` of the call before it.

## Recipes

- **How is the sprint going?** → `azdev sprint brief [sprint]`. Pace against time, load per person, then each risk as a count plus its first rows: `stuck` (in progress `--stuckDays` or more), `unassigned`, `carriedIn` (left unfinished in earlier sprints), `flow` gaps by card. `--mine` or `--assignedTo` for one person, `--product` to leave out operational work.
- **Read many stories** → `azdev workitem digest <id>,<id>,…`, or `--sprint <s>` for a sprint's stories, most idle first. One row per story: cards by state, `donePct`, `missing` flow cards, `lastMove` and `lastBy`, `idleDays`, `lastComment`. The text of a few: `azdev workitem view <id>,<id> --brief`.
- **What changed since the last look** → `azdev workitem changes` (the current sprint; `--story <id>` for one story, `--by <user>` for one person's activity). Per story: cards changed, `new`, `finished`, `reassigned`, `comments`, state transitions and who. It moves its checkpoint, so a recurring monitor runs it plainly on each tick and reads only what is new; `--peek` looks without moving it. `next` is the per-card detail of the same window.
- **Plan the next sprint** → `azdev sprint capacity <next>` for who is available, `azdev sprint carryover` for what keeps sliding, `azdev workitem digest --sprint <next>` for what is already in it. The backlog in numbers: `azdev workitem query --sprint <backlog> --groupBy state,assignedTo`.
- **One person's delivery** → `azdev sprint summary <s> --assignedTo <user>`, grouped by story. Their activity in a period: `azdev workitem changes --by <user> --since 7d --peek`.
- **Retrospective** → `azdev sprint progress <s> --daily` (burn-up and scope added), `azdev sprint carryover <s>` (where the unfinished went), `azdev stats cycle-time --sprint <s>` (pass on its `caveat` with the numbers).

## Cost

- One call per question; batch ids (`view 1,2,3 --brief`, `progress 1,2,3`, `history 1,2,3`) where a loop would call once per card.
- Lists stop at 40 rows. `more` says what was left out; `--limit N` or `--all` only when the rows themselves are the answer.
- A recurring monitor schedules `workitem changes` alone; `sprint brief` once a day covers the rest.
