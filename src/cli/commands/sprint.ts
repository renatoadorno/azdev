import { defineCommand } from 'citty';
import { BoardsSprintsService } from '../../services/BoardsSprintsService';
import { ManagementService } from '../../services/ManagementService';
import { StatsService } from '../../services/StatsService';
import { expectedCarryoverCards } from '../../services/flowRules';
import { globalOptions, listOptions, runService } from '../command';
import { loadOperationalTypes, loadOptionalFlows } from '../flows';
import { byField, commandLine, fieldLists, rootList } from '../listCap';
import { loadTemplates } from '../templates';
import { failUsage, parseCount, parseCsv } from '../parsers';
import { statsFilterArgs, statsFilters } from '../statsArgs';

const teamIdArg = { type: 'string' as const, description: 'Team ID (optional)' };

/** The id of a `sprint summary` story entry (`{ story: { id }, inSprint, cycle }`). */
function storyId(entry: Record<string, unknown>): unknown {
  const story = entry.story;
  return typeof story === 'object' && story !== null && 'id' in story ? story.id : '?';
}
const sprintArg = {
  type: 'positional' as const,
  description: "Sprint: 'current' (default), a number (82), a name (Sprint 82), a path or a GUID",
  required: false,
};

const list = defineCommand({
  meta: { name: 'list', description: 'List all sprints' },
  args: {
    ...globalOptions,
    teamId: teamIdArg,
  },
  async run({ args }) {
    await runService(BoardsSprintsService, args, (svc) => svc.getSprints({ teamId: args.teamId }));
  },
});

const current = defineCommand({
  meta: { name: 'current', description: 'Get the current sprint' },
  args: {
    ...globalOptions,
    teamId: teamIdArg,
  },
  async run({ args }) {
    await runService(BoardsSprintsService, args, (svc) => svc.getCurrentSprint({ teamId: args.teamId }));
  },
});

