import { describe, expect, it } from 'bun:test';
import { assembleBrief } from '../src/services/sprintBrief';
import { defaultCheckpoint } from '../src/cli/changesState';

const progress = { sprint: { name: 'Sprint 9' }, totals: { items: 20, done: 5 }, pace: { status: 'behind' }, byAssignee: [{ assignedTo: 'Ana', items: 20 }] };
const aging = {
  open: 7,
  items: Array.from({ length: 7 }, (_, i) => ({ id: i + 1, type: 'Task', state: 'Active', title: `t${i}`, assignedTo: 'Ana', sprint: 'S9', daysInState: 30 - i })),
};
const carryover = { totals: { carriedIn: 3, carriedInPct: 15 }, carriedIn: [{ id: 9, type: 'Bug', title: 'b', assignedTo: 'Bia', carried: 2, since: 'Sprint 7', state: 'New' }] };

describe('assembleBrief', () => {
  it('gives each risk its count and only its first rows', () => {
    const brief = assembleBrief({ progress, aging, carryover, unassigned: [{ id: 50, WorkItemType: 'Task', State: 'New', Title: 'u' }] }, 2);
    expect(brief.stuck).toEqual({
      count: 7,
      items: [
        { id: 1, type: 'Task', state: 'Active', title: 't0', assignedTo: 'Ana', daysInState: 30 },
        { id: 2, type: 'Task', state: 'Active', title: 't1', assignedTo: 'Ana', daysInState: 29 },
      ],
    });
    expect(brief.unassigned).toEqual({ count: 1, items: [{ id: 50, type: 'Task', state: 'New', title: 'u' }] });
    expect(brief.carriedIn).toEqual({ count: 3, pct: 15, items: [{ id: 9, type: 'Bug', title: 'b', assignedTo: 'Bia', carried: 2, since: 'Sprint 7' }] });
    expect(brief).toMatchObject({ sprint: { name: 'Sprint 9' }, pace: { status: 'behind' } });
  });

  it('sums the flow audit by card key, and leaves out the parts it was not given', () => {
    const flow = {
      stories: [{ id: 1, missing: 'qa' }, { id: 2, missing: '' }],
      findings: [{ story: 1, finding: 'qa: missing Teste card' }, { story: 1, finding: 'qa: #3 has no description' }, { story: 2, finding: 'review: x' }],
    };
    const brief = assembleBrief({ progress, aging, carryover, flow }, 5);
    expect(brief.flow).toEqual({ stories: 2, missingCards: 1, findings: 3, byCard: [{ card: 'qa', count: 2 }, { card: 'review', count: 1 }] });
    expect('unassigned' in brief).toBe(false);
    expect('flow' in assembleBrief({ progress, aging, carryover }, 5)).toBe(false);
  });
});

describe('defaultCheckpoint', () => {
  // A sprint monitor and a look at one story keep separate windows.
  it('names one checkpoint per scope', () => {
    expect(defaultCheckpoint({})).toBe('sprint:current');
    expect(defaultCheckpoint({ sprint: '82' })).toBe('sprint:82');
    expect(defaultCheckpoint({ story: 1200 })).toBe('story:1200');
    expect(defaultCheckpoint({ by: '@me' })).toBe('by:@me');
    expect(defaultCheckpoint({ sprint: '82', by: '@me', assignedTo: 'ana' })).toBe('sprint:82 by:@me assignedTo:ana');
  });
});
