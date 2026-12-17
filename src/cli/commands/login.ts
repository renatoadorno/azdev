import { defineCommand } from 'citty';
import { AzureDevOpsService } from '../../services/AzureDevOpsService';
import { globalOptions, runCommand } from '../command';
import { exitOnConfigError, requireConfigFile, resolveCliConfig } from '../config';
import { format } from '../formatters/index';
import { InputCancelled, readHidden } from '../hiddenInput';
import { PAT_SCOPES, loginPlan, type LoginPlan } from '../login';
import { failUsage } from '../parsers';
import { storeSecret } from '../secrets';

type SecretPlan = Extract<LoginPlan, { method: 'secret' }>;

const REFUSED = new Set([401, 403]);
/** What a shell reports for a process ended by Ctrl-C. */
const CANCELLED_EXIT = 130;

async function signedInAs(): Promise<{ name: string; email: string }> {
  return new AzureDevOpsService(await resolveCliConfig()).signedInAs();
}

function refuse(plan: SecretPlan, err: unknown): never {
  const { statusCode, message } = err as { statusCode?: number; message?: string };
  if (statusCode !== undefined && REFUSED.has(statusCode)) {
    console.error(`Azure DevOps refused the ${plan.label} (${statusCode}): nothing was stored.`);
    if (plan.kind === 'pat') console.error(`Check that it is not expired and has the scopes ${PAT_SCOPES}.`);
  } else {
    console.error(`Could not check the ${plan.label}: ${message ?? String(err)}. Nothing was stored.`);
  }
  process.exit(1);
}

/** Checked before it is stored: a mistyped credential never replaces a working one. */
async function checkCredential(plan: SecretPlan, secret: string): Promise<{ name: string; email: string }> {
  // The environment wins over the keychain, so the check runs with what was typed.
  const previous = process.env[plan.envVar];
  process.env[plan.envVar] = secret;
  const result = await signedInAs().then(
    who => ({ who }),
    (err: unknown) => ({ err }),
  );
  if (previous === undefined) delete process.env[plan.envVar];
  else process.env[plan.envVar] = previous;
  if ('err' in result) refuse(plan, result.err);
  return result.who;
}

async function readSecret(plan: SecretPlan): Promise<string> {
  if (!process.stdin.isTTY) {
    failUsage(
      `azdev login reads the ${plan.label} in a terminal, without echoing it: run it in your own terminal. ` +
        `Where there is no terminal or keychain (CI, containers), set ${plan.envVar} in the environment instead.`,
    );
  }
  try {
    return (await readHidden(plan.prompt)).trim();
  } catch (err) {
    if (!(err instanceof InputCancelled)) throw err;
    console.error(err.message);
    process.exit(CANCELLED_EXIT);
  }
}

export default defineCommand({
  meta: {
    name: 'login',
    description:
      "Store the credential of the configured organization in the OS keychain: typed in your terminal without echo, and kept only if Azure DevOps accepts it (Entra ID: just checks who you are)",
  },
  args: { json: globalOptions.json, markdown: globalOptions.markdown },
  async run({ args }) {
    await runCommand(async () => {
      const raw = requireConfigFile();
      let plan: LoginPlan;
      try {
        plan = loginPlan(raw, process.env);
      } catch (err) {
        exitOnConfigError(err);
      }

      if (plan.method === 'entra') {
        const who = await signedInAs();
        console.log(format({ orgUrl: plan.orgUrl, project: raw.project, authType: 'entra', user: who.name, email: who.email }, args));
        return;
      }

      if (plan.envOverride) {
        console.error(`Warning: ${plan.envVar} is set in this shell and wins over the keychain; unset it to use what you store now.`);
      }
      const secret = await readSecret(plan);
      if (!secret) failUsage('Nothing typed: nothing was stored.');
      const who = await checkCredential(plan, secret);

      try {
        await storeSecret(plan.kind, plan.orgUrl, secret);
      } catch (err) {
        console.error(`It works, but could not be stored in the OS keychain: ${(err as Error)?.message ?? err}`);
        console.error(`On Linux the keychain needs a secret service (libsecret with GNOME Keyring or KWallet). Without one, set ${plan.envVar} in the environment.`);
        process.exit(2);
      }
      console.log(format({ orgUrl: plan.orgUrl, project: raw.project, user: who.name, email: who.email, credentialSource: 'keychain' }, args));
    });
  },
});
