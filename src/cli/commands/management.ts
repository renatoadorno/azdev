import { defineCommand } from 'citty';
import { ChangesService } from '../../services/ChangesService';
import { ManagementService } from '../../services/ManagementService';
import { resolveSince } from '../../services/inbox';
import { defaultCheckpoint, readCheckpoint, saveCheckpoint } from '../changesState';
import { globalOptions, listOptions, runService } from '../command';
import { loadOptionalFlows } from '../flows';
import { byField, commandLine, rootList } from '../listCap';
import { failUsage, parseCsv, parseIds, parseOptionalId } from '../parsers';
import { loadTemplates } from '../templates';

/** The `workitem` subcommands that answer a manager's question about many cards in one call. */

const teamIdArg = { type: 'string' as const, description: "Team whose 'current' sprint is meant (default team otherwise)" };

export const digest = defineCommand({
  meta: {
    name: 'digest',
    description: "One row per story: its cards by state, what its flow misses, when it last moved and the last comment — for given ids or a sprint's stories",
  },
  args: {
    ...globalOptions,
    ...listOptions,
    ids: { type: 'positional', description: 'Story IDs, comma-separated (101,102); or --sprint', required: false },
    sprint: { type: 'string', description: "The stories of this sprint ('current', 82, Sprint 82), most idle first" },
    mine: { type: 'boolean', description: 'With --sprint: the stories holding one of my cards in it' },
    type: { type: 'string', description: 'With --sprint: the types that are stories, comma-separated (default: parentTypes of flows.json)' },
    flow: { type: 'string', description: 'Flow to audit every story with (default: the one for its type)' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    const ids = args.ids ? parseIds(args.ids, 'story work item ID') : undefined;
    if (ids && args.sprint) failUsage('Pass story IDs or --sprint, not both');
    if (!ids && !args.sprint) failUsage('Pass story IDs or --sprint');
    if ((args.mine || args.type) && !args.sprint) failUsage('--mine and --type go with --sprint');
    const flows = loadOptionalFlows();
    const templates = flows ? loadTemplates() : [];
    await runService(
      ManagementService,
      args,
      (svc) => svc.storyDigest({ ids, sprint: args.sprint, mine: args.mine, types: parseCsv(args.type), flow: args.flow, teamId: args.teamId }, flows, templates),
      { cap: rootList('stories', { groupBy: byField('state') }) },
    );
  },
});

interface ChangesArgs {
  sprint?: string;
  story?: string;
  by?: string;
  assignedTo?: string;
  teamId?: string;
}

/** Where to look next: each card of the same window (without moving the check), or the stories read whole. */
function changesNext(result: Record<string, unknown>, args: ChangesArgs, cards: boolean): string | undefined {
  if (!cards) {
    const scope = [
      ...(args.sprint ? ['--sprint', args.sprint] : []),
      ...(args.story ? ['--story', args.story] : []),
      ...(args.by ? ['--by', args.by] : []),
      ...(args.assignedTo ? ['--assignedTo', args.assignedTo] : []),
      ...(args.teamId ? ['--teamId', args.teamId] : []),
    ];
    return commandLine(['workitem', 'changes', ...scope, '--cards', '--since', String(result.since), '--peek']);
  }
  const ids = (Array.isArray(result.stories) ? result.stories : [])
    .map(row => (typeof row === 'object' && row !== null && 'id' in row ? row.id : ''))
    .filter(id => id !== '');
  return ids.length ? commandLine(['workitem', 'digest', ids.join(',')]) : undefined;
}

export const changes = defineCommand({
  meta: {
    name: 'changes',
    description: "What was done since the last check to a sprint's cards (default: current), a story's or by one person: per story, cards changed, new, finished, reassigned, comments, transitions and who; --cards, per card",
  },
  args: {
    ...globalOptions,
    sprint: { type: 'string', description: "Cards in this sprint ('current', 82, Sprint 82); the default scope" },
    story: { type: 'string', description: 'This story and its direct children (one row per card)' },
    by: { type: 'string', description: "Only what this person did (e-mail or name; '@me' = you); alone, across the project" },
    assignedTo: { type: 'string', description: "Only cards assigned to this user now ('@me' = you)" },
    cards: { type: 'boolean', description: 'One row per card: each field from before the window to now' },
    since: {
      type: 'string',
      description: 'Look back from here instead of the last check: 7d, 2w, today, yesterday, YYYY-MM-DD or an exact instant (first check: 1d)',
    },
    checkpoint: { type: 'string', description: 'Name of the last check to read and move (default: one per scope, e.g. sprint:current)' },
    peek: { type: 'boolean', description: 'Leave the last check where it is' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    const story = parseOptionalId(args.story, 'story work item ID');
    if (story !== undefined && args.sprint) failUsage('Pass --story or --sprint, not both');
    const scope = { sprint: args.sprint, story, by: args.by, assignedTo: args.assignedTo };
    // One story is small enough to read card by card.
    const cards = Boolean(args.cards || story !== undefined);
    const checkpoint = args.checkpoint ?? defaultCheckpoint(scope);
    // Taken before the queries, so whatever happens while they run shows up next time.
    const checkedAt = new Date();
    // Never cut: a check moves the window forward, so a row left out would be lost.
    await runService(ChangesService, args, async (svc) => {
      const since = resolveSince(args.since, readCheckpoint(svc.project, checkpoint), checkedAt);
      const result = await svc.changes({ ...scope, cards, since, teamId: args.teamId });
      if (!args.peek) saveCheckpoint(svc.project, checkpoint, checkedAt);
      const next = changesNext(result, args, cards);
      return { ...result, checkpoint, ...(next ? { next } : {}) };
    });
  },
});
