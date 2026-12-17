import * as azdev from "azure-devops-node-api";
import { WorkItemTrackingApi } from "azure-devops-node-api/WorkItemTrackingApi";
import type { WorkApi } from "azure-devops-node-api/WorkApi";
import { WorkItemErrorPolicy } from "azure-devops-node-api/interfaces/WorkItemTrackingInterfaces";
import type { TreeStructureGroup } from "azure-devops-node-api/interfaces/WorkItemTrackingInterfaces";
import type { ConnectionData } from "azure-devops-node-api/interfaces/LocationsInterfaces";
import type { AzureDevOpsConfig } from "../interfaces/AzureDevOps";
import {
  getPersonalAccessTokenHandler,
  getNtlmHandler,
  getBasicHandler,
} from "azure-devops-node-api/WebApi";
import * as VsoBaseInterfaces from "azure-devops-node-api/interfaces/common/VsoBaseInterfaces";
import type { IRequestHandler } from "azure-devops-node-api/interfaces/common/VsoBaseInterfaces";
import {
  CURRENT_SPRINT_ALIASES,
  flattenIterations,
  matchIteration,
  suggestIterations,
  type SlimIterationNode,
} from "./iterations";
import { ME, slimWorkItem, workItemWebUrl, workItemWebUrlBase, type WorkItemRow } from "./workItemUtils";
import type { Identity } from "../interfaces/Sync";
import { resolveField, resolveFieldOffline, suggestFields, type FieldDefinition } from "./fieldNames";
import { bucketOf, categoriesFrom, type Bucket, type StateCategories } from "./stats";

export const CLASSIFICATION_DEPTH = 10;

// TreeStructureGroup.Areas === 0 and the SDK route builder drops falsy route values,
// which would hit the wrong endpoint — so the literal route segments are used instead.
export const AREAS_GROUP = 'Areas' as unknown as TreeStructureGroup;
export const ITERATIONS_GROUP = 'Iterations' as unknown as TreeStructureGroup;

/** getWorkItems accepts at most 200 ids per call. */
export const BATCH_LIMIT = 200;

export class AzureDevOpsService {
  protected connection: azdev.WebApi;
  protected config: AzureDevOpsConfig;
  protected authHandler: IRequestHandler | undefined;
  private connectionDataPromise?: Promise<ConnectionData>;
  private iterationsPromise?: Promise<SlimIterationNode[]>;
  private fieldsPromise?: Promise<FieldDefinition[]>;
  private categoriesPromise?: Promise<{ categories: StateCategories; typeNames: Map<string, string> }>;

  constructor(config: AzureDevOpsConfig) {
    this.config = config;

    // Get the appropriate authentication handler

    if (config.auth?.type === "entra") {
      if (config.isOnPremises) {
        throw new Error(
          "Azure Identity (DefaultAzureCredential) authentication is not supported for on-premises Azure DevOps."
        );
      }
      if(!config.entraAuthHandler) {
        throw new Error(
          "Entra authentication requires an instance of EntraAuthHandler."
        );
      }
      this.authHandler = config.entraAuthHandler;
    } else if (config.isOnPremises && config.auth) {
      switch (config.auth.type) {
        case 'ntlm':
          if (!config.auth.username || !config.auth.password) {
            throw new Error(
              "NTLM authentication requires username and password"
            );
          }
          this.authHandler = getNtlmHandler(
            config.auth.username,
            config.auth.password,
            config.auth.domain
          );
          break;
        case 'basic':
          if (!config.auth.username || !config.auth.password) {
            throw new Error(
              "Basic authentication requires username and password"
            );
          }
          this.authHandler = getBasicHandler(
            config.auth.username,
            config.auth.password
          );
          break;
        case 'pat':
        default: // Default to PAT for on-premises if auth type is missing or unrecognized
          if (!config.personalAccessToken) {
            throw new Error(
              "PAT authentication requires a personal access token for on-premises if specified or as fallback."
            );
          }
          this.authHandler = getPersonalAccessTokenHandler(config.personalAccessToken);
      }
    } else {
      // Cloud environment, and not 'entra'
      if (config.auth?.type === "pat" || !config.auth) {
        // Explicitly PAT or no auth specified (defaults to PAT for cloud)
        if (!config.personalAccessToken) {
          throw new Error(
            "Personal Access Token is required for cloud authentication when auth type is PAT or not specified."
          );
        }
        this.authHandler = getPersonalAccessTokenHandler(config.personalAccessToken);
      } else {
        // This case should ideally not be reached if config is validated correctly
        throw new Error(
          `Unsupported authentication type "${config.auth?.type}" for Azure DevOps cloud.`
        );
      }
    }

    // Create the connection with the appropriate base URL
    let baseUrl = config.orgUrl;
    if (config.isOnPremises && config.collection) {
      // For on-premises, ensure the collection is included in the URL
      baseUrl = `${config.orgUrl}/${config.collection}`;
    }

    // Create options for the WebApi
    const requestOptions: VsoBaseInterfaces.IRequestOptions = {};

    // For on-premises with API version specification, we'll add it to request headers
    if (config.isOnPremises && config.apiVersion) {
      requestOptions.headers = {
        Accept: `application/json;api-version=${config.apiVersion}`,
      };
    }

    // Create the WebApi instance
    // At this point, authHandler is guaranteed to be defined or an error would have been thrown.
    this.connection = new azdev.WebApi(baseUrl, this.authHandler, requestOptions);
  }

