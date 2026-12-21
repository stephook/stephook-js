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
import { choose, CliError, type Context } from './context';
import { DEFINITIONS, type CommandDefinition, type CommandName } from './definitions';
import { errStyle, inline, style } from './style';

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
      llms: values.llms === true,
    }),
  doctor: (ctx, values, _positionals, version) =>
    doctor(ctx, version, values.url as string | undefined),
  mcp: (ctx, _values, _positionals, version) => mcp(ctx, version),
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

/** The commands in the order of the work, as help and the menu group them. */
const GROUPS: [heading: string, names: CommandName[]][] = [
  ['Set up a project', ['init', 'login', 'link', 'register']],
  ['Work with journeys', ['pull', 'check', 'dev', 'brief']],
  ['Help and account', ['doctor', 'mcp', 'whoami', 'logout']],
];

function help(ctx: Context, version: string) {
  ctx.out(`${style.bold('stephook')} ${style.dim(version)}`);
  ctx.out();
  ctx.out(`Usage: ${style.code('stephook <command> [options]')}`);
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
  const listed = new Set<string>();
  for (const [heading, names] of GROUPS) {
    ctx.out();
    ctx.out(style.heading(heading));
    for (const name of names) {
      listed.add(name);
      ctx.out(`  ${style.code(name.padEnd(width))}  ${COMMANDS[name]!.summary}`);
    }
  }
  // A command added to `definitions.ts` and not yet to a group still shows.
  const rest = Object.keys(COMMANDS).filter((name) => !listed.has(name));
  if (rest.length) {
    ctx.out();
    for (const name of rest)
      ctx.out(`  ${style.code(name.padEnd(width))}  ${COMMANDS[name]!.summary}`);
  }
  ctx.out();
  ctx.out(style.dim('Journeys are written in the StepHook dashboard. Nothing here uploads one.'));
  ctx.out(
    inline(
      `Run \`stephook <command> --help\` for a command, or see ${style.code('https://docs.stephook.com/cli/')}.`,
    ),
  );
}

/** At a terminal, `stephook` on its own offers the commands as a menu. */
async function menu(ctx: Context, version: string): Promise<string | undefined> {
  ctx.out(`${style.bold('stephook')} ${style.dim(version)}`);
  // `mcp` is started by a coding agent, not from a menu.
  const choices = GROUPS.flatMap(([heading, names]) =>
    names
      .filter((name) => name !== 'mcp')
      .map((name) => ({
        value: name as string,
        name: `${name.padEnd(9)} ${style.dim(COMMANDS[name]!.summary)}`,
        group: heading,
      })),
  );
  choices.push({
    value: '--help',
    name: `help      ${style.dim('Every command, and how to get help with each')}`,
    group: 'Help and account',
  });
  return choose(ctx, 'What do you want to do?', choices);
}

/** The command a mistyped name was most likely meant to be, if one is close. */
export function closest(name: string): string | undefined {
  const distance = (a: string, b: string) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let previous = row[0]!;
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const above = row[j]!;
        row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = above;
      }
    }
    return row[b.length]!;
  };
  const [best] = Object.keys(COMMANDS)
    .map((candidate) => ({ candidate, d: distance(name, candidate) }))
    .sort((a, b) => a.d - b.d);
  return best && best.d <= 2 ? best.candidate : undefined;
}

/** A failure the person can act on: a red mark on its first line, the rest as written. */
function fail(ctx: Context, message: string) {
  const [first = '', ...rest] = message.split('\n');
  ctx.err(`${errStyle.bad('✖')} ${inline(first, errStyle.code)}`);
  for (const line of rest) ctx.err(inline(line, errStyle.code));
}

/** Runs one command line and returns the exit code. */
export async function main(ctx: Context, argv: string[], version: string): Promise<number> {
  let [name, ...rest] = argv;
  if (!name && ctx.interactive && ctx.prompts) {
    try {
      name = await menu(ctx, version);
    } catch (error) {
      if (error instanceof CliError) {
        fail(ctx, error.message);
        return error.exitCode;
      }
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
    const meant = closest(name);
    fail(
      ctx,
      `Unknown command: ${name}.${meant ? ` Did you mean \`stephook ${meant}\`?` : ''}\nRun \`stephook --help\` for the list.`,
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
    fail(ctx, `${(error as Error).message}\nUsage: ${errStyle.code(command.usage)}`);
    return 2;
  }
  if (parsed.values.help) {
    ctx.out(`${command.summary}.`);
    ctx.out(`Usage: ${style.code(command.usage)}`);
    const options = Object.entries(command.options ?? {});
    if (options.length) {
      ctx.out();
      ctx.out(style.heading('Options'));
      const flag = ([option, { short, value }]: (typeof options)[number]) =>
        `${short ? `-${short}, ` : '    '}--${option}${value ? ` <${value}>` : ''}`;
      const width = Math.max(...options.map((each) => flag(each).length));
      for (const each of options) {
        ctx.out(`  ${style.code(flag(each).padEnd(width))}  ${each[1].description}`);
      }
    }
    return 0;
  }
  if (parsed.positionals.length > (command.positionals ?? 0)) {
    fail(ctx, `Too many arguments.\nUsage: ${errStyle.code(command.usage)}`);
    return 2;
  }
  try {
    return (await command.run(ctx, parsed.values, parsed.positionals, version)) ?? 0;
  } catch (error) {
    if (error instanceof CliError) {
      fail(ctx, describe(error));
      return error.exitCode;
    }
    throw error;
  }
}
