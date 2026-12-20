import { parseArgs, type ParseArgsConfig } from 'node:util';
import { describe } from './api';
import { logout, whoami } from './commands/account';
import { brief } from './commands/brief';
import { check } from './commands/check';
import { dev } from './commands/dev';
import { doctor } from './commands/doctor';
import { init } from './commands/init';
import { link } from './commands/link';
import { login } from './commands/login';
import { pull } from './commands/pull';
import { register } from './commands/register';
import { CliError, type Context } from './context';
import { DEFINITIONS, type CommandDefinition, type CommandName } from './definitions';

type Run = (
  ctx: Context,
  values: Record<string, unknown>,
  positionals: string[],
  version: string,
) => Promise<void | number>;

/** The code that runs each command. What each one is, in words, is in `definitions.ts`. */
const RUN: Record<CommandName, Run> = {
  init: (ctx) => init(ctx),
  login: (ctx) => login(ctx),
  link: (ctx, values, [siteKey]) => link(ctx, { siteKey, yes: values.yes as boolean | undefined }),
  pull: (ctx, values) => pull(ctx, { drafts: values.drafts as boolean | undefined }),
  register: (ctx, values) => register(ctx, { dryRun: values['dry-run'] as boolean | undefined }),
  check: (ctx, values, _positionals, version) =>
    check(ctx, {
      file: values.file as string | undefined,
      format: values.format as string | undefined,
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
    }),
  doctor: (ctx, values, _positionals, version) =>
    doctor(ctx, version, values.url as string | undefined),
  whoami: (ctx) => whoami(ctx),
  logout: (ctx) => logout(ctx),
};

interface Command extends CommandDefinition {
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
    Object.entries(command.options ?? {}).map(([name, { type, short }]) => [
      name,
      { type, ...(short ? { short } : {}) },
    ]),
  );
}

function help(ctx: Context, version: string) {
  ctx.out(`stephook ${version}`);
  ctx.out();
  ctx.out('Usage: stephook <command> [options]');
  ctx.out();
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
  for (const [name, command] of Object.entries(COMMANDS)) {
    ctx.out(`  ${name.padEnd(width)}  ${command.summary}`);
  }
  ctx.out();
  ctx.out('Journeys are written in the StepHook dashboard. Nothing here uploads one.');
  ctx.out('Run `stephook <command> --help` for a command, or see https://docs.stephook.com/cli/.');
}

/** Runs one command line and returns the exit code. */
export async function main(ctx: Context, argv: string[], version: string): Promise<number> {
  const [name, ...rest] = argv;
  if (!name || name === '--help' || name === '-h' || name === 'help') {
    help(ctx, version);
    return 0;
  }
  if (name === '--version' || name === '-v') {
    ctx.out(version);
    return 0;
  }
  const command = COMMANDS[name];
  if (!command) {
    ctx.err(`Unknown command: ${name}. Run \`stephook --help\` for the list.`);
    return 2;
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
    ctx.err(`${(error as Error).message}\nUsage: ${command.usage}`);
    return 2;
  }
  if (parsed.values.help) {
    ctx.out(`${command.summary}.`);
    ctx.out(`Usage: ${command.usage}`);
    return 0;
  }
  if (parsed.positionals.length > (command.positionals ?? 0)) {
    ctx.err(`Too many arguments.\nUsage: ${command.usage}`);
    return 2;
  }
  try {
    return (await command.run(ctx, parsed.values, parsed.positionals, version)) ?? 0;
  } catch (error) {
    if (error instanceof CliError) {
      ctx.err(describe(error));
      return error.exitCode;
    }
    throw error;
  }
}
