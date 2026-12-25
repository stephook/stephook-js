import { describe } from './api';
import { CliError, type Context } from './context';
import { GROUPS } from './definitions';
import {
  COMMANDS,
  failureOf,
  parse,
  runForJson,
  wantsJson,
  type Command,
  type Parsed,
} from './run';
import { recordCommand } from './telemetry';
import { MARK, paint, wrap } from './ui';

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
  ctx.out(p.dim('Drafts stay on this machine until `stephook link` uploads them. Publishing is'));
  ctx.out(p.dim('done in the StepHook dashboard, by a person.'));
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

const printJson = (ctx: Context, value: unknown) => ctx.out(JSON.stringify(value, null, 2));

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
          .filter(([each]) => each !== 'mcp')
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
  let parsed: Parsed;
  try {
    parsed = parse([name, ...rest]);
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    // An agent that asked for JSON reads what was wrong with its command line as JSON too.
    if (rest.includes('--json')) printJson(ctx, failureOf(error));
    else printError(ctx, error.message);
    return error.exitCode;
  }
  if (parsed.values.help) {
    commandHelp(ctx, name, parsed.command);
    return 0;
  }
  const started = Date.now();
  const code = await runCommand(ctx, parsed, version);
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

async function runCommand(ctx: Context, parsed: Parsed, version: string): Promise<number> {
  if (wantsJson(parsed)) {
    const { code, result } = await runForJson(ctx, parsed, version);
    printJson(ctx, result);
    return code;
  }
  const { command, values, positionals } = parsed;
  try {
    return (await command.run(ctx, values, positionals, version)) ?? 0;
  } catch (error) {
    if (error instanceof CliError) {
      printError(ctx, describe(error));
      return error.exitCode;
    }
    throw error;
  }
}
