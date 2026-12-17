import type { AzureDevOpsConfig } from '../interfaces/AzureDevOps';
import { loadCliConfig } from './config';
import { exitWithError } from './errors';
import { format } from './formatters/index';
import { LIST_LIMIT, withMore, type Capper } from './listCap';
import { parseListLimit } from './parsers';

/** Flags every service-backed subcommand accepts. */
export const globalOptions = {
  json: { type: 'boolean' as const, description: 'Output as JSON' },
  markdown: { type: 'boolean' as const, description: 'Output as Markdown' },
  project: { type: 'string' as const, description: 'Override project from config' },
};

/** Flags of the commands whose long lists are cut; the output says what was left out (more, all). */
export const listOptions = {
  all: { type: 'boolean' as const, description: 'Every row of every list (same as --limit 0)' },
  limit: {
    type: 'string' as const,
    description: `Rows per list (default ${LIST_LIMIT}; 0 = every row); the output says what was left out (more, all)`,
  },
};

export interface OutputArgs {
  json?: boolean;
  markdown?: boolean;
  project?: string;
  all?: boolean;
  limit?: string;
  /** On query, mine and search, the older name of --limit. */
  top?: string;
}

export interface OutputOptions {
  /** Markdown meant to be read as-is (a template) skips the toon/JSON encoding. */
  plainText?: boolean;
  /** Cuts the result's long lists at --limit (default LIST_LIMIT) unless --all. */
  cap?: Capper;
}

function printResult(result: unknown, args: OutputArgs, options: OutputOptions, limit: number): void {
  if (options.plainText && typeof result === 'string') {
    console.log(result);
    return;
  }
  const { value, cuts } = options.cap ? options.cap(result, limit) : { value: result, cuts: [] };
  console.log(format(withMore(value, cuts, process.argv.slice(2)), args));
}

type ServiceClass<S> = new (config: AzureDevOpsConfig) => S;

/** Routes any failure through the single error channel. */
export async function runCommand(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (err) {
    exitWithError(err);
  }
}

/**
 * The body every service-backed subcommand shares: load the config, apply
 * --project, run the call, print it in the requested format (long lists cut
 * when the command passes a `cap`), and route any failure through the single
 * error channel.
 */
export async function runService<S>(
  Service: ServiceClass<S>,
  args: OutputArgs,
  call: (service: S) => Promise<unknown>,
  options: OutputOptions = {},
): Promise<void> {
  // A bad --limit fails before any request.
  const limit = options.cap ? parseListLimit(args) : Infinity;
  await runCommand(async () => {
    const config = await loadCliConfig();
    if (args.project) config.project = args.project;

    printResult(await call(new Service(config)), args, options, limit);
  });
}
