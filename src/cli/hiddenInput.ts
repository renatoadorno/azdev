/**
 * A line typed in the terminal without echo, for a credential: it never reaches the
 * screen, the shell history or a command line an agent could log.
 */

export type Typed = { value: string; done?: 'enter' | 'cancel' };

const ENTER = new Set(['\r', '\n']);
const BACKSPACE = new Set(['\u007f', '\b']);
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const ESCAPE = '\u001b';

/** Applies a chunk of keystrokes to what was typed so far (a paste arrives as one chunk). */
export function typeKeys(value: string, chunk: string): Typed {
  // Arrow and function keys arrive as escape sequences: nothing to type.
  if (chunk.startsWith(ESCAPE)) return { value };
  let current = value;
  for (const key of chunk) {
    if (ENTER.has(key)) return { value: current, done: 'enter' };
    if (key === CTRL_C || (key === CTRL_D && current === '')) return { value: '', done: 'cancel' };
    if (BACKSPACE.has(key)) current = current.slice(0, -1);
    else if (key >= ' ') current += key;
  }
  return { value: current };
}

export class InputCancelled extends Error {
  constructor() {
    super('Cancelled: nothing was stored.');
    this.name = 'InputCancelled';
  }
}

/** Reads one line from the terminal with echo off; the prompt goes to stderr. Needs a TTY. */
export function readHidden(prompt: string): Promise<string> {
  const input = process.stdin;
  process.stderr.write(prompt);
  input.setRawMode(true);
  input.setEncoding('utf8');
  input.resume();
  return new Promise((resolve, reject) => {
    let typed: Typed = { value: '' };
    const onData = (chunk: string) => {
      typed = typeKeys(typed.value, chunk);
      if (!typed.done) return;
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write('\n');
      if (typed.done === 'enter') resolve(typed.value);
      else reject(new InputCancelled());
    };
    input.on('data', onData);
  });
}