const items = defineCommand({
  meta: { name: 'items', description: 'Work items in a sprint (hydrated rows), with assignee/type/state filters' },
  args: {
    ...globalOptions,
    ...listOptions,
    sprint: sprintArg,
    mine: { type: 'boolean', description: 'Only items assigned to me' },
    assignedTo: { type: 'string', description: 'Only items assigned to this user (e-mail or name)' },
    type: { type: 'string', description: 'Work item type filter (e.g. Task)' },
    state: { type: 'string', description: 'Exact state filter' },
    open: { type: 'boolean', description: 'Exclude finished states (Done/Closed/Removed/Completed)' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    await runService(
      BoardsSprintsService,
      args,
      (svc) =>
        svc.getSprintWorkItems({
          sprint: args.sprint,
          teamId: args.teamId,
          mine: args.mine,
          assignedTo: args.assignedTo,
          type: args.type,
          state: args.state,
          openOnly: args.open,
        }),
      { cap: rootList('items', { groupBy: byField('State') }) },
    );
  },
});

const summary = defineCommand({
  meta: {
    name: 'summary',
    description: "A person's delivery in a sprint grouped by story (parent), with the rest of each story's cycle and operational work apart",
  },
  args: {
    ...globalOptions,
    ...listOptions,
    sprint: sprintArg,
    assignedTo: { type: 'string', description: 'Whose delivery (e-mail or name); default: you' },
    operational: {
      type: 'string',
      description: 'Comma-separated types kept apart from product work (default: operationalTypes in flows.json)',
    },
    teamId: teamIdArg,
  },
  async run({ args }) {
    const operationalTypes = parseCsv(args.operational) ?? loadOperationalTypes();
    await runService(
      BoardsSprintsService,
      args,
      (svc) => svc.getSprintSummary({ sprint: args.sprint, assignedTo: args.assignedTo, operationalTypes, teamId: args.teamId }),
      {
        cap: fieldLists(
          { key: 'stories', label: 'stories' },
          // A catch-all story (support, hot fixes) holds hundreds of cards in its cycle.
          { key: 'stories[].cycle', label: holder => `cycle cards of #${storyId(holder)}`, groupBy: byField('State') },
          { key: 'orphans', label: 'cards with no story', groupBy: byField('State') },
          { key: 'operational', label: 'operational items', groupBy: byField('State') },
        ),
      },
    );
  },
});

const progress = defineCommand({
  meta: {
    name: 'progress',
    description: 'How far a sprint is: done/doing/to do (by state category), % done against time elapsed, by type and by assignee; --daily adds a burn-up',
  },
  args: {
    ...globalOptions,
    sprint: sprintArg,
    ...statsFilterArgs,
    daily: { type: 'boolean', description: 'Add items and done items at the end of each working day (one query per day)' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    await runService(StatsService, args, (svc) =>
      svc.sprintProgress({ sprint: args.sprint, daily: args.daily, teamId: args.teamId, ...statsFilters(args) }),
    );
  },
});

const carryover = defineCommand({
  meta: {
    name: 'carryover',
    description: 'Items a sprint carried in from earlier sprints (unfinished at their end) and, once it is over, where its unfinished items went',
  },
  args: {
    ...globalOptions,
    ...listOptions,
    sprint: sprintArg,
    ...statsFilterArgs,
    open: { type: 'boolean', description: 'Only items not finished yet' },
    lookback: { type: 'string', description: 'How many earlier sprints to look back on', default: '6' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    const lookback = parseCount(args.lookback, '--lookback');
    if (!lookback) failUsage('--lookback must be at least 1');
    const flows = loadOptionalFlows();
    await runService(
      StatsService,
      args,
      (svc) =>
        svc.sprintCarryover({
          sprint: args.sprint,
          lookback,
          openOnly: args.open,
          teamId: args.teamId,
          rules: { backlogSprints: flows?.backlogSprints ?? [], expected: expectedCarryoverCards(flows) },
          ...statsFilters(args),
        }),
      {
        // carriedIn comes most carried first, so the cut keeps the worst; byAssignee counts them all.
        cap: fieldLists(
          { key: 'carriedIn', label: 'carried-in items' },
          { key: 'expected', label: 'expected carry-overs' },
          { key: 'carriedOut.items', label: 'items unfinished at the end', groupBy: byField('kind') },
        ),
      },
    );
  },
});

interface BriefArgs {
  mine?: boolean;
  assignedTo?: string;
  type?: string;
  product?: boolean;
  teamId?: string;
}

/** The command that lists each part of the brief whole, with the brief's own filters. */
function briefNext(brief: Record<string, unknown>, sprint: string, stuckDays: number, args: BriefArgs): Record<string, string> {
  const person = args.mine ? ['--mine'] : args.assignedTo ? ['--assignedTo', args.assignedTo] : [];
  const filters = [...person, ...(args.type ? ['--type', args.type] : []), ...(args.product ? ['--product'] : [])];
  const team = args.teamId ? ['--teamId', args.teamId] : [];
  const mine = args.mine ? ['--mine'] : [];
  return {
    stuck: commandLine(['stats', 'aging', '--sprint', sprint, '--inProgress', '--minDays', String(stuckDays), ...filters, ...team]),
    ...(brief.unassigned ? { unassigned: commandLine(['workitem', 'query', '--sprint', sprint, '--unassigned', '--open']) } : {}),
    carriedIn: commandLine(['sprint', 'carryover', sprint, ...filters, ...team]),
    // The stories are found the way the flow audit finds them, so both need flows.json.
    ...(brief.flow ? {
      flow: commandLine(['flow', 'status', '--sprint', sprint, ...mine, ...team]),
      stories: commandLine(['workitem', 'digest', '--sprint', sprint, ...mine, ...team]),
    } : {}),
  };
}

const brief = defineCommand({
  meta: {
    name: 'brief',
    description: 'The sprint at a glance in one call: pace, load per person, stuck, unassigned and carried-in items, flow gaps — each a count plus its first rows, and in next the command for the rest',
  },
  args: {
    ...globalOptions,
    sprint: sprintArg,
    ...statsFilterArgs,
    stuckDays: { type: 'string', description: 'An item in progress this many days or more in its state is stuck', default: '5' },
    top: { type: 'string', description: 'Rows listed per risk; the count covers them all', default: '5' },
    teamId: teamIdArg,
  },
  async run({ args }) {
    const filters = statsFilters(args);
    const stuckDays = parseCount(args.stuckDays, '--stuckDays') ?? 0;
    const top = parseCount(args.top, '--top') ?? 0;
    const sprint = args.sprint ?? 'current';
    const flows = loadOptionalFlows();
    const templates = flows ? loadTemplates() : [];
    await runService(ManagementService, args, async (svc) => {
      const result = await svc.sprintBrief({ sprint, stuckDays, top, teamId: args.teamId, ...filters }, flows, templates);
      return { ...result, next: briefNext(result, sprint, stuckDays, args) };
    });
  },
});

const capacity = defineCommand({
  meta: { name: 'capacity', description: 'Get sprint capacity' },
  args: {
    ...globalOptions,
    sprint: sprintArg,
    teamId: teamIdArg,
  },
  async run({ args }) {
    await runService(BoardsSprintsService, args, (svc) => svc.getSprintCapacity({ sprint: args.sprint, teamId: args.teamId }));
  },
});

export default defineCommand({
  meta: { name: 'sprint', description: 'Sprint commands' },
  subCommands: { list, current, brief, items, summary, progress, carryover, capacity },
});
