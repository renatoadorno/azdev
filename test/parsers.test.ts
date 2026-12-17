import { afterEach, describe, expect, it } from 'bun:test';
import { LIST_LIMIT } from '../src/cli/listCap';
import { parseDuration, parseIds, parseListLimit } from '../src/cli/parsers';
import { captureExit, captureStderr } from './helpers';

describe('parseListLimit', () => {
  let restore: Array<{ mockRestore(): void }> = [];
  afterEach(() => {
    for (const spy of restore) spy.mockRestore();
    restore = [];
  });

  it('defaults to the list limit', () => {
    expect(parseListLimit({})).toBe(LIST_LIMIT);
  });

  it('reads --limit, or --top, its older name', () => {
    expect(parseListLimit({ limit: '10' })).toBe(10);
    expect(parseListLimit({ top: '5' })).toBe(5);
  });

  it('shows every row with --all or a limit of 0', () => {
    expect(parseListLimit({ all: true })).toBe(Infinity);
    expect(parseListLimit({ limit: '0' })).toBe(Infinity);
  });

  it('exits 1 on more than one of them, or on a bad number', () => {
    const stderr = captureStderr();
    restore = [captureExit(), stderr.spy];
    expect(() => parseListLimit({ all: true, limit: '10' })).toThrow('process.exit(1)');
    expect(() => parseListLimit({ limit: '10', top: '5' })).toThrow('process.exit(1)');
    expect(() => parseListLimit({ limit: '-1' })).toThrow('process.exit(1)');
    expect(stderr.lines).toEqual(['Pass only one of --all, --limit', 'Pass only one of --limit, --top', 'Invalid --limit: -1']);
  });
});

describe('parseIds', () => {
  let restore: Array<{ mockRestore(): void }> = [];
  afterEach(() => {
    for (const spy of restore) spy.mockRestore();
    restore = [];
  });

  it('reads one id or a comma-separated list', () => {
    expect(parseIds('101')).toEqual([101]);
    expect(parseIds(' 101, 102 ,103 ')).toEqual([101, 102, 103]);
  });

  // A repeated card would be patched twice from the same read and fail its revision test.
  it('drops duplicates', () => {
    expect(parseIds('101,102,101')).toEqual([101, 102]);
  });

  it('exits 1 on an invalid or missing id', () => {
    const stderr = captureStderr();
    restore = [captureExit(), stderr.spy];
    expect(() => parseIds('101,abc')).toThrow('process.exit(1)');
    expect(() => parseIds(' , ')).toThrow('process.exit(1)');
    expect(stderr.lines).toEqual(['Invalid work item ID: abc', 'Missing work item ID']);
  });
});

describe('parseDuration', () => {
  let restore: Array<{ mockRestore(): void }> = [];
  afterEach(() => {
    for (const spy of restore) spy.mockRestore();
    restore = [];
  });

  it('reads ms, s, m and h, and a bare 0', () => {
    expect(parseDuration('0', '--idleExit')).toBe(0);
    expect(parseDuration('500ms', '--idleExit')).toBe(500);
    expect(parseDuration('30s', '--idleExit')).toBe(30_000);
    expect(parseDuration('30m', '--idleExit')).toBe(1_800_000);
    expect(parseDuration(' 2h ', '--idleExit')).toBe(7_200_000);
  });

  // A bare number is ambiguous (seconds? minutes?), so only 0 may go without a unit.
  it('exits 1 on a bare non-zero number, a negative or an unknown unit', () => {
    const stderr = captureStderr();
    restore = [captureExit(), stderr.spy];
    for (const value of ['90', '-1m', '2d', 'soon']) expect(() => parseDuration(value, '--idleExit')).toThrow('process.exit(1)');
    expect(stderr.lines[0]).toBe('Invalid --idleExit: 90 (use 0, 30s, 30m or 2h)');
  });
});
