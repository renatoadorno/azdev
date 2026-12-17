import * as fs from 'fs';
import type { RichTextFormat } from '../interfaces/WorkItems';
import { LIST_LIMIT } from './listCap';

/** Invalid usage: one-line message, exit 1, before any API call. */
export function failUsage(message: string): never {
  console.error(message);
  process.exit(1);
}

export function parseId(value: unknown, label = 'work item ID'): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) failUsage(`Invalid ${label}: ${value}`);
  return n;
}

export function parseOptionalId(value: unknown, label: string): number | undefined {
  return value === undefined || value === '' ? undefined : parseId(value, label);
}

/** Comma-separated IDs (`101,102`), duplicates dropped. */
export function parseIds(value: unknown, label = 'work item ID'): number[] {
  const parts = parseCsv(String(value ?? ''));
  if (!parts) failUsage(`Missing ${label}`);
  return [...new Set(parts.map(part => parseId(part, label)))];
}

/** Non-negative integer flag (`--top`, `--comments`). */
export function parseCount(value: unknown, label: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) failUsage(`Invalid ${label}: ${value}`);
  return n;
}

/**
 * Rows a list shows: every one with `--all` or a limit of 0, else `--limit` (or `--top`,
 * its older name on query, mine and search), else LIST_LIMIT. More than one of them fails.
 */
export function parseListLimit(args: { all?: boolean; limit?: string; top?: string }): number {
  const given = [
    ...(args.all ? ['--all'] : []),
    ...(args.limit !== undefined ? ['--limit'] : []),
    ...(args.top !== undefined ? ['--top'] : []),
  ];
  if (given.length > 1) failUsage(`Pass only one of ${given.join(', ')}`);
  if (args.all) return Infinity;
  const label = args.limit !== undefined ? '--limit' : '--top';
  const limit = parseCount(args.limit ?? args.top, label);
  if (limit === undefined) return LIST_LIMIT;
  return limit === 0 ? Infinity : limit;
}

/** A span in milliseconds: `0`, `500ms`, `30s`, `30m`, `2h`. */
export function parseDuration(value: string, label: string): number {
  const UNIT_MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  const match = value.trim().match(/^(\d+)(ms|s|m|h)?$/);
  const amount = Number(match?.[1]);
  const unit = match?.[2];
  if (!match || (!unit && amount !== 0)) failUsage(`Invalid ${label}: ${value} (use 0, 30s, 30m or 2h)`);
  return unit ? amount * UNIT_MS[unit]! : 0;
}

export function parseCsv(value?: string): string[] | undefined {
  if (!value) return undefined;
  const parts = value.split(',').map(s => s.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

export function parseRichTextFormat(value?: string): RichTextFormat | undefined {
  if (!value) return undefined;
  if (value !== 'html' && value !== 'markdown') failUsage(`--format must be 'html' or 'markdown' (got '${value}')`);
  return value;
}

/** Contents of a `--*File` flag; `-` reads stdin. Keeps long, quote-heavy text out of the shell. */
export function readTextFile(file: string, label: string): string {
  try {
    return fs.readFileSync(file === '-' ? 0 : file, 'utf-8');
  } catch (err) {
    failUsage(`Cannot read ${label} '${file}': ${(err as Error).message}`);
  }
}

/** The value of a text flag or of its file twin; passing both is a usage error. */
export function textOrFile(text: string | undefined, file: string | undefined, names: [string, string]): string | undefined {
  if (text !== undefined && file !== undefined) failUsage(`Pass --${names[0]} or --${names[1]}, not both`);
  return file !== undefined ? readTextFile(file, `--${names[1]}`) : text;
}

export function parseJsonObject(value: string, label: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (err) {
    failUsage(`${label} is not valid JSON: ${(err as Error).message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) failUsage(`${label} must be a JSON object`);
  return parsed as Record<string, unknown>;
}
