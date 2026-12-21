import type { Context } from './context';

/**
 * How the CLI looks in a terminal: colours, marks, wrapping and spinners. Everything here falls back
 * to plain text. Colour is on only when the context says so (a terminal, no `NO_COLOR`), and a
 * spinner moves only when a person is watching; otherwise it prints its last line once.
 */

const CODES = {
  bold: [1, 22],
  dim: [2, 22],
  italic: [3, 23],
  underline: [4, 24],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  blue: [34, 39],
  magenta: [35, 39],
  cyan: [36, 39],
  gray: [90, 39],
} as const;

export type Style = keyof typeof CODES;
export type Paint = Record<Style, (text: string) => string>;

const plain = Object.fromEntries(
  Object.keys(CODES).map((name) => [name, (text: string) => text]),
) as Paint;

const coloured = Object.fromEntries(
  Object.entries(CODES).map(([name, [open, close]]) => [
    name,
    (text: string) => `\x1b[${open}m${text}\x1b[${close}m`,
  ]),
) as Paint;

/** The styles for this context: real ones in a colour terminal, and no-ops everywhere else. */
export function paint(ctx: Pick<Context, 'color'>): Paint {
  return ctx.color ? coloured : plain;
}

/** Whether to colour output, from the environment and whether stdout is a terminal. */
export function colorEnabled(env: Record<string, string | undefined>, isTTY: boolean): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR !== '0' && env.FORCE_COLOR !== 'false';
  return isTTY && env.TERM !== 'dumb';
}

/** The marks the CLI puts before a line. */
export const MARK = {
  ok: '✔',
  warn: '▲',
  fail: '✖',
  info: '●',
  ask: '?',
  pointer: '❯',
  arrow: '➜',
} as const;

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/**
 * Text from StepHook or another member of the organization, made safe to print: control
 * characters (escape sequences that could retitle the terminal, hide lines or fake a link) are
 * dropped. Tabs and new lines stay.
 */
export function clean(text: string): string {
  return text.replace(CONTROL, '');
}

/** The text with its colour codes taken out. */
export function strip(text: string): string {
  return text.replace(ANSI, '');
}

/** How many columns the text takes, ignoring colour codes. */
export function width(text: string): number {
  return [...strip(text)].length;
}

/**
 * Wraps plain text to `columns`, indenting every line after the first by `indent` spaces. With no
 * width (output is not a terminal), the text is returned as it is, so logs keep one line a finding.
 */
export function wrap(text: string, columns: number | undefined, indent = 0): string {
  if (!columns || columns <= indent + 20) return text;
  const room = columns - indent;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      if (line && width(line) + 1 + width(word) > room) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
  }
  return lines.join(`\n${' '.repeat(indent)}`);
}

/** A file the command wrote, Angular-style: `CREATE stephook.config.ts (164 bytes)`. */
export function fileLine(
  ctx: Pick<Context, 'color'>,
  action: 'CREATE' | 'UPDATE',
  file: string,
  bytes?: number,
): string {
  const p = paint(ctx);
  const tag = action === 'CREATE' ? p.green(action) : p.cyan(action);
  return `${tag} ${file}${bytes === undefined ? '' : p.dim(` (${size(bytes)})`)}`;
}

function size(bytes: number): string {
  return bytes < 1000 ? `${bytes} bytes` : `${(bytes / 1000).toFixed(1)} kB`;
}

/** `1 journey`, `2 journeys`. */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export interface Spinner {
  /** Changes the text while it spins. */
  text(text: string): void;
  /** Stops with a tick and a line that stays. */
  succeed(text: string): void;
  /** Stops with a warning mark and a line that stays. */
  warn(text: string): void;
  /** Stops and clears its line, leaving nothing. Call it before anything else prints. */
  stop(): void;
}

/**
 * Shows that something is under way. In a terminal with a person watching, it spins on stderr, so
 * stdout stays clean for pipes. Anywhere else it prints nothing until it ends, then one line.
 */
export function spinner(ctx: Context, text: string): Spinner {
  const p = paint(ctx);
  const done = (mark: string, line: string) => ctx.out(`${mark} ${line}`);
  const live = ctx.live;
  if (!live) {
    return {
      text: () => {},
      succeed: (line) => done(p.green(MARK.ok), line),
      warn: (line) => done(p.yellow(MARK.warn), line),
      stop: () => {},
    };
  }
  // The prompt library draws it, and clears it before our own line, so marks stay ours.
  const spin = live.spinner();
  spin.start(text);
  let running = true;
  const clear = () => {
    if (running) spin.clear();
    running = false;
  };
  return {
    text: (next) => spin.message(next),
    succeed: (line) => {
      clear();
      done(p.green(MARK.ok), line);
    },
    warn: (line) => {
      clear();
      done(p.yellow(MARK.warn), line);
    },
    stop: clear,
  };
}

/** Runs `work` with a spinner, and stops the spinner however it ends. */
export async function withSpinner<T>(
  ctx: Context,
  text: string,
  work: (spin: Spinner) => Promise<T>,
): Promise<T> {
  const spin = spinner(ctx, text);
  try {
    return await work(spin);
  } finally {
    spin.stop();
  }
}

/** Edit distance, for "did you mean". */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

/** The closest name to `input`, when it is close enough to be a typo. */
export function closest(input: string, names: string[]): string | undefined {
  let best: { name: string; d: number } | undefined;
  for (const name of names) {
    const d = name.startsWith(input) && input.length >= 2 ? 0 : distance(input, name);
    if (!best || d < best.d) best = { name, d };
  }
  return best && best.d <= Math.max(1, Math.floor(best.name.length / 3)) ? best.name : undefined;
}
