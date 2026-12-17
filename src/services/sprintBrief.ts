/**
 * Pure rules of `sprint brief`: the sprint at a glance from the results of progress,
 * aging, carry-over, the unassigned items and the flow audit — each risk as a count
 * plus its first rows, so one call answers "how is the sprint going".
 */

import { groupCounts } from './queryBuilder';
import type { WorkItemRow } from './workItemUtils';

type Result = Record<string, unknown>;

export interface BriefParts {
  progress: Result;
  aging: Result;
  carryover: Result;
  /** Open items of the sprint with no assignee; absent when the brief is about one person. */
  unassigned?: WorkItemRow[];
  /** `flow status --sprint` result; absent without flows.json. */
  flow?: Result;
}

function rows(value: unknown): Result[] {
  return Array.isArray(value) ? value.filter((row): row is Result => typeof row === 'object' && row !== null) : [];
}

function pick(row: Result, keys: string[]): Result {
  return Object.fromEntries(keys.map(key => [key, row[key] ?? '']));
}

/** `tests: missing Task card` → `tests`: a finding starts with the card key it is about. */
function findingCard(finding: unknown): string {
  return String(finding ?? '').split(':')[0] ?? '';
}

function flowSummary(flow: Result): Result {
  const stories = rows(flow.stories);
  const findings = rows(flow.findings);
  return {
    stories: stories.length,
    missingCards: stories.filter(story => String(story.missing ?? '') !== '').length,
    findings: findings.length,
    byCard: groupCounts(findings.map(f => ({ card: findingCard(f.finding) })), ['card']),
  };
}

export function assembleBrief(parts: BriefParts, top: number): Result {
  const { progress, aging, carryover, unassigned, flow } = parts;
  const totals = (carryover.totals ?? {}) as Result;
  return {
    sprint: progress.sprint,
    totals: progress.totals,
    ...(progress.pace ? { pace: progress.pace } : {}),
    byAssignee: progress.byAssignee,
    stuck: {
      count: aging.open ?? 0,
      items: rows(aging.items).slice(0, top).map(row => pick(row, ['id', 'type', 'state', 'title', 'assignedTo', 'daysInState'])),
    },
    ...(unassigned ? {
      unassigned: {
        count: unassigned.length,
        items: unassigned.slice(0, top).map(row => ({ id: row.id, type: row.WorkItemType ?? '', state: row.State ?? '', title: row.Title ?? '' })),
      },
    } : {}),
    carriedIn: {
      count: totals.carriedIn ?? 0,
      pct: totals.carriedInPct ?? 0,
      items: rows(carryover.carriedIn).slice(0, top).map(row => pick(row, ['id', 'type', 'title', 'assignedTo', 'carried', 'since'])),
    },
    ...(flow ? { flow: flowSummary(flow) } : {}),
  };
}
