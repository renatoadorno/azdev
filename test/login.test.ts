import { describe, expect, it } from 'bun:test';
import { ConfigError } from '../src/cli/config';
import { AUTH_FAILED_HINT } from '../src/cli/errors';
import { typeKeys } from '../src/cli/hiddenInput';
import { loginPlan } from '../src/cli/login';

const ORG = 'https://dev.azure.com/acme';
const base = { orgUrl: ORG, project: 'Demo' };

describe('loginPlan', () => {
  it('asks for a PAT by default', () => {
    expect(loginPlan(base, {})).toMatchObject({ method: 'secret', kind: 'pat', orgUrl: ORG, envVar: 'AZDEV_PAT', envOverride: false });
  });

  it('asks for the password of the user for NTLM and Basic', () => {
    const plan = loginPlan({ ...base, authType: 'ntlm', username: 'ACME\\ana' }, {});
    expect(plan).toMatchObject({ method: 'secret', kind: 'password', envVar: 'AZDEV_PASSWORD' });
    expect(plan.method === 'secret' && plan.prompt).toContain('Password for ACME\\ana');
  });

  it('asks for nothing with Entra ID', () => {
    expect(loginPlan({ ...base, authType: 'entra' }, {})).toEqual({ method: 'entra', orgUrl: ORG });
  });

  // The environment wins over the keychain: storing now would change nothing until it is unset.
  it('notes when the environment variable is set', () => {
    expect(loginPlan(base, { AZDEV_PAT: 'x' })).toMatchObject({ envOverride: true });
  });

  it('names what must be configured first', () => {
    const fails = (raw: Record<string, string>) => {
      try {
        loginPlan(raw, {});
      } catch (err) {
        return (err as ConfigError).lines.join('\n');
      }
      return 'no error';
    };
    expect(fails({ project: 'Demo' })).toContain('azdev config set orgUrl');
    expect(fails({ orgUrl: ORG })).toContain('azdev config set project');
    expect(fails({ ...base, authType: 'basic' })).toContain('azdev config set username');
    expect(fails({ ...base, authType: 'oauth' })).toContain("Unknown authType 'oauth'");
  });
});

describe('typeKeys', () => {
  it('types, erases and ends on Enter', () => {
    expect(typeKeys('', 'abc')).toEqual({ value: 'abc' });
    expect(typeKeys('abc', '\u007f\u007fx')).toEqual({ value: 'ax' });
    expect(typeKeys('ax', '\r')).toEqual({ value: 'ax', done: 'enter' });
  });

  it('takes a pasted token in one chunk, Enter included', () => {
    expect(typeKeys('', 'tok-123\n')).toEqual({ value: 'tok-123', done: 'enter' });
  });

  it('cancels on Ctrl-C, and on Ctrl-D with nothing typed', () => {
    expect(typeKeys('abc', '\u0003')).toEqual({ value: '', done: 'cancel' });
    expect(typeKeys('', '\u0004')).toEqual({ value: '', done: 'cancel' });
    expect(typeKeys('abc', '\u0004')).toEqual({ value: 'abc' });
  });

  it('ignores arrow keys and other control keys', () => {
    expect(typeKeys('ab', '\u001b[D')).toEqual({ value: 'ab' });
    expect(typeKeys('ab', '\t')).toEqual({ value: 'ab' });
  });
});

describe('the way out of a missing or refused credential', () => {
  // A credential on a command line lands in the shell history, and in an agent's transcript.
  it('points to azdev login, never to a credential on the command line', () => {
    expect(AUTH_FAILED_HINT.join('\n')).toContain('azdev login');
    expect(AUTH_FAILED_HINT.join('\n')).not.toContain('personalAccessToken <');
  });
});
