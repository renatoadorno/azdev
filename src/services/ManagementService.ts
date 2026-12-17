import type { AzureDevOpsConfig } from '../interfaces/AzureDevOps';
import type { FlowsFile } from '../interfaces/Flows';
import type { SprintBriefParams, StoryDigestParams } from '../interfaces/Management';
import type { DescriptionTemplate } from '../interfaces/WorkItems';
import { AUDIT_FIELDS, FlowService } from './FlowService';
import { StatsService } from './StatsService';
import { digestRow } from './digest';
import { expectedCarryoverCards } from './flowRules';
import { CONCURRENCY, mapLimit } from './mapLimit';
import { assembleBrief } from './sprintBrief';
import type { WorkItemRow } from './workItemUtils';

const DIGEST_STORY_FIELDS = [
  'System.Id',
  'System.WorkItemType',
  'System.State',
  'System.Title',
  'System.AssignedTo',
  'System.IterationPath',
  'System.ChangedDate',
  'System.ChangedBy',
  'System.CommentCount',
];
// The audit's fields, plus when and by whom each card last moved.
const DIGEST_CHILD_FIELDS = [...AUDIT_FIELDS, 'System.ChangedDate', 'System.ChangedBy'];
const CARRYOVER_LOOKBACK = 6;

function parentTypesOf(file: FlowsFile | null): string[] {
  return [...new Set(Object.values(file?.flows ?? {}).flatMap(flow => flow.parentTypes ?? []))];
}

/**
 * Answers a manager's questions in one call each, from the reads the other services do:
 * the sprint at a glance (`sprintBrief`) and one row per story (`storyDigest`).
 */
export class ManagementService extends FlowService {
  // A class extends one service; the stats reads come from a second one.
  private readonly stats: StatsService;

  constructor(config: AzureDevOpsConfig) {
    super(config);
    this.stats = new StatsService(config);
  }

  public async sprintBrief(
    params: SprintBriefParams,
    file: FlowsFile | null,
    templates: DescriptionTemplate[] = [],
  ): Promise<Record<string, unknown>> {
    const { stuckDays, top, sprint: given, ...filters } = params;
    const sprint = given ?? 'current';
    const backlogSprints = file?.backlogSprints ?? [];
    const person = Boolean(params.mine || params.assignedTo);
    // The flow audit knows "mine" but not another person; without parentTypes it cannot find the stories.
    const audit = file && !params.assignedTo && (params.mine || parentTypesOf(file).length > 0);

    const [progress, aging, carryover, unassigned, flow] = await Promise.all([
      this.stats.sprintProgress({ ...filters, sprint }),
      this.stats.aging({ ...filters, sprint, inProgress: true, minDays: stuckDays, top, backlogSprints }),
      this.stats.sprintCarryover({
        ...filters,
        sprint,
        lookback: CARRYOVER_LOOKBACK,
        rules: { backlogSprints, expected: expectedCarryoverCards(file) },
      }),
      person ? undefined : this.unassignedOpen(sprint, params),
      audit ? this.sprintFlowStatus(file, { sprint, mine: params.mine, teamId: params.teamId }, templates) : undefined,
    ]);
    return assembleBrief({ progress, aging, carryover, unassigned, flow }, top);
  }

  /** Open items of the sprint with no assignee, operational types left out with --product. */
  private async unassignedOpen(sprint: string, params: SprintBriefParams): Promise<WorkItemRow[]> {
    const found = await this.queryWorkItems({ sprint, unassigned: true, openOnly: true, types: params.types, top: 0 });
    const excluded = new Set((params.excludeTypes ?? []).map(type => type.toLowerCase()));
    return (Array.isArray(found) ? (found as WorkItemRow[]) : []).filter(row => !excluded.has(String(row.WorkItemType).toLowerCase()));
  }

  /**
   * One row per story: its cards by state, what its flow misses, when it last moved and
   * the last comment. Given ids keep their order; a sprint's stories come most idle first.
   */
  public async storyDigest(
    params: StoryDigestParams,
    file: FlowsFile | null,
    templates: DescriptionTemplate[] = [],
  ): Promise<Record<string, unknown>[]> {
    const storyIds = params.ids ?? (await this.digestStoryIds(params, file));
    const [stories, childrenByStory, bucket] = await Promise.all([
      this.hydrate(storyIds, DIGEST_STORY_FIELDS) as Promise<WorkItemRow[]>,
      this.childrenOf(storyIds, DIGEST_CHILD_FIELDS),
      this.bucketFn(),
    ]);
    const byId = new Map(stories.map(story => [story.id, story]));
    const missing = storyIds.filter(id => !byId.has(id));
    if (params.ids && missing.length) throw new Error(`Work item ${missing.join(', ')} not found`);
    const ordered = storyIds.map(id => byId.get(id)).filter((story): story is WorkItemRow => story !== undefined);

    const audits = file ? await this.auditStories(file, ordered, params.flow, templates, childrenByStory) : new Map();
    // The comment count comes with the story: only stories that have comments cost a request.
    const lastComments = await mapLimit(ordered, CONCURRENCY, async story =>
      Number(story.CommentCount ?? 0) > 0 ? (await this.getComments({ id: story.id!, top: 1 })).comments.at(-1) : undefined,
    );
    const now = new Date();
    const rows = ordered.map((story, i) =>
      digestRow({ story, children: childrenByStory.get(story.id!) ?? [], audit: audits.get(story.id!), lastComment: lastComments[i] }, bucket, now),
    );
    return params.ids ? rows : rows.sort((a, b) => Number(b.idleDays || 0) - Number(a.idleDays || 0));
  }

  private async digestStoryIds(params: StoryDigestParams, file: FlowsFile | null): Promise<number[]> {
    const types = params.types ?? parentTypesOf(file);
    if (!params.mine && types.length === 0) {
      throw new Error('Which types are stories? Pass --type, or declare "parentTypes" in flows.json');
    }
    const { storyIds } = await this.sprintStoryIds({ sprint: params.sprint ?? 'current', mine: params.mine, types, teamId: params.teamId });
    return storyIds;
  }
}
