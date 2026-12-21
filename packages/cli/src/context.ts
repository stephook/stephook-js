import type { CredentialStore } from './credentials';

/**
 * Everything a command touches outside its own code. The real one is made in `cli.ts`; tests pass
 * their own, so a command can be run end to end against a fake API with no terminal.
 */
export interface Context {
  cwd: string;
  env: Record<string, string | undefined>;
  /** True when a person can answer a question. False in CI and when input is piped. */
  interactive: boolean;
  out(line?: string): void;
  err(line?: string): void;
  /** Asks a question and returns the trimmed answer. Only called when `interactive` is true. */
  ask(question: string): Promise<string>;
  /**
   * A terminal's own prompts: an arrow-key menu, a yes-or-no question and a line of text with a
   * default. The real CLI has them; where a context leaves them out (tests, the MCP server), the
   * helpers below fall back to `ask`, so every question works with typed answers too.
   */
  prompts?: Prompts;
  fetch: typeof fetch;
  /** Opens an address in the person's browser. Best effort: a failure is ignored. */
  open(url: string): void;
  sleep(ms: number): Promise<void>;
  credentials: CredentialStore;
  hostname: string;
  /** Runs a program in `cwd` with the terminal's input and output, and returns its exit code. */
  exec(command: string, args: string[], cwd: string): Promise<number>;
}

/** A failure the person can act on. The message is printed as it is, with no stack. */
export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
  }
}

export interface Choice<T extends string> {
  value: T;
  /** What the menu shows. */
  name: string;
  /** A second, quieter line for the highlighted choice. */
  description?: string | undefined;
  /** A heading the menu shows above the first choice of each group. */
  group?: string | undefined;
}

export interface Prompts {
  select<T extends string>(message: string, choices: Choice<T>[]): Promise<T>;
  confirm(message: string, initial: boolean): Promise<boolean>;
  input(message: string, initial?: string): Promise<string>;
}

/** Asks a yes-or-no question. An empty answer is `initial`: no, unless said otherwise. */
export async function confirm(ctx: Context, question: string, initial = false): Promise<boolean> {
  if (ctx.prompts) return ctx.prompts.confirm(question, initial);
  const answer = (await ctx.ask(`${question} ${initial ? '(Y/n)' : '(y/N)'} `)).toLowerCase();
  if (answer === '') return initial;
  return answer === 'y' || answer === 'yes';
}

/** Picks one of `choices`: an arrow-key menu at a terminal, else a numbered list. */
export async function choose<T extends string>(
  ctx: Context,
  question: string,
  choices: Choice<T>[],
): Promise<T> {
  if (ctx.prompts) return ctx.prompts.select(question, choices);
  choices.forEach((choice, index) => ctx.out(`  ${index + 1}. ${choice.name}`));
  const picked = choices[Number(await ctx.ask(`${question} (1-${choices.length}) `)) - 1];
  if (!picked) throw new CliError('Nothing was chosen.');
  return picked.value;
}

/** Asks for a line of text; an empty answer is `initial`. */
export async function input(ctx: Context, question: string, initial = ''): Promise<string> {
  if (ctx.prompts) return (await ctx.prompts.input(question, initial)).trim();
  const answer = await ctx.ask(initial ? `${question} (${initial}): ` : `${question}: `);
  return answer || initial;
}
