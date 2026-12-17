/**
 * Pure rules of `workitem digest`: one row per story with what a manager reads first —
 * how far its cards are, what its flow misses, when it last moved and the last word on it.
 */

import { clipText } from './briefView';
import { daysBetween, pct, type Bucket } from './stats';
import type { WorkItemRow } from './workItemUtils';

/** Longest last-comment text kept in a row. */
const COMMENT_CHARS = 160;

export interface StoryAudit {
  missing: string[];
  findings: string[];
}

export interface DigestInput {
  story: WorkItemRow;
  /** Direct children, with State, WorkItemType, ChangedDate and ChangedBy. */
  children: WorkItemRow[];
  /** Absent when no flow applies (or there is no flows.json). */
  audit?: StoryAudit;
  lastComment?: { author?: string; date?: string; text?: string };
}

function sprintName(path: unknown): string {
  return String(path ?? '').split('\\').pop() ?? '';
}

/** The row, story or card, that changed last. */
function latestChange(rows: WorkItemRow[]): WorkItemRow | undefined {
  return rows.reduce<WorkItemRow | undefined>(
    (latest, row) => (String(row.ChangedDate ?? '') > String(latest?.ChangedDate ?? '') ? row : latest),
    undefined,
  );
}

/** Same keys on every row (empty when unknown), so a list of stories prints as one table. */
export function digestRow(input: DigestInput, bucket: (row: WorkItemRow) => Bucket, now: Date): Record<string, unknown> {
  const { story, audit, lastComment } = input;
  const cards = input.children.filter(card => bucket(card) !== 'removed');
  const count = (wanted: Bucket) => cards.filter(card => bucket(card) === wanted).length;
  const latest = latestChange([story, ...cards]);
  const lastAt = latest?.ChangedDate ? String(latest.ChangedDate) : '';
  const comment = lastComment?.text
    ? `${lastComment.author ?? ''} ${String(lastComment.date ?? '').slice(0, 10)}: ${clipText(lastComment.text.replace(/\s+/g, ' '), COMMENT_CHARS)}`
    : '';
  return {
    id: story.id,
    type: story.WorkItemType ?? '',
    state: story.State ?? '',
    title: story.Title ?? '',
    assignedTo: story.AssignedTo ?? '',
    sprint: sprintName(story.IterationPath),
    cards: cards.length,
    todo: count('todo'),
    doing: count('doing'),
    done: count('done'),
    donePct: pct(count('done'), cards.length),
    missing: audit ? audit.missing.join(',') : '',
    findings: audit ? audit.findings.length : '',
    lastMove: lastAt.slice(0, 10),
    lastBy: latest?.ChangedBy ?? '',
    idleDays: lastAt ? Math.floor(daysBetween(lastAt, now)) : '',
    comments: Number(story.CommentCount ?? 0),
    lastComment: comment,
  };
}
