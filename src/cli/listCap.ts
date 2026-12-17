/**
 * Long lists stop at LIST_LIMIT rows unless `--all`: an agent reading the output pays for
 * every row, and most questions are answered by the first rows plus how the rest splits.
 * What was left out goes in the output itself (`more`, `all`), in every format: a reader
 * that ignores stderr must not take 40 rows for the whole list.
 */

export const LIST_LIMIT = 40;

/** A list that was cut: what it holds, how many rows were kept, and how the whole list splits. */
export interface ListCut {
  label: string;
  shown: number;
  /** Unknown when the server was only asked for the first rows and could not count the rest. */
  total?: number;
  /** `State: New 300, Active 120` over the whole list, largest first. */
  groups?: string;
}

export interface Capped {
  value: unknown;
  cuts: ListCut[];
}

/** Shapes a command's result for output, cutting its long lists at `limit` (Infinity with --all). */
export type Capper = (value: unknown, limit: number) => Capped;

export interface Grouping {
  name: string;
  of: (row: unknown) => unknown;
}

export interface ListOptions {
  /** `last` keeps the newest end of a list ordered oldest first (a history). */
  keep?: 'first' | 'last';
  groupBy?: Grouping;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Groups by a field of each row (`State`). */
export function byField(field: string): Grouping {
  return { name: field, of: row => (isRecord(row) ? row[field] : undefined) };
}

/**
 * `New 300, Active 120, other 12`: counts largest first, the tail folded into `other`.
 * Rows without the value are not counted (a query that did not select the field).
 */
export function countBy(rows: readonly unknown[], of: (row: unknown) => unknown): string {
  const MAX_GROUPS = 8;
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = String(of(row) ?? '');
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = sorted.slice(0, MAX_GROUPS).map(([key, count]) => `${key} ${count}`);
  const rest = sorted.slice(MAX_GROUPS).reduce((sum, [, count]) => sum + count, 0);
  return [...shown, ...(rest ? [`other ${rest}`] : [])].join(', ');
}

export function capRows<T>(
  rows: readonly T[],
  label: string,
  limit: number,
  options: ListOptions = {},
): { rows: T[]; cut?: ListCut } {
  if (rows.length <= limit) return { rows: [...rows] };
  const kept = options.keep === 'last' ? rows.slice(rows.length - limit) : rows.slice(0, limit);
  const { groupBy } = options;
  const counted = groupBy ? countBy(rows, groupBy.of) : '';
  const groups = groupBy && counted ? { groups: `${groupBy.name}: ${counted}` } : {};
  return { rows: kept, cut: { label, shown: kept.length, total: rows.length, ...groups } };
}

/** The result itself is the list. */
export function rootList(label: string, options: ListOptions = {}): Capper {
  return (value, limit) => {
    if (!Array.isArray(value)) return { value, cuts: [] };
    const { rows, cut } = capRows(value, label, limit, options);
    return { value: rows, cuts: cut ? [cut] : [] };
  };
}

export interface FieldList extends ListOptions {
  /**
   * Key of the list in the result: `a.b` reaches into a nested object, `a[].b` into
   * every element of the list `a` (each element's list is cut on its own).
   */
  key: string;
  /** What the list holds; a function names it from the object holding it (`cycle of #12`). */
  label: string | ((holder: Record<string, unknown>) => string);
}

function capEach(record: Record<string, unknown>, key: string, rest: string[], spec: FieldList, limit: number): Capped {
  const list = record[key];
  if (!Array.isArray(list) || rest.length === 0) return { value: record, cuts: [] };
  const each = list.map(item => (isRecord(item) ? capPath(item, rest, spec, limit) : { value: item, cuts: [] }));
  return { value: { ...record, [key]: each.map(e => e.value) }, cuts: each.flatMap(e => e.cuts) };
}

function capPath(record: Record<string, unknown>, path: string[], spec: FieldList, limit: number): Capped {
  const [head, ...rest] = path;
  if (head?.endsWith('[]')) return capEach(record, head.slice(0, -2), rest, spec, limit);
  const inner = head === undefined ? undefined : record[head];
  if (head === undefined || inner === undefined) return { value: record, cuts: [] };
  if (rest.length) {
    if (!isRecord(inner)) return { value: record, cuts: [] };
    const nested = capPath(inner, rest, spec, limit);
    return { value: { ...record, [head]: nested.value }, cuts: nested.cuts };
  }
  if (!Array.isArray(inner)) return { value: record, cuts: [] };
  const label = typeof spec.label === 'function' ? spec.label(record) : spec.label;
  const { rows, cut } = capRows(inner, label, limit, spec);
  return { value: { ...record, [head]: rows }, cuts: cut ? [cut] : [] };
}

/** Lists held in an object result; keys it does not have are skipped. */
export function fieldLists(...specs: FieldList[]): Capper {
  return (value, limit) => {
    if (!isRecord(value)) return { value, cuts: [] };
    let current: Record<string, unknown> = value;
    const cuts: ListCut[] = [];
    for (const spec of specs) {
      const capped = capPath(current, spec.key.split('.'), spec, limit);
      current = capped.value as Record<string, unknown>;
      cuts.push(...capped.cuts);
    }
    return { value: current, cuts };
  };
}

/** One result per id (`progress 1,2,3`): each is capped on its own, its cuts labelled with its id. */
export function eachResult(ids: readonly number[], capper: Capper): Capper {
  return (value, limit) => {
    if (!Array.isArray(value)) return capper(value, limit);
    const results = value.map((item, i) => {
      const capped = capper(item, limit);
      return { value: capped.value, cuts: capped.cuts.map(cut => ({ ...cut, label: `${cut.label} of #${ids[i]}` })) };
    });
    return { value: results.map(r => r.value), cuts: results.flatMap(r => r.cuts) };
  };
}

function shellQuote(arg: string): string {
  return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** A command ready to paste: `azdev` and the arguments, quoted where the shell would split them. */
export function commandLine(args: readonly string[]): string {
  return ['azdev', ...args.map(shellQuote)].join(' ');
}

/** The command line that was run, its limit swapped for `--all`: what to run to see every row. */
export function rerunWithAll(argv: readonly string[]): string {
  const LIMIT_FLAGS = ['--limit', '--top'];
  const kept: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--all' || LIMIT_FLAGS.some(flag => arg.startsWith(`${flag}=`))) continue;
    if (LIMIT_FLAGS.includes(arg)) {
      i++;
      continue;
    }
    kept.push(arg);
  }
  return commandLine([...kept, '--all']);
}

/**
 * The result with what was left out: `more` (one row per cut list) and `all` (the command
 * for every row). A result that is itself a list becomes `{ items, more, all }`; without a
 * cut the result is returned as it is.
 */
export function withMore(value: unknown, cuts: readonly ListCut[], argv: readonly string[]): unknown {
  if (cuts.length === 0) return value;
  // Same keys on every row, so `more` prints as one table.
  const more = cuts.map(cut => ({ list: cut.label, shown: cut.shown, total: cut.total ?? '', by: cut.groups ?? '' }));
  const tail = { more, all: rerunWithAll(argv) };
  if (Array.isArray(value)) return { items: value, ...tail };
  return isRecord(value) ? { ...value, ...tail } : value;
}
