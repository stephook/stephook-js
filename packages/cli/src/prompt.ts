import { confirm, isCancel, select, spinner, text } from '@clack/prompts';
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
  select<T>(message: string, choices: Choice<T>[]): Promise<T>;
  /** Yes or no. Enter takes `initial`. */
  confirm(message: string, initial?: boolean): Promise<boolean>;
  /** A line of text. Enter on an empty line takes `initial`. */
  text(message: string, options?: { initial?: string; hint?: string }): Promise<string>;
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

/**
 * Prompts in a real terminal, drawn by @clack/prompts. Each question stands on its own, without
 * Clack's connecting guide line, because the CLI's other output is plain lines.
 */
export function terminalPrompter(term: Terminal): Prompter {
  const common = { input: term.input, output: term.output, withGuide: false } as const;
  return {
    async select(message, choices) {
      if (choices.length === 0) throw new CliError('Nothing to choose from.');
      const index = answer<number>(
        await select({
          ...common,
          message,
          options: choices.map((choice, i) => ({
            value: i,
            label: choice.label,
            ...(choice.hint ? { hint: choice.hint } : {}),
          })),
          maxItems: 12,
        }),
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
