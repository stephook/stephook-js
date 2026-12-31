import { autocomplete, confirm, isCancel, select, spinner, text } from '@clack/prompts';
import { CliError } from './context';

/** One answer in a list a person picks from. */
export interface Choice<T> {
  label: string;
  /** Shown dim beside the highlighted choice, such as a site key. */
  hint?: string;
  value: T;
}

/**
 * The questions a command can ask. Only called when `ctx.interactive` is true: every question has a
 * flag or argument that answers it instead, for scripts and CI.
 */
export interface Prompter {
  /** A list picked with the arrow keys and Enter. */
  select<T>(message: string, choices: Choice<T>[], options?: SelectOptions<T>): Promise<T>;
  /** Yes or no. Enter takes `initial`. */
  confirm(message: string, initial?: boolean): Promise<boolean>;
  /** A line of text. Enter on an empty line takes `initial`. */
  text(message: string, options?: TextOptions): Promise<string>;
}

export interface SelectOptions<T> {
  /** Where the pointer starts. The first choice, unless this is one of them. */
  initial?: T | undefined;
  /** Typing narrows the list. For a list too long to read. */
  search?: boolean;
}

export interface TextOptions {
  initial?: string;
  hint?: string;
  /** What is there now, on the line to be changed. An emptied line stays empty. */
  value?: string | undefined;
  /** Says what is wrong with an answer, and the question stays. */
  check?: (answer: string) => string | undefined;
}

/** A spinner a person watches, drawn by the prompt library. */
export interface LiveSpinner {
  start(text: string): void;
  message(text: string): void;
  /** Stops and clears its line, leaving nothing. */
  clear(): void;
}

interface Terminal {
  input: NodeJS.ReadStream;
  output: NodeJS.WriteStream;
  /** Where spinners draw: stderr, so piped stdout stays clean. */
  errors: NodeJS.WriteStream;
}

/** Thrown when the person presses Ctrl+C or Escape at a question. Exit code 130, as shells use. */
export class Cancelled extends CliError {
  constructor() {
    super('Cancelled. Nothing was changed.', 130, 'cancelled');
  }
}

function answer<T>(value: T | symbol): T {
  if (isCancel(value)) throw new Cancelled();
  return value as T;
}

/** Whether every typed word is in the text, in any order. */
const found = (typed: string, text: string) =>
  typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word));

/**
 * Prompts in a real terminal, drawn by @clack/prompts. Each question stands on its own, without
 * Clack's connecting guide line, because the CLI's other output is plain lines.
 */
export function terminalPrompter(term: Terminal): Prompter {
  const common = { input: term.input, output: term.output, withGuide: false } as const;
  return {
    async select(message, choices, { initial, search = false } = {}) {
      if (choices.length === 0) throw new CliError('Nothing to choose from.');
      const options = choices.map((choice, i) => ({
        value: i,
        label: choice.label,
        ...(choice.hint ? { hint: choice.hint } : {}),
      }));
      const at = initial === undefined ? -1 : choices.findIndex(({ value }) => value === initial);
      const asked = {
        ...common,
        message,
        options,
        maxItems: 12,
        ...(at >= 0 ? { initialValue: at } : {}),
      };
      const index = answer<number>(
        search
          ? await autocomplete({
              ...asked,
              placeholder: 'Type to search',
              filter: (typed, { label = '', hint = '' }) => found(typed, `${label} ${hint}`),
            })
          : await select(asked),
      );
      return choices[index]!.value;
    },
    async confirm(message, initial = false) {
      return answer<boolean>(await confirm({ ...common, message, initialValue: initial }));
    },
    async text(message, options = {}) {
      const placeholder = options.initial ?? options.hint;
      const value = answer<string>(
        await text({
          ...common,
          message,
          ...(placeholder ? { placeholder } : {}),
          ...(options.initial ? { defaultValue: options.initial } : {}),
          ...(options.value ? { initialValue: options.value } : {}),
          validate: (typed) => options.check?.((typed ?? '').trim() || (options.initial ?? '')),
        }),
      );
      return value.trim();
    },
  };
}

/** Makes Clack spinners on stderr, for `ctx.live`. */
export function terminalSpinner(errors: NodeJS.WriteStream): () => LiveSpinner {
  return () => {
    const spin = spinner({ output: errors, withGuide: false });
    return {
      start: (line) => spin.start(line),
      message: (line) => spin.message(line),
      clear: () => spin.clear(),
    };
  };
}
