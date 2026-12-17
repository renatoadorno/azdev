import * as fs from 'fs';
import * as path from 'path';
import { siblingPath } from './config';

/** changes.json lives next to config.json, so AZDEV_CONFIG_PATH isolates it too. */
export function changesStatePath(): string {
  return siblingPath('changes.json');
}

type Checkpoints = Record<string, Record<string, string>>;

/** Last check per project and checkpoint name, as ISO instants. A missing file has none. */
function readCheckpoints(): Checkpoints {
  let content: string;
  try {
    content = fs.readFileSync(changesStatePath(), 'utf-8');
  } catch {
    return {};
  }
  try {
    const checkpoints = JSON.parse(content)?.checkpoints;
    return checkpoints && typeof checkpoints === 'object' ? checkpoints : {};
  } catch (err) {
    console.error(`Warning: ${changesStatePath()} is not valid JSON (${(err as Error).message}); treating this as a first check.`);
    return {};
  }
}

export function readCheckpoint(project: string, name: string): string | undefined {
  return readCheckpoints()[project]?.[name];
}

export function saveCheckpoint(project: string, name: string, at: Date): void {
  const file = changesStatePath();
  const all = readCheckpoints();
  const checkpoints = { ...all, [project]: { ...all[project], [name]: at.toISOString() } };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ checkpoints }, null, 2)}\n`, 'utf-8');
}

/**
 * The checkpoint a scope uses unless --checkpoint names one: a monitor of the sprint
 * and a look at one story keep separate windows, so neither eats the other's changes.
 */
export function defaultCheckpoint(scope: { sprint?: string; story?: number; by?: string; assignedTo?: string }): string {
  const parts = [
    scope.story !== undefined ? `story:${scope.story}` : undefined,
    scope.sprint !== undefined || (scope.story === undefined && !scope.by) ? `sprint:${scope.sprint ?? 'current'}` : undefined,
    scope.by ? `by:${scope.by}` : undefined,
    scope.assignedTo ? `assignedTo:${scope.assignedTo}` : undefined,
  ];
  return parts.filter(Boolean).join(' ');
}
