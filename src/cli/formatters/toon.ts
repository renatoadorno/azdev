import { encode } from '@toon-format/toon';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isFlatRecord(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value) && Object.values(value).every(v => v === null || typeof v !== 'object');
}

/**
 * Toon prints a list of flat objects as one table only when every row has the same keys:
 * one row without a field (a card with no parent) turns the whole list into blocks,
 * about six times larger. Missing keys are filled with '' so the table survives.
 */
export function uniformRows(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(uniformRows);
    if (items.length < 2 || !items.every(isFlatRecord)) return items;
    const keys = [...new Set(items.flatMap(row => Object.keys(row)))];
    return items.map(row => Object.fromEntries(keys.map(key => [key, row[key] ?? ''])));
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, uniformRows(v)]));
  }
  return value;
}

export function formatToon(data: unknown): string {
  return encode(uniformRows(data));
}