  /**
   * Get the WorkItemTracking API client
   */
  protected async getWorkItemTrackingApi(): Promise<WorkItemTrackingApi> {
    return await this.connection.getWorkItemTrackingApi();
  }

  protected async getWorkApi(): Promise<WorkApi> {
    return await this.connection.getWorkApi();
  }

  /** The project read — files kept next to config.json (last check, watch list) are per project. */
  public get project(): string {
    return this.config.project;
  }

  /** Browser link to a work item. */
  protected webUrl(id: number): string {
    return workItemWebUrl(this.config.orgUrl, this.config.project, id);
  }

  /** `webUrl` without the id, given once for a list whose rows carry only their id. */
  protected webUrlBase(): string {
    return workItemWebUrlBase(this.config.orgUrl, this.config.project);
  }

  private authenticatedUser() {
    this.connectionDataPromise ??= this.connection.connect();
    return this.connectionDataPromise.then(data => data.authenticatedUser);
  }

  /** Account (e-mail) of the authenticated user — what `@me` stands for in assignments. */
  protected async currentUser(): Promise<string> {
    const user = await this.authenticatedUser();
    const account = user?.properties?.Account?.$value ?? user?.providerDisplayName;
    if (!account) throw new Error('Could not resolve the authenticated user for @me');
    return account as string;
  }

  /** Identity id of the authenticated user — the GUID a mention of them carries. */
  protected async currentUserId(): Promise<string> {
    const user = await this.authenticatedUser();
    if (!user?.id) throw new Error('Could not resolve the identity id of the authenticated user');
    return user.id;
  }

  /** Who the credential signs in as; Azure DevOps refusing it throws (401). */
  public async signedInAs(): Promise<{ name: string; email: string }> {
    const { name, email } = await this.currentIdentity();
    return { name, email };
  }

  /** Id, display name and account of the authenticated user, from one connection call. */
  protected async currentIdentity(): Promise<Identity> {
    const user = await this.authenticatedUser();
    return {
      id: await this.currentUserId(),
      name: user?.providerDisplayName ?? '',
      email: await this.currentUser(),
    };
  }

  /** `@me` → the authenticated account; anything else passes through. */
  protected async resolveAssignee(value?: string): Promise<string | undefined> {
    if (!value) return value;
    return value.trim().toLowerCase() === ME ? this.currentUser() : value;
  }

  /** Every field of the project, reference and display name. */
  protected projectFields(): Promise<FieldDefinition[]> {
    this.fieldsPromise ??= this.getWorkItemTrackingApi()
      .then(witApi => witApi.getFields(this.config.project))
      .then(fields => (fields ?? []).map(f => ({ referenceName: f.referenceName, name: f.name })));
    return this.fieldsPromise;
  }

  /**
   * Field names as written (`assignedTo`, `Remaining Work`, `Custom.Squad`) → reference
   * names. The project's field list is fetched only for a name no alias covers.
   */
  protected async resolveFieldNames(names: string[]): Promise<string[]> {
    const offline = names.map(resolveFieldOffline);
    if (offline.every(Boolean)) return offline as string[];
    const known = await this.projectFields();
    return names.map((name, i) => {
      const ref = offline[i] ?? resolveField(name, known);
      if (ref) return ref;
      const suggestions = suggestFields(name, known);
      const hint = suggestions.length ? ` Did you mean: ${suggestions.join(', ')}?` : '';
      throw new Error(`Unknown field "${name}".${hint} List them with 'azdev metadata fields'.`);
    });
  }

  /** State categories of every type — what "done" means for a custom state like `staging`. */
  protected stateCategories(): Promise<{ categories: StateCategories; typeNames: Map<string, string> }> {
    this.categoriesPromise ??= this.getWorkItemTrackingApi()
      .then(witApi => witApi.getWorkItemTypes(this.config.project))
      .then(types => ({
        categories: categoriesFrom(types ?? []),
        typeNames: new Map((types ?? []).filter(t => t.name).map(t => [t.name!.toLowerCase(), t.name!])),
      }));
    return this.categoriesPromise;
  }

