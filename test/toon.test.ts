import { describe, expect, it } from 'bun:test';
import { formatToon, uniformRows } from '../src/cli/formatters/toon';

describe('uniformRows', () => {
  it('fills the keys a row lacks, so the list stays one table', () => {
    const rows = [{ id: 1, Title: 'a', Parent: 10 }, { id: 2, Title: 'b' }];
    expect(uniformRows(rows)).toEqual([{ id: 1, Title: 'a', Parent: 10 }, { id: 2, Title: 'b', Parent: '' }]);
    expect(formatToon(rows)).toStartWith('[2]{id,Title,Parent}:');
  });

  it('reaches lists inside objects and leaves rows with nested values alone', () => {
    const value = { stories: [{ id: 1 }, { id: 2, missing: 'qa' }], nested: [{ id: 1, children: [] }, { id: 2 }] };
    expect(uniformRows(value)).toEqual({
      stories: [{ id: 1, missing: '' }, { id: 2, missing: 'qa' }],
      nested: [{ id: 1, children: [] }, { id: 2 }],
    });
  });

  it('keeps primitives, single rows and non-plain objects as they are', () => {
    const date = new Date('2026-12-17T00:00:00Z');
    expect(uniformRows('x')).toBe('x');
    expect(uniformRows([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(uniformRows({ at: date })).toEqual({ at: date });
  });
});
