import { ConfigError } from './config';
import { envVarFor, type SecretKind } from './secrets';

/** Scopes a PAT needs: work items, plus project and team for `board members` and `project`. */
export const PAT_SCOPES = 'Work Items (Read & Write) and Project and Team (Read)';

export type LoginPlan =
  | { method: 'entra'; orgUrl: string }
  | {
      method: 'secret';
      kind: SecretKind;
      orgUrl: string;
      /** What is asked for, shown in the prompt and the messages. */
      label: string;
      prompt: string;
      envVar: string;
      /** The environment variable is set, and it wins over the keychain. */
      envOverride: boolean;
    };

interface LoginConfig {
  orgUrl?: string;
  project?: string;
  authType?: string;
  username?: string;
}

const AUTH_TYPES = ['pat', 'entra', 'ntlm', 'basic'];

/**
 * What `azdev login` asks for, from the config file: a PAT (the default), the password of
 * `username` for NTLM or Basic, or nothing for Entra ID. What must be configured first is
 * a ConfigError naming the command that sets it.
 */
export function loginPlan(raw: LoginConfig, env: Record<string, string | undefined>): LoginPlan {
  if (!raw.orgUrl || !raw.project) {
    throw new ConfigError('config_invalid', [
      'Set the organization and the default project before logging in:',
      "  azdev config set orgUrl https://dev.azure.com/<org>",
      '  azdev config set project "<project>"',
    ]);
  }
  const authType = raw.authType ?? 'pat';
  if (!AUTH_TYPES.includes(authType)) {
    throw new ConfigError('config_invalid', [`Unknown authType '${authType}'.`, `Set one of: ${AUTH_TYPES.join(', ')} ('azdev config set authType pat').`]);
  }
  if (authType === 'entra') return { method: 'entra', orgUrl: raw.orgUrl };

  const password = authType === 'ntlm' || authType === 'basic';
  if (password && !raw.username) {
    throw new ConfigError('config_invalid', [`authType ${authType} signs in with a user and a password.`, "Set the user first: azdev config set username '<user>'"]);
  }
  const kind: SecretKind = password ? 'password' : 'pat';
  const label = password ? `password of ${raw.username}` : 'Personal Access Token';
  const envVar = envVarFor(kind);
  return {
    method: 'secret',
    kind,
    orgUrl: raw.orgUrl,
    label,
    prompt: `${password ? `Password for ${raw.username}` : 'Personal Access Token'} at ${raw.orgUrl} (typed without echo): `,
    envVar,
    envOverride: Boolean(env[envVar]),
  };
}