  protected async bucketFn(): Promise<(row: WorkItemRow) => Bucket> {
    const { categories } = await this.stateCategories();
    return row => bucketOf(categories, row.WorkItemType, row.State);
  }

  private projectIterations(): Promise<SlimIterationNode[]> {
    this.iterationsPromise ??= this.getWorkItemTrackingApi()
      .then(witApi => witApi.getClassificationNode(this.config.project, ITERATIONS_GROUP, undefined, CLASSIFICATION_DEPTH))
      .then(root => flattenIterations(root));
    return this.iterationsPromise;
  }

  /**
   * Resolves a `--sprint` value — `current`, a number (`82`), a name (`Sprint 82`),
   * a full path or a GUID — to the iteration it names.
   */
  protected async resolveIteration(value: string, teamId?: string): Promise<SlimIterationNode> {
    if (CURRENT_SPRINT_ALIASES.includes(value.trim().toLowerCase())) {
      const workApi = await this.getWorkApi();
      const [current] = await workApi.getTeamIterations({ project: this.config.project, team: teamId }, 'current');
      if (!current?.path) throw new Error(`No current sprint found for project "${this.config.project}"`);
      return {
        id: current.id,
        name: current.name,
        path: current.path,
        startDate: current.attributes?.startDate?.toString(),
        finishDate: current.attributes?.finishDate?.toString(),
      };
    }

    const iterations = await this.projectIterations();
    const match = matchIteration(value, iterations);
    if (match?.path) return match;

    const suggestions = suggestIterations(value, iterations);
    const hint = suggestions.length ? ` Did you mean: ${suggestions.join(', ')}?` : " List them with 'azdev sprint list'.";
    throw new Error(`Sprint "${value}" not found in project "${this.config.project}".${hint}`);
  }

  /**
   * Batch-fetches the given ids and returns compact rows in the same order.
   * Ids that are deleted or unreadable (area security) are left out instead of
   * failing the whole batch.
   */
  protected async hydrate(ids: number[], fields?: string[]): Promise<any[]> {
    if (ids.length === 0) return [];
    const witApi = await this.getWorkItemTrackingApi();

    const fetched: any[] = [];
    for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
      const chunk = ids.slice(i, i + BATCH_LIMIT);
      const items = await witApi.getWorkItems(chunk, fields, undefined, undefined, WorkItemErrorPolicy.Omit, this.config.project);
      // Omit returns null in place of a missing item; a 404 resolves the whole call as null.
      fetched.push(...(items ?? []).filter(Boolean));
    }

    const byId = new Map<number, any>(fetched.map(wi => [wi.id, wi]));
    return ids
      .map(id => byId.get(id))
      .filter(Boolean)
      .map(wi => slimWorkItem(wi));
  }

  /** Direct children of several cards in one query, grouped by parent id; a parent without children maps to []. */
  protected async childrenOf(parentIds: number[], fields: string[]): Promise<Map<number, WorkItemRow[]>> {
    const byParent = new Map<number, WorkItemRow[]>(parentIds.map(id => [id, []]));
    if (parentIds.length === 0) return byParent;
    const ids = await this.queryIds(
      `SELECT [System.Id] FROM WorkItems WHERE [System.Parent] IN (${parentIds.join(', ')}) ORDER BY [System.WorkItemType], [System.Id]`,
    );
    const withParent = fields.includes('System.Parent') ? fields : [...fields, 'System.Parent'];
    for (const row of await this.hydrate(ids, withParent)) byParent.get(row.Parent as number)?.push(row);
    return byParent;
  }

  /** Runs a WIQL query and returns the ids it matched, in query order. */
  protected async queryIds(query: string, top?: number, timePrecision?: boolean): Promise<number[]> {
    const result = await this.runWiql(query, top, timePrecision);
    return (result.workItems ?? [])
      .map(w => w.id)
      .filter((id): id is number => typeof id === 'number');
  }

  /**
   * Runs a WIQL query; past 20,000 matches (VS402337) the error asks to narrow it.
   * `timePrecision` compares dates to the instant instead of the day.
   */
  protected async runWiql(query: string, top?: number, timePrecision?: boolean) {
    const witApi = await this.getWorkItemTrackingApi();
    try {
      return await witApi.queryByWiql({ query }, { project: this.config.project }, timePrecision, top);
    } catch (err) {
      const message = (err as Error)?.message ?? '';
      if (!/VS402337/.test(message)) throw err;
      throw Object.assign(new Error(`${message} — narrow the filters (type, sprint, dates)`), {
        statusCode: (err as { statusCode?: number }).statusCode,
      });
    }
  }
}
