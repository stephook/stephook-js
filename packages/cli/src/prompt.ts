import { emitKeypressEvents } from 'node:readline';
import { CliError } from './context';
import { MARK, paint, strip, type Paint } from './ui';

/** One answer in a list a person picks from. */
export interface Choice<T> {
  label: string;
  /** Shown dim after the label, such as a site key. */
  hint?: string;
  value: T;
}

/**
 * The questions a command can ask. Only called when `ctx.interactive` is true: every question has a
 * flag or argument that answers it instead, for scripts and CI.
 */
export interface Prompter {
  /** A list picked with the arrow keys (or j and k, or a number) and Enter. */
  select<T>(message: string, choices: Choice<T>[]): Promise<T>;
  /** Yes or no, with a single key. Enter takes `initial`. */
  confirm(message: string, initial?: boolean): Promise<boolean>;
  /** A line of text. Enter on an empty line takes `initial`. */
  text(message: string, options?: { initial?: string; hint?: string }): Promise<string>;
}

interface Key {
  name?: string | undefined;
  sequence?: string | undefined;
  ctrl?: boolean | undefined;
}

interface Terminal {
  input: NodeJS.ReadStream;
  output: NodeJS.WriteStream;
  color: boolean;
}

const HIDE = '\x1b[?25l';
const SHOW = '\x1b[?25h';

/** Thrown when the person presses Ctrl+C or Escape at a question. Exit code 130, as shells use. */
export class Cancelled extends CliError {
  constructor() {
    super('Cancelled. Nothing was changed.', 130);
  }
}

/** Reads keys in raw mode until `onKey` returns a value, and puts the terminal back afterwards. */
function readKeys<T>(term: Terminal, onKey: (key: Key, text: string) => T | undefined): Promise<T> {
  const { input } = term;
  emitKeypressEvents(input);
  const wasRaw = input.isRaw;
  input.setRawMode(true);
  input.resume();
  return new Promise<T>((resolve, reject) => {
    const finish = () => {
      input.off('keypress', listener);
      input.setRawMode(wasRaw);
      input.pause();
    };
    const listener = (text: string | undefined, key: Key | undefined) => {
      const k: Key = key ?? {};
      if ((k.ctrl && k.name === 'c') || k.name === 'escape') {
        finish();
        reject(new Cancelled());
        return;
      }
      try {
        const value = onKey(k, text ?? '');
        if (value !== undefined) {
          finish();
          resolve(value);
        }
      } catch (error) {
        finish();
        reject(error as Error);
      }
    };
    input.on('keypress', listener);
  });
}

/** Writes a block of lines that can be redrawn in place. */
function frame(term: Terminal) {
  let height = 0;
  const columns = () => term.output.columns || 80;
  return {
    draw(lines: string[]) {
      const clear = height > 1 ? `\x1b[${height - 1}A` : '';
      // Each line is cut to the width, so none wraps and the count of lines stays true.
      const fitted = lines.map((line) => fit(line, columns() - 1));
      term.output.write(`${clear}\r\x1b[J${fitted.join('\n')}`);
      height = lines.length;
    },
    done(line: string) {
      this.draw([line]);
      term.output.write(`\n${SHOW}`);
    },
  };
}

/** Cuts a coloured line to `max` visible characters. */
function fit(line: string, max: number): string {
  if (strip(line).length <= max) return line;
  let seen = 0;
  let out = '';
  // eslint-disable-next-line no-control-regex
  for (const part of line.split(/(\x1b\[[0-9;?]*[A-Za-z])/)) {
    if (part.startsWith('\x1b[')) {
      out += part;
      continue;
    }
    const room = max - 1 - seen;
    if (room <= 0) continue;
    out += part.slice(0, room);
    seen += Math.min(part.length, room);
  }
  return `${out}…\x1b[0m`;
}

function question(p: Paint, message: string) {
  return `${p.green(MARK.ask)} ${p.bold(message)}`;
}

function answered(p: Paint, message: string, answer: string) {
  return `${p.green(MARK.ok)} ${p.bold(message)} ${p.cyan(answer)}`;
}

/** Prompts in a real terminal, in the style of the Angular CLI's. */
export function terminalPrompter(term: Terminal): Prompter {
  const p = paint(term);
  return {
    async select(message, choices) {
      if (choices.length === 0) throw new CliError('Nothing to choose from.');
      let index = 0;
      const out = frame(term);
      const labelWidth = Math.max(...choices.map((choice) => choice.label.length));
      const render = (first: boolean) => {
        const hint = first ? p.dim(' (Use arrow keys, Enter to pick)') : '';
        out.draw([
          `${question(p, message)}${hint}`,
          ...choices.map((choice, i) => {
            const label = choice.label.padEnd(labelWidth);
            const rest = choice.hint ? `  ${p.dim(choice.hint)}` : '';
            return i === index
              ? `${p.cyan(MARK.pointer)} ${p.cyan(label)}${rest}`
              : `  ${label}${rest}`;
          }),
        ]);
      };
      term.output.write(HIDE);
      render(true);
      const chosen = await readKeys(term, (key, text) => {
        if (key.name === 'up' || key.name === 'k')
          index = (index - 1 + choices.length) % choices.length;
        else if (key.name === 'down' || key.name === 'j' || key.name === 'tab') {
          index = (index + 1) % choices.length;
        } else if (/^[1-9]$/.test(text) && Number(text) <= choices.length) index = Number(text) - 1;
        else if (key.name === 'return' || key.name === 'enter') return choices[index]!;
        render(false);
        return undefined;
      }).catch((error: unknown) => {
        out.done(`${p.red(MARK.fail)} ${p.bold(message)} ${p.dim('cancelled')}`);
        throw error;
      });
      out.done(answered(p, message, chosen.label));
      return chosen.value;
    },

    async confirm(message, initial = false) {
      const out = frame(term);
      const hint = p.dim(initial ? ' (Y/n)' : ' (y/N)');
      term.output.write(HIDE);
      out.draw([`${question(p, message)}${hint}`]);
      const yes = await readKeys(term, (key, text) => {
        const answer = text.toLowerCase();
        if (answer === 'y') return true;
        if (answer === 'n') return false;
        if (key.name === 'return' || key.name === 'enter') return initial;
        return undefined;
      }).catch((error: unknown) => {
        out.done(`${p.red(MARK.fail)} ${p.bold(message)} ${p.dim('cancelled')}`);
        throw error;
      });
      out.done(answered(p, message, yes ? 'Yes' : 'No'));
      return yes;
    },

    async text(message, options = {}) {
      const out = frame(term);
      let value = '';
      const render = () => {
        const shown = value
          ? value
          : options.initial
            ? p.dim(options.initial)
            : options.hint
              ? p.dim(options.hint)
              : '';
        out.draw([`${question(p, message)} ${p.dim(MARK.pointer)} ${shown}`]);
      };
      render();
      const result = await readKeys(term, (key, text) => {
        if (key.name === 'return' || key.name === 'enter')
          return value.trim() || options.initial || '';
        if (key.name === 'backspace') value = value.slice(0, -1);
        else if (key.ctrl && key.name === 'u') value = '';
        else if (text && !key.ctrl && text >= ' ' && text !== '\x7f') value += text;
        render();
        return undefined;
      }).catch((error: unknown) => {
        out.done(`${p.red(MARK.fail)} ${p.bold(message)} ${p.dim('cancelled')}`);
        throw error;
      });
      out.done(answered(p, message, result || p.dim('(none)')));
      return result;
    },
  };
}
