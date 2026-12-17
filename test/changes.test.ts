import { describe, expect, it } from 'bun:test';
import { changesInWindow, identityMatcher, storyRollup, type ChangedCard, type Revision } from '../src/services/changes';

const ANA = { displayName: 'Ana', uniqueName: 'ana@acme.dev' };
const BIA = { displayName: 'Bia', uniqueName: 'bia@acme.dev' };
const SINCE = new Date('2026-12-16T00:00:00Z');

let rev = 0;
// A revision carries the fields as they stand, but System.History only for its own comment.
function revision(at: string, by: typeof ANA, fields: Record<string, unknown>, base: Record<string, unknown> = {}): Revision {
  rev++;
  const { 'System.History': _comment, ...kept } = base;
  return { rev, fields: { ...kept, ...fields, 'System.ChangedDate': at, 'System.ChangedBy': by } };
}

function history(): Revision[] {
  rev = 0;
  const created = revision('2026-12-10T10:00:00Z', ANA, { 'System.Title': 'Login', 'System.State': 'New', 'System.Description': 'v1' });
  const before = revision('2026-12-15T10:00:00Z', BIA, { 'System.State': 'Active' }, created.fields);
  const one = revision('2026-12-16T09:00:00Z', ANA, { 'System.AssignedTo': BIA, 'System.History': 'olha' }, before.fields);
  const two = revision('2026-12-16T11:00:00Z', BIA, { 'System.State': 'Done', 'System.Description': 'v2' }, one.fields);
  return [created, before, one, two];
}

describe('changesInWindow', () => {
  it('folds the window into one row: each field from before the window to its end', () => {
    expect(changesInWindow(history(), SINCE)).toEqual({
      change: 'changed',
      by: 'Bia, Ana',
      last: '2026-12-16T11:00Z',
      comments: 1,
      changes: 'State: Active → Done | AssignedTo: ∅ → Bia | Description: edited',
      moves: {
        'System.State': { from: 'Active', to: 'Done' },
        'System.AssignedTo': { from: '∅', to: 'Bia' },
        'System.Description': { from: 'v1', to: 'v2' },
      },
    });
  });

  it('keeps only one person’s revisions with by', () => {
    const anas = changesInWindow(history(), SINCE, { by: identityMatcher('ana@acme.dev') });
    expect(anas).toMatchObject({ by: 'Ana', comments: 1, changes: 'AssignedTo: ∅ → Bia', last: '2026-12-16T09:00Z' });
  });

  it('drops a field that came back to where it was', () => {
    rev = 0;
    const base = revision('2026-12-10T10:00:00Z', ANA, { 'System.State': 'Active' });
    const out = revision('2026-12-16T09:00:00Z', ANA, { 'System.State': 'Blocked' }, base.fields);
    const back = revision('2026-12-16T10:00:00Z', ANA, { 'System.State': 'Active' }, out.fields);
    expect(changesInWindow([base, out, back], SINCE)).toMatchObject({ changes: '', moves: {} });
  });

  // Its state and owner are in the row already.
  it('marks a card created in the window as new, with no changes text', () => {
    rev = 0;
    const created = revision('2026-12-16T10:00:00Z', ANA, { 'System.Title': 'Novo', 'System.State': 'New', 'System.AssignedTo': ANA });
    expect(changesInWindow([created], SINCE)).toMatchObject({ change: 'new', changes: '' });
  });

  it('is undefined when nothing happened in the window', () => {
    expect(changesInWindow(history(), new Date('2026-12-17T00:00:00Z'))).toBeUndefined();
    expect(changesInWindow(history(), SINCE, { by: identityMatcher('Carla') })).toBeUndefined();
  });
});

describe('storyRollup', () => {
  const card = (story: number | '', over: Partial<ChangedCard>): ChangedCard => ({
    story,
    WorkItemType: 'Task',
    State: 'Active',
    change: 'changed',
    by: 'Ana',
    last: '2026-12-16T10:00Z',
    comments: 0,
    changes: '',
    moves: {},
    ...over,
  });
  const isDone = (_type: string, state: string) => state === 'Done';

  it('counts per story what was created, finished, reassigned and commented, and who did it', () => {
    const rows = [
      card(10, { State: 'Done', moves: { 'System.State': { from: 'Active', to: 'Done' } }, comments: 2 }),
      card(10, { State: 'Done', change: 'new', by: 'Bia' }),
      card(10, { moves: { 'System.State': { from: 'New', to: 'Active' }, 'System.AssignedTo': { from: 'Ana', to: 'Bia' } }, by: 'Bia, Ana' }),
      card('', { change: 'new', State: 'New' }),
    ];
    expect(storyRollup(rows, isDone)).toEqual([
      { story: 10, cards: 3, new: 1, finished: 2, reassigned: 1, comments: 2, states: 'Active→Done 1, New→Active 1', by: 'Ana 2, Bia 2' },
      { story: '', cards: 1, new: 1, finished: 0, reassigned: 0, comments: 0, states: '', by: 'Ana 1' },
    ]);
  });

  it('does not count a card that was already done as finished', () => {
    const rows = [card(10, { State: 'Done', moves: { 'System.State': { from: 'Done', to: 'Closed' } } })];
    expect(storyRollup(rows, (_t, s) => s === 'Done' || s === 'Closed')[0]!.finished).toBe(0);
  });
});
