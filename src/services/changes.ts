/**
 * Pure rules of `workitem changes`: what was done to a card inside a window, read from
 * its revisions and folded into one row — each field from its value before the window
 * to its value at the end, who touched it and how many comments it got — and those rows
 * rolled up per story.
 */

import { plain } from './history';
import { shortKey } from './workItemUtils';

/** What a manager follows: where a card is, whose it is, where it hangs and what it says. */
export const CHANGES_FIELDS = [
  'System.State',
  'System.AssignedTo',
  'System.IterationPath',
  'System.Parent',
  'System.Title',
  'System.WorkItemType',
  'System.BoardColumn',
  'System.Tags',
  'System.Description',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
];

const STATE = 'System.State';
const ASSIGNED_TO = 'System.AssignedTo';
// Long texts: that they were edited is the news, their wording is `workitem view`'s.
const TEXT_FIELDS = new Set(['System.Description', 'Microsoft.VSTS.Common.AcceptanceCriteria']);
const VALUE_CHARS = 80;
/** Transitions and people named in a story's row; the rest is folded into `other`. */
const ROLLUP_TOP = 3;

export interface Revision {
  rev?: number;
  fields?: Record<string, unknown>;
}

export interface CardChanges {
  /** `new` when the card was created in the window. */
  change: 'new' | 'changed';
  /** Who changed it in the window, latest first. */
  by: string;
  /** Latest change in the window, to the minute. */
  last: string;
  comments: number;
  /**
   * `State: New → Active | AssignedTo: ∅ → Ana | Description: edited`. Empty for a card
   * created in the window: its state and owner are in the row already.
   */
  changes: string;
  /** Each field that moved, as text, before the window → end of it. */
  moves: Record<string, { from: string; to: string }>;
}

type Identity = { displayName?: string; uniqueName?: string } | undefined;

function identityName(value: unknown): string {
  const identity = value as Identity;
  return identity?.displayName ?? identity?.uniqueName ?? 'unknown';
}

/** Matches an identity field against an e-mail or a display name, case ignored. */
export function identityMatcher(user: string): (identity: unknown) => boolean {
  const wanted = user.trim().toLowerCase();
  return identity => {
    const { displayName, uniqueName } = (identity as Identity) ?? {};
    return [displayName, uniqueName].some(name => name?.toLowerCase() === wanted);
  };
}

function changedAt(revision: Revision): Date {
  return new Date(String(revision.fields?.['System.ChangedDate'] ?? 0));
}

function describe(key: string, from: unknown, to: unknown): string {
  if (TEXT_FIELDS.has(key)) return `${shortKey(key)}: edited`;
  return `${shortKey(key)}: ${plain(from, VALUE_CHARS)} → ${plain(to, VALUE_CHARS)}`;
}

/**
 * The card's changes from `since` on, oldest revision first. The revisions must reach back
 * to one before the window (or to the creation), so each field has its value before it.
 * `by` keeps only the revisions of one person. Undefined when nothing happened in the window.
 */
export function changesInWindow(
  revisions: readonly Revision[],
  since: Date,
  options: { by?: (identity: unknown) => boolean } = {},
): CardChanges | undefined {
  const moved = new Map<string, { from: unknown; to: unknown }>();
  const people: string[] = [];
  let previous: Record<string, unknown> | undefined;
  let created = false;
  let comments = 0;
  let last: Date | undefined;

  for (const revision of revisions) {
    const current = revision.fields ?? {};
    const counts = changedAt(revision) >= since && (!options.by || options.by(current['System.ChangedBy']));
    if (counts) {
      if (revision.rev === 1) created = true;
      const before = previous ?? {};
      for (const key of CHANGES_FIELDS) {
        if (plain(before[key], 0) === plain(current[key], 0)) continue;
        // The first change of a field keeps its value before the window, even an empty one.
        const first = moved.get(key);
        moved.set(key, { from: first ? first.from : before[key], to: current[key] });
      }
      if (current['System.History']) comments++;
      people.push(identityName(current['System.ChangedBy']));
      last = changedAt(revision);
    }
    previous = current;
  }
  if (!last) return undefined;

  // In CHANGES_FIELDS order, so every row reads the same way; a field back where it was is dropped.
  const kept = CHANGES_FIELDS.flatMap(key => {
    const entry = moved.get(key);
    return entry && plain(entry.from, 0) !== plain(entry.to, 0) ? [{ key, ...entry }] : [];
  });
  return {
    change: created ? 'new' : 'changed',
    by: [...new Set([...people].reverse())].join(', '),
    last: `${last.toISOString().slice(0, 16)}Z`,
    comments,
    changes: created ? '' : kept.map(({ key, from, to }) => describe(key, from, to)).join(' | '),
    moves: Object.fromEntries(kept.map(({ key, from, to }) => [key, { from: plain(from, 0), to: plain(to, 0) }])),
  };
}

export interface ChangedCard extends CardChanges {
  /** Parent id, or '' for a card with no parent. */
  story: number | '';
  WorkItemType: string;
  State: string;
}

/** `Active→Done 3, New→Active 2, other 1`: largest first, the tail folded into `other`. */
function topCounts(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rest = sorted.slice(ROLLUP_TOP).reduce((sum, [, n]) => sum + n, 0);
  return [...sorted.slice(0, ROLLUP_TOP).map(([value, n]) => `${value} ${n}`), ...(rest ? [`other ${rest}`] : [])].join(', ');
}

export interface StoryRollup {
  story: number | '';
  /** Cards changed in the window. */
  cards: number;
  new: number;
  /** Cards that reached a done state in the window (created done included). */
  finished: number;
  /** Cards, not new, whose owner changed. */
  reassigned: number;
  comments: number;
  /** State transitions, largest first. */
  states: string;
  /** Who changed the story's cards, by how many cards. */
  by: string;
}

/** One row per story from the rows of its changed cards; `isDone` reads a state by its category. */
export function storyRollup(cards: readonly ChangedCard[], isDone: (type: string, state: string) => boolean): StoryRollup[] {
  const byStory = new Map<number | '', ChangedCard[]>();
  for (const card of cards) byStory.set(card.story, [...(byStory.get(card.story) ?? []), card]);
  return [...byStory].map(([story, group]) => {
    const state = (card: ChangedCard) => card.moves[STATE];
    const finished = group.filter(card => {
      const move = state(card);
      if (card.change === 'new') return isDone(card.WorkItemType, card.State);
      return move !== undefined && !isDone(card.WorkItemType, move.from) && isDone(card.WorkItemType, move.to);
    });
    return {
      story,
      cards: group.length,
      new: group.filter(card => card.change === 'new').length,
      finished: finished.length,
      reassigned: group.filter(card => card.change !== 'new' && card.moves[ASSIGNED_TO]).length,
      comments: group.reduce((sum, card) => sum + card.comments, 0),
      states: topCounts(group.flatMap(card => {
        const move = state(card);
        return card.change !== 'new' && move ? [`${move.from}→${move.to}`] : [];
      })),
      by: topCounts(group.flatMap(card => card.by.split(', ').filter(Boolean))),
    };
  });
}
