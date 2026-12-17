import type { AzureDevOpsConfig } from '../interfaces/AzureDevOps';
import type { ChangesParams } from '../interfaces/Management';
import { WorkItemService } from './WorkItemService';
import { changesInWindow, identityMatcher, storyRollup, type ChangedCard } from './changes';
import { CONCURRENCY, mapLimit } from './mapLimit';
import { buildWiql, queryConditions } from './queryBuilder';
import { ME, wiqlEscape, type WorkItemRow } from './workItemUtils';

const CARD_FIELDS = ['System.WorkItemType', 'System.State', 'System.Title', 'System.AssignedTo', 'System.Parent', 'System.Rev'];
const STORY_FIELDS = ['System.WorkItemType', 'System.State', 'System.Title'];

type CardRow = ChangedCard & { id: number; Title: string; AssignedTo: string };

export class ChangesService extends WorkItemService {
  constructor(config: AzureDevOpsConfig) {
    super(config);
  }

  private async scopeConditions(params: ChangesParams): Promise<string[]> {
    const conditions = queryConditions({ assignedTo: params.assignedTo });
    if (params.story !== undefined) {
      return [...conditions, `([System.Id] = ${params.story} OR [System.Parent] = ${params.story})`];
    }
    if (params.by) {
      const by = params.by.trim().toLowerCase() === ME ? '@me' : `'${wiqlEscape(params.by)}'`;
      conditions.push(`[System.ChangedBy] EVER ${by}`);
    }
    // Without a story or a person, the scope is a sprint: the current one by default.
    if (params.sprint !== undefined || !params.by) {
      const iteration = await this.resolveIteration(params.sprint ?? 'current', params.teamId);
      conditions.push(`[System.IterationPath] = '${wiqlEscape(iteration.path!)}'`);
    }
    return conditions;
  }

  /** Each card changed since `since` (by `by`, when given), read off its revisions. */
  private async changedCards(params: ChangesParams): Promise<CardRow[]> {
    const { since } = params;
    const conditions = [...(await this.scopeConditions(params)), `[System.ChangedDate] >= '${since.toISOString()}'`];
    // timePrecision: WIQL would otherwise compare dates by day and the window starts at an instant.
    const cards = await this.hydrate(await this.queryIds(buildWiql(conditions), undefined, true), CARD_FIELDS);
    const by = params.by ? identityMatcher((await this.resolveAssignee(params.by)) ?? params.by) : undefined;
    const found = await mapLimit(cards, CONCURRENCY, async ({ Rev, Parent, ...card }): Promise<CardRow | undefined> => {
      const summary = changesInWindow(await this.revisionsSince(card.id, Rev, since), since, { by });
      return summary && {
        id: card.id,
        story: typeof Parent === 'number' ? Parent : '',
        WorkItemType: String(card.WorkItemType ?? ''),
        State: String(card.State ?? ''),
        Title: String(card.Title ?? ''),
        AssignedTo: String(card.AssignedTo ?? ''),
        ...summary,
      };
    });
    return found.filter((row): row is CardRow => row !== undefined);
  }

  /**
   * What was done since `since`: one row per story by default — cards changed, new and
   * finished, reassigned, comments, state transitions and who — or, with `cards`, one row
   * per card with each followed field from its value before the window to its value now.
   */
  public async changes(params: ChangesParams): Promise<Record<string, unknown>> {
    const rows = await this.changedCards(params);
    const storyIds = [...new Set(rows.map(row => row.story).filter((id): id is number => id !== ''))];
    const [stories, bucket] = await Promise.all([this.hydrate(storyIds, STORY_FIELDS) as Promise<WorkItemRow[]>, this.bucketFn()]);
    const storyById = new Map(stories.map(story => [story.id, story]));
    const describeStory = (id: number | '') => {
      const story = id === '' ? undefined : storyById.get(id);
      return { id, type: story?.WorkItemType ?? '', state: story?.State ?? '', title: story?.Title ?? (id === '' ? '(no story)' : '') };
    };
    const base = { since: params.since.toISOString(), cards: rows.length };

    if (params.cards) {
      const ordered = [...rows].sort((a, b) => (Number(a.story) || Infinity) - (Number(b.story) || Infinity) || b.last.localeCompare(a.last));
      return {
        ...base,
        stories: storyIds.map(id => ({ ...describeStory(id), cards: rows.filter(row => row.story === id).length })),
        changes: ordered.map(({ moves: _moves, ...row }) => row),
      };
    }
    const isDone = (type: string, state: string) => bucket({ WorkItemType: type, State: state }) === 'done';
    const rollup = storyRollup(rows, isDone)
      .sort((a, b) => b.cards - a.cards)
      .map(({ story, ...counts }) => ({ ...describeStory(story), ...counts }));
    return { ...base, stories: rollup };
  }
}
