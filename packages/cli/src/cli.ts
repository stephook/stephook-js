import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import { text } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { hasBrowser } from './browser-sign-in';
import { defaultStore } from './credentials';
import { main } from './main';
import { terminalPrompter, terminalSpinner } from './prompt';
import { postHogSender, POSTHOG } from './telemetry';
import { colorEnabled } from './ui';
import type { Context } from './context';
import packageJson from '../package.json' with { type: 'json' };

function openBrowser(url: string) {
  // Only a web address, and never through a shell: on Windows `cmd` would read & and | in it.
  if (!/^https?:\/\/[^\s"]+$/.test(url)) return;
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The address is printed too, so a missing opener is no failure.
  }
}

// A reader such as `head` closes the pipe once it has enough. That is no failure of the command.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') throw error;
  });
}

const env = process.env;
// A person can answer only at a real terminal: not in CI, not when piped, not in a dumb terminal.
const interactive =
  Boolean(process.stdin.isTTY && process.stdout.isTTY) && !env.CI && env.TERM !== 'dumb';
const color = colorEnabled(env, Boolean(process.stdout.isTTY));

const ctx: Context = {
  cwd: process.cwd(),
  env,
  interactive,
  color,
  columns: process.stdout.isTTY ? process.stdout.columns : undefined,
  live:
    interactive && process.stderr.isTTY ? { spinner: terminalSpinner(process.stderr) } : undefined,
  out: (line = '') => process.stdout.write(`${line}\n`),
  err: (line = '') => process.stderr.write(`${line}\n`),
  stdin: () => text(process.stdin),
  prompt: terminalPrompter({
    input: process.stdin,
    output: process.stdout,
    errors: process.stderr,
  }),
  fetch: globalThis.fetch,
  open: openBrowser,
  hasBrowser: hasBrowser(env),
  sleep: (ms, signal) => sleep(ms, undefined, { signal }).catch(() => {}),
  credentials: await defaultStore(process.env),
  hostname: hostname(),
  telemetry: POSTHOG.key ? postHogSender(globalThis.fetch, POSTHOG) : undefined,
  exec: (command, args, cwd, options = {}) =>
    new Promise((resolve) => {
      // On Windows, package managers are .cmd scripts, which only a shell can start.
      const child = spawn(command, args, {
        cwd,
        stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
        shell: process.platform === 'win32',
      });
      let output = '';
      child.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
      child.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
      child.on('error', () => resolve({ code: 127, output }));
      child.on('close', (code) => resolve({ code: code ?? 1, output }));
    }),
};

process.exitCode = await main(ctx, process.argv.slice(2), packageJson.version);
