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
import { mcp } from './commands/mcp';
import { pull } from './commands/pull';
import { register } from './commands/register';
import { kill, publish, rollback } from './commands/release';
import { telemetry } from './commands/telemetry';
import { CliError, type Context } from './context';
import { DEFINITIONS, GROUPS, type CommandDefinition, type CommandName } from './definitions';
import { recordCommand } from './telemetry';
import { closest, MARK, paint, wrap } from './ui';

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
      llms: values.llms === true,
    }),
  publish: (ctx, values) =>
    publish(ctx, {
      note: values.note as string | undefined,
      yes: values.yes as boolean | undefined,
    }),
  rollback: (ctx, values, [version]) =>
    rollback(ctx, { version, yes: values.yes as boolean | undefined }),
  kill: (ctx, values, [journey]) =>
    kill(ctx, {
      journey,
      site: values.site as boolean | undefined,
      undo: values.undo as boolean | undefined,
      yes: values.yes as boolean | undefined,
    }),
  doctor: (ctx, values, _positionals, version) =>
    doctor(ctx, version, values.url as string | undefined),
  mcp: (ctx, _values, _positionals, version) => mcp(ctx, version),
  whoami: (ctx) => whoami(ctx),
  logout: (ctx) => logout(ctx),
  telemetry: (ctx, _values, [action]) => telemetry(ctx, action),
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

const DOCS = 'https://docs.stephook.com/cli/';

function help(ctx: Context, version: string) {
  const p = paint(ctx);
  ctx.out(`${p.bold('stephook')} ${p.dim(version)}  ${p.dim('·')}  the StepHook command line`);
  ctx.out();
  ctx.out(`${p.bold('Usage')}  stephook ${p.cyan('<command>')} ${p.dim('[options]')}`);
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
  for (const group of GROUPS) {
    ctx.out();
    ctx.out(p.bold(group));
    for (const [name, command] of Object.entries(COMMANDS)) {
      if (command.group === group) ctx.out(`  ${p.cyan(name.padEnd(width))}  ${command.summary}`);
    }
  }
  ctx.out();
  ctx.out(p.dim('Journeys are written in the StepHook dashboard. Nothing here uploads one.'));
  ctx.out(p.dim(`Run \`stephook <command> --help\` for a command's options, or see ${DOCS}.`));
}

/** One command's help: what it does, its arguments and its flags. */
function commandHelp(ctx: Context, name: string, command: Command) {
  const p = paint(ctx);
  ctx.out(`${p.bold('Usage')}  ${command.usage}`);
  ctx.out();
  // The reference page's words, without its Markdown.
  const plain = command.description
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, (_, code: string) => p.cyan(code));
  ctx.out(wrap(plain, ctx.columns && Math.min(ctx.columns, 100)));
  const rows: [string, string][] = [];
  for (const arg of command.arguments ?? []) rows.push([`<${arg.name}>`, arg.description]);
  const args = rows.length;
  for (const [flag, option] of Object.entries(command.options ?? {})) {
    const short = option.short ? `-${option.short}, ` : '    ';
    const value = option.value ? ` <${option.value}>` : '';
    rows.push([`${short}--${flag}${value}`, option.description.replace(/`([^`]+)`/g, '$1')]);
  }
  rows.push(['-h, --help', 'Show this help.']);
  const width = Math.max(...rows.map(([left]) => left.length));
  const columns = ctx.columns && Math.min(ctx.columns, 100);
  rows.forEach(([left, right], index) => {
    if (index === 0 && args > 0) ctx.out(`\n${p.bold('Arguments')}`);
    if (index === args) ctx.out(`\n${p.bold('Options')}`);
    ctx.out(`  ${p.cyan(left.padEnd(width))}  ${wrap(right, columns, width + 4)}`);
  });
  ctx.out();
  ctx.out(p.dim(`More: ${DOCS}reference/#${name}`));
}

/** An error, as a person reads it: a red mark, then the message. */
function printError(ctx: Context, message: string) {
  const p = paint(ctx);
  const [first = '', ...rest] = message.split('\n');
  ctx.err(`${p.red(MARK.fail)} ${first}`);
  for (const line of rest) ctx.err(`  ${line}`);
}

/** Runs one command line and returns the exit code. */
export async function main(ctx: Context, argv: string[], version: string): Promise<number> {
  let [name, ...rest] = argv;
  if (!name && ctx.interactive) {
    // At a terminal with no command, offer the commands as a menu, as `ng` does.
    const p = paint(ctx);
    ctx.out(`${p.bold('stephook')} ${p.dim(version)}`);
    const width = Math.max(...Object.keys(COMMANDS).map((each) => each.length));
    try {
      name = await ctx.prompt.select(
        'What do you want to do?',
        Object.entries(COMMANDS)
          // Not `mcp`, which an agent starts, nor the two that need to be told what to act on.
          .filter(([each]) => !['mcp', 'rollback', 'kill'].includes(each))
          .map(([each, command]) => ({
            label: each.padEnd(width),
            hint: command.summary,
            value: each,
          })),
      );
    } catch (error) {
      if (error instanceof CliError) return error.exitCode;
      throw error;
    }
    rest = [];
  }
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
    const guess = closest(name, Object.keys(COMMANDS));
    printError(
      ctx,
      `Unknown command: ${name}.${guess ? ` Did you mean \`stephook ${guess}\`?` : ''}\nRun \`stephook --help\` for the list.`,
    );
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
    printError(ctx, `${(error as Error).message}\nUsage: ${command.usage}`);
    return 2;
  }
  if (parsed.values.help) {
    commandHelp(ctx, name, command);
    return 0;
  }
  if (parsed.positionals.length > (command.positionals ?? 0)) {
    printError(ctx, `Too many arguments.\nUsage: ${command.usage}`);
    return 2;
  }
  const started = Date.now();
  const code = await runCommand(ctx, command, parsed, version);
  await recordCommand(ctx, {
    command: name,
    // Only the names of the flags given, never their values.
    flags: Object.keys(parsed.values).sort(),
    durationMs: Date.now() - started,
    exitCode: code,
    cliVersion: version,
  });
  return code;
}

async function runCommand(
  ctx: Context,
  command: Command,
  parsed: { values: Record<string, unknown>; positionals: string[] },
  version: string,
): Promise<number> {
  try {
    return (await command.run(ctx, parsed.values, parsed.positionals, version)) ?? 0;
  } catch (error) {
    if (error instanceof CliError) {
      printError(ctx, describe(error));
      return error.exitCode;
    }
    throw error;
  }
}
