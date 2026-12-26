import { parseArgs, type ParseArgsConfig } from 'node:util';
import { ApiError, describe } from './api';
import { logout, whoami } from './commands/account';
import { brief } from './commands/brief';
import { check } from './commands/check';
import { dev } from './commands/dev';
import { drafts } from './commands/drafts';
import { doctor } from './commands/doctor';
import { guide } from './commands/guide';
import { init } from './commands/init';
import { link } from './commands/link';
import { login } from './commands/login';
import { look } from './commands/look';
import { mcp } from './commands/mcp';
import { pull } from './commands/pull';
import { register } from './commands/register';
import { sites } from './commands/sites';
import { telemetry } from './commands/telemetry';
import { tryJourney } from './commands/try';
import { agentContext } from './agent-context';
import { CliError, type Context } from './context';
import { DEFINITIONS, type CommandDefinition, type CommandName } from './definitions';
import { closest } from './ui';

type Run = (
  ctx: Context,
  values: Record<string, unknown>,
  positionals: string[],
  version: string,
) => Promise<void | number>;

/** The code that runs each command. What each one is, in words, is in `definitions.ts`. */
const RUN: Record<CommandName, Run> = {
  init: (ctx) => init(ctx),
  login: (ctx, values) =>
    login(ctx, {
      name: values.name as string | undefined,
      host: values.host as string | undefined,
    }),
  link: (ctx, values, [siteKey]) => link(ctx, { siteKey, yes: values.yes as boolean | undefined }),
  sites: (ctx, values, [action]) =>
    sites(ctx, {
      action,
      name: values.name as string | undefined,
      host: values.host as string | undefined,
    }),
  guide: async (ctx) => guide(ctx),
  context: async (ctx) => {
    const found = await agentContext(ctx);
    ctx.report?.(found);
  },
  drafts: (ctx, values, [action, target]) =>
    drafts(ctx, {
      action,
      target,
      kind: values.kind as string | undefined,
      yes: values.yes as boolean | undefined,
    }),
  look: (ctx, _values, [address]) => look(ctx, { address }),
  try: (ctx, values, [journey]) =>
    tryJourney(ctx, {
      journey,
      all: values.all as boolean | undefined,
      url: values.url as string | undefined,
      values: values.value as string[] | undefined,
      confirm: values.confirm as string | undefined,
    }),
  pull: (ctx, values) =>
    pull(ctx, {
      drafts: values.drafts as boolean | undefined,
      out: values.out as string | undefined,
    }),
  register: (ctx, values) => register(ctx, { dryRun: values['dry-run'] as boolean | undefined }),
  check: (ctx, values, _positionals, version) =>
    check(ctx, {
      file: values.file as string | undefined,
      format: values.json === true ? 'json' : (values.format as string | undefined),
      version,
    }),
  dev: (ctx, values) =>
    dev(ctx, {
      file: values.file as string | undefined,
      port: values.port as string | undefined,
      host: values.host as string | undefined,
    }),
  brief: (ctx, values, [slug]) =>
    brief(ctx, {
      slug,
      file: values.file as string | undefined,
      host: values.host as string | undefined,
      llms: values.llms === true,
    }),
  doctor: (ctx, values, _positionals, version) =>
    doctor(ctx, version, values.url as string | undefined),
  mcp: (ctx, _values, _positionals, version) => mcp(ctx, version),
  whoami: (ctx) => whoami(ctx),
  logout: (ctx) => logout(ctx),
  telemetry: (ctx, _values, [action]) => telemetry(ctx, action),
};

export interface Command extends CommandDefinition {
  positionals?: number;
  run: Run;
}

/** Every command, in the order `stephook --help` lists them. */
export const COMMANDS: Record<string, Command> = Object.fromEntries(
  Object.entries(DEFINITIONS).map(([name, definition]) => {
    const { arguments: args } = definition as CommandDefinition;
    return [name, { ...definition, positionals: args?.length ?? 0, run: RUN[name as CommandName] }];
  }),
);

/** The flags of a command as `parseArgs` takes them. */
function flags(command: Command): ParseArgsConfig['options'] {
  return Object.fromEntries(
    Object.entries(command.options ?? {}).map(([name, { type, short, multiple }]) => [
      name,
      { type, ...(short ? { short } : {}), ...(multiple ? { multiple } : {}) },
    ]),
  );
}

/** A command line that was understood: which command, and with what. */
export interface Parsed {
  name: string;
  command: Command;
  values: Record<string, unknown>;
  positionals: string[];
}

/** Reads a command line. A wrong one is a `CliError` with exit code 2. */
export function parse([name = '', ...rest]: string[]): Parsed {
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) {
    const guess = closest(name, Object.keys(COMMANDS));
    throw new CliError(
      `Unknown command: ${name}.${guess ? ` Did you mean \`stephook ${guess}\`?` : ''}\nRun \`stephook --help\` for the list.`,
      2,
    );
  }
  let parsed: { values: Record<string, unknown>; positionals: string[] };
  try {
    parsed = parseArgs({
      args: rest,
      options: { ...flags(command), help: { type: 'boolean', short: 'h' } },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    throw new CliError(`${(error as Error).message}\nUsage: ${command.usage}`, 2);
  }
  if (!parsed.values.help && parsed.positionals.length > (command.positionals ?? 0)) {
    throw new CliError(`Too many arguments.\nUsage: ${command.usage}`, 2);
  }
  return { name, command, ...parsed };
}

/** Whether a command line asks for its answer as JSON. `context` has no other. */
export const wantsJson = ({ name, values }: Parsed): boolean =>
  values.json === true || name === 'context' || (name === 'check' && values.format === 'json');

/** What went wrong, as `--json` prints it and as the MCP tools return it. */
export interface Failure {
  ok: false;
  error: { code: string; message: string; issues?: unknown };
}

export const failureOf = (error: CliError): Failure => ({
  ok: false,
  error: {
    code: error.code,
    message: describe(error),
    ...(error instanceof ApiError && error.issues?.length ? { issues: error.issues } : {}),
  },
});

/**
 * Runs a command for a program: it prints nothing and asks nothing, and the answer is one value.
 * `stephook <command> --json` and the MCP server both run commands through here, so the two give
 * the same answers.
 */
export async function runForJson(
  ctx: Context,
  { command, values, positionals }: Parsed,
  version: string,
): Promise<{ code: number; result: unknown }> {
  let result: unknown = {};
  const quiet: Context = {
    ...ctx,
    interactive: false,
    color: false,
    columns: undefined,
    live: undefined,
    out: () => {},
    report: (found) => void (result = found),
  };
  try {
    const code = (await command.run(quiet, values, positionals, version)) ?? 0;
    return { code, result };
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    return { code: error.exitCode, result: failureOf(error) };
  }
}
