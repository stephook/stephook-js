import type { CredentialStore } from './credentials';
import type { LiveSpinner, Prompter } from './prompt';
import type { TelemetrySender } from './telemetry';

/**
 * Everything a command touches outside its own code. The real one is made in `cli.ts`; tests pass
 * their own, so a command can be run end to end against a fake API with no terminal.
 */
export interface Context {
  cwd: string;
  env: Record<string, string | undefined>;
  /** True when a person can answer a question. False in CI, with `TERM=dumb` and when piped. */
  interactive: boolean;
  /** Whether output may hold colour codes. False with `NO_COLOR`, and when stdout is not a terminal. */
  color: boolean;
  /** The terminal's width, when stdout is one. Long lines wrap to it; elsewhere they don't. */
  columns?: number | undefined;
  /**
   * Makes a moving spinner, when a person is watching a terminal (it draws on stderr, so pipes
   * stay clean). Absent otherwise, and then a spinner prints only its last line.
   */
  live?: { spinner(): LiveSpinner } | undefined;
  out(line?: string): void;
  err(line?: string): void;
  /**
   * Takes what the command found, as one JSON value. Set with `--json` and when the MCP server runs
   * the command, and then `out` prints nothing.
   */
  report?: ((result: unknown) => void) | undefined;
  /** Everything on standard input, for a command told to read `-`. */
  stdin(): Promise<string>;
  /** Asks a question. Only called when `interactive` is true. */
  prompt: Prompter;
  fetch: typeof fetch;
  /** Opens an address in the person's browser. Best effort: a failure is ignored. */
  open(url: string): void;
  /** Whether a browser on this computer can come back to the CLI (`hasBrowser`). */
  hasBrowser: boolean;
  /** Ends early, without an error, when `signal` is aborted. */
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  credentials: CredentialStore;
  hostname: string;
  /** Where anonymous usage telemetry goes. Absent when this build has none, and in tests. */
  telemetry?: TelemetrySender | undefined;
  /**
   * Runs a program in `cwd` and returns its exit code. It shares the terminal, unless `capture` is
   * set: then its output is collected and returned instead, to show only if it fails.
   */
  exec(
    command: string,
    args: string[],
    cwd: string,
    options?: { capture?: boolean },
  ): Promise<{ code: number; output: string }>;
}

/** A failure the person can act on. The message is printed as it is, with no stack. */
export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
    /** What went wrong, by a name that never changes, for `--json`. */
    readonly code: string = exitCode === 2 ? 'usage' : 'failed',
  ) {
    super(message);
  }
}
