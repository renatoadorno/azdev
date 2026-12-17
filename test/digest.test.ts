import { describe, expect, it } from 'bun:test';
import { digestRow } from '../src/services/digest';
import type { Bucket } from '../src/services/stats';

const BUCKETS: Record<string, Bucket> = { New: 'todo', Active: 'doing', Done: 'done', Removed: 'removed' };
const bucket = (row: Record<string, unknown>) => BUCKETS[String(row.State)] ?? 'todo';
const NOW = new Date('2026-12-17T12:00:00Z');

const story = {
  id: 10,
  WorkItemType: 'Product Backlog Item',
  State: 'Active',
  Title: 'Login',
  AssignedTo: 'Ana',
  IterationPath: 'Demo\\Sprint 9',
  ChangedDate: '2026-12-10T10:00:00Z',
  ChangedBy: 'Ana',
  CommentCount: 3,
};

describe('digestRow', () => {
  it('sums the cards by state, names the last move and clips the last comment', () => {
    const children = [
      { id: 11, State: 'Done', ChangedDate: '2026-12-14T10:00:00Z', ChangedBy: 'Bia' },
      { id: 12, State: 'Active', ChangedDate: '2026-12-12T10:00:00Z', ChangedBy: 'Ana' },
      { id: 13, State: 'Removed', ChangedDate: '2026-12-16T10:00:00Z', ChangedBy: 'Caio' },
    ];
    const row = digestRow(
      { story, children, audit: { missing: ['qa', 'pub'], findings: ['qa: missing', 'pub: missing'] }, lastComment: { author: 'Bia', date: '2026-12-14T09:00:00Z', text: `ok\n${'x'.repeat(300)}` } },
      bucket,
      NOW,
    );
    expect(row).toMatchObject({
      id: 10,
      sprint: 'Sprint 9',
      cards: 2,
      todo: 0,
      doing: 1,
      done: 1,
      donePct: 50,
      missing: 'qa,pub',
      findings: 2,
      lastMove: '2026-12-14',
      lastBy: 'Bia',
      idleDays: 3,
      comments: 3,
    });
    expect(String(row.lastComment)).toStartWith('Bia 2026-12-14: ok x');
    expect(String(row.lastComment).length).toBeLessThan(200);
  });

  // Same keys on every row, so a list of stories prints as one table.
  it('keeps every key when there is no flow, no child and no comment', () => {
    const row = digestRow({ story: { ...story, CommentCount: 0 }, children: [] }, bucket, NOW);
    expect(row).toMatchObject({ cards: 0, donePct: 0, missing: '', findings: '', lastMove: '2026-12-10', idleDays: 7, lastComment: '' });
  });
});
