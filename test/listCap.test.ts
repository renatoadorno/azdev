import { describe, expect, it } from 'bun:test';
import {
  LIST_LIMIT,
  byField,
  capRows,
  countBy,
  eachResult,
  fieldLists,
  rerunWithAll,
  rootList,
  withMore,
} from '../src/cli/listCap';

const rows = (n: number, state = (i: number) => (i % 3 === 0 ? 'Done' : 'New')) =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, State: state(i) }));

describe('capRows', () => {
  it('returns a short list whole, with no cut', () => {
    expect(capRows(rows(3), 'items', 40)).toEqual({ rows: rows(3) });
  });

  it('keeps the first rows and says how the whole list splits', () => {
    const { rows: kept, cut } = capRows(rows(10), 'items', 4, { groupBy: byField('State') });
    expect(kept.map(r => r.id)).toEqual([1, 2, 3, 4]);
    expect(cut).toEqual({ label: 'items', shown: 4, total: 10, groups: 'State: New 6, Done 4' });
  });

  // A history is ordered oldest first: its newest end is what matters.
  it('keeps the last rows with keep: last', () => {
    expect(capRows(rows(10), 'revisions', 3, { keep: 'last' }).rows.map(r => r.id)).toEqual([8, 9, 10]);
  });

  it('leaves groups out when no row has the field', () => {
    const { cut } = capRows([{ id: 1 }, { id: 2 }], 'items', 1, { groupBy: byField('State') });
    expect(cut).toEqual({ label: 'items', shown: 1, total: 2 });
  });

  it('keeps every row with an Infinity limit (--all)', () => {
    expect(capRows(rows(100), 'items', Infinity).rows).toHaveLength(100);
  });
});

describe('countBy', () => {
  it('counts largest first and folds the tail past eight groups into other', () => {
    const states = ['A', 'A', 'A', 'B', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    const counted = countBy(states.map(State => ({ State })), byField('State').of);
    expect(counted).toBe('A 3, B 2, C 1, D 1, E 1, F 1, G 1, H 1, other 2');
  });
});

describe('cappers', () => {
  it('rootList cuts a result that is itself a list', () => {
    const { value, cuts } = rootList('items')(rows(50), LIST_LIMIT);
    expect(value).toHaveLength(LIST_LIMIT);
    expect(cuts).toEqual([{ label: 'items', shown: 40, total: 50 }]);
  });

  it('fieldLists cuts lists inside an object, nested ones included, and skips missing keys', () => {
    const result = { sprint: 'S1', carriedIn: rows(5), carriedOut: { moved: 2, items: rows(6) } };
    const { value, cuts } = fieldLists(
      { key: 'carriedIn', label: 'carried-in items' },
      { key: 'expected', label: 'expected carry-overs' },
      { key: 'carriedOut.items', label: 'items unfinished at the end' },
    )(result, 2);
    expect(value).toEqual({ sprint: 'S1', carriedIn: rows(2), carriedOut: { moved: 2, items: rows(2) } });
    expect(cuts.map(c => `${c.label} ${c.shown}/${c.total}`)).toEqual(['carried-in items 2/5', 'items unfinished at the end 2/6']);
    expect(result.carriedIn).toHaveLength(5);
  });

  it('fieldLists cuts the list inside every element with a[].b, naming each from its holder', () => {
    const result = { stories: [{ story: { id: 7 }, cycle: rows(3) }, { story: { id: 8 }, cycle: rows(1) }] };
    const { value, cuts } = fieldLists({
      key: 'stories[].cycle',
      label: holder => `cycle cards of #${(holder.story as { id: number }).id}`,
    })(result, 2);
    expect(value).toEqual({ stories: [{ story: { id: 7 }, cycle: rows(2) }, { story: { id: 8 }, cycle: rows(1) }] });
    expect(cuts).toEqual([{ label: 'cycle cards of #7', shown: 2, total: 3 }]);
  });

  it('eachResult cuts each result on its own and names its id', () => {
    const { value, cuts } = eachResult([7, 8], fieldLists({ key: 'open', label: 'open items' }))(
      [{ open: rows(3) }, { open: rows(1) }],
      2,
    );
    expect(value).toEqual([{ open: rows(2) }, { open: rows(1) }]);
    expect(cuts).toEqual([{ label: 'open items of #7', shown: 2, total: 3 }]);
  });
});

describe('withMore', () => {
  const cut = { label: 'items', shown: 40, total: 597, groups: 'State: New 300' };

  it('returns the result as it is when nothing was cut', () => {
    expect(withMore(rows(2), [], ['sprint', 'items'])).toEqual(rows(2));
  });

  it('wraps a cut list as { items, more, all }', () => {
    expect(withMore(rows(1), [cut], ['sprint', 'items'])).toEqual({
      items: rows(1),
      more: [{ list: 'items', shown: 40, total: 597, by: 'State: New 300' }],
      all: 'azdev sprint items --all',
    });
  });

  it('adds more and all to an object, with the same keys on every row', () => {
    const value = withMore({ sprint: 'S1' }, [cut, { label: 'matches', shown: 40 }], ['workitem', 'query']);
    expect(value).toEqual({
      sprint: 'S1',
      more: [
        { list: 'items', shown: 40, total: 597, by: 'State: New 300' },
        { list: 'matches', shown: 40, total: '', by: '' },
      ],
      all: 'azdev workitem query --all',
    });
  });
});

describe('rerunWithAll', () => {
  it('quotes arguments the shell would split', () => {
    expect(rerunWithAll(['workitem', 'query', '--where', "[title] CONTAINS 'PROD'"])).toBe(
      `azdev workitem query --where '[title] CONTAINS '\\''PROD'\\''' --all`,
    );
  });

  // --all next to a limit is a usage error, so the command to rerun drops the limit.
  it('drops the limit given, in both spellings', () => {
    expect(rerunWithAll(['sprint', 'items', '--limit', '10', '--mine'])).toBe('azdev sprint items --mine --all');
    expect(rerunWithAll(['workitem', 'mine', '--top=5'])).toBe('azdev workitem mine --all');
  });
});
