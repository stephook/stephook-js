import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import { styleText } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { confirm, input, select, Separator } from '@inquirer/prompts';
import { defaultStore } from './credentials';
import { main } from './main';
import { CliError, type Context, type Prompts } from './context';
import packageJson from '../package.json' with { type: 'json' };

function openBrowser(url: string) {
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '""', url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The address is printed too, so a missing opener is no failure.
  }
}

const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) && !process.env.CI;

/** Ctrl+C in a prompt ends the command, as it would anywhere else in a terminal. */
async function cancellable<T>(prompt: Promise<T>): Promise<T> {
  try {
    return await prompt;
  } catch (error) {
    if ((error as Error).name === 'ExitPromptError') throw new CliError('Cancelled.', 130);
    throw error;
  }
}

/** Inquirer's prompts, as Angular's CLI uses them: arrow keys, space and enter. */
const prompts: Prompts = {
  select: (message, choices) =>
    cancellable(
      select({
        message,
        choices: choices.flatMap(({ value, name, description, group }, index) => [
          ...(group && group !== choices[index - 1]?.group
            ? [new Separator(styleText('dim', `${index ? '\n ' : ''}  ${group}`))]
            : []),
          { value, name, ...(description ? { description } : {}) },
        ]),
        pageSize: 20,
        loop: false,
      }),
    ),
  confirm: (message, initial) => cancellable(confirm({ message, default: initial })),
  input: (message, initial) =>
    cancellable(input({ message, ...(initial ? { default: initial } : {}) })),
};

const ctx: Context = {
  cwd: process.cwd(),
  env: process.env,
  interactive,
  ...(interactive ? { prompts } : {}),
  out: (line = '') => process.stdout.write(`${line}\n`),
  err: (line = '') => process.stderr.write(`${line}\n`),
  async ask(question) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return (await rl.question(question)).trim();
    } finally {
      rl.close();
    }
  },
  fetch: globalThis.fetch,
  open: openBrowser,
  sleep: (ms) => sleep(ms),
  credentials: await defaultStore(process.env),
  hostname: hostname(),
  exec: (command, args, cwd) =>
    new Promise((resolve) => {
      // On Windows, package managers are .cmd scripts, which only a shell can start.
      const child = spawn(command, args, {
        cwd,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      });
      child.on('error', () => resolve(127));
      child.on('close', (code) => resolve(code ?? 1));
    }),
};

process.exitCode = await main(ctx, process.argv.slice(2), packageJson.version);
