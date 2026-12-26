// Runs a coding agent as a developer would, without a person: it starts with one prompt, and each
// time the agent stops to ask, `reply` says what the developer answers, or nothing to end the run.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readClaude, readCodex } from './transcript.mjs';

/**
 * What Claude Code may run when the machine is not a throwaway one. Not `kill` or `pkill`: by name,
 * they would stop the developer's own programs too. It can stop what it started with KillShell.
 */
const ALLOWED = [
  ...['Read', 'Glob', 'Grep', 'Edit', 'Write', 'BashOutput', 'KillShell', 'mcp__stephook'],
  ...['npx', 'npm', 'node', 'git', 'curl', 'ls', 'cat', 'head', 'tail', 'grep', 'find', 'mkdir'],
  ...['echo', 'sleep', 'pwd', 'cd', 'sed', 'test', 'wc', 'mktemp', 'lsof', 'ps'],
].map((name) => (/^[a-z]+$/.test(name) ? `Bash(${name}:*)` : name));

/** Where Playwright keeps its browsers. A sandboxed agent has to be let in. */
const browsersFolder = () =>
  process.env.PLAYWRIGHT_BROWSERS_PATH ??
  (process.platform === 'darwin'
    ? join(homedir(), 'Library/Caches/ms-playwright')
    : join(homedir(), '.cache/ms-playwright'));

/** Starts a program that prints one JSON event on each line. `close` settles when it has ended. */
function start(command, args, { cwd, env, log, onEvent, signal }) {
  // In a group of its own, so that what it leaves running can be stopped with it.
  const child = spawn(command, args, { cwd, env, detached: true });
  const send = (what) => {
    try {
      process.kill(-child.pid, what);
    } catch {
      // It has ended.
    }
  };
  const stop = () => {
    // Gently first, so that the agent and the app it started can clean up.
    send('SIGTERM');
    setTimeout(send, 3000, 'SIGKILL').unref();
  };
  signal.addEventListener('abort', stop, { once: true });
  let err = '';
  child.stderr.on('data', (chunk) => (err += chunk));
  // Writing to an agent that has ended says so through `close`.
  child.stdin.on('error', () => {});
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    log(line);
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    onEvent(event);
  });
  const read = new Promise((resolve) => lines.on('close', resolve));
  const close = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', async (code) => {
      // Anything it left running holds the output open.
      stop();
      await read;
      signal.removeEventListener('abort', stop);
      resolve({ code, err: err.trim() });
    });
  });
  return { stdin: child.stdin, close, stop };
}

const claude = {
  command: 'claude',
  read: readClaude,
  async run({ prompt, mcp, model, fullAccess, maxCost, reply, events, ...how }) {
    const said = (text) =>
      `${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`;
    const agent = start(
      'claude',
      [
        '-p',
        ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
        // Only what every developer has: none of this machine's own settings, servers or memory.
        ...['--setting-sources', '', '--strict-mcp-config'],
        ...(mcp ? ['--mcp-config', JSON.stringify({ mcpServers: { stephook: mcp } })] : []),
        ...(fullAccess
          ? ['--permission-mode', 'bypassPermissions']
          : ['--permission-mode', 'acceptEdits', '--allowedTools', ALLOWED.join(',')]),
        // Nobody can answer its form, so that it asks in words.
        ...['--disallowedTools', 'AskUserQuestion'],
        ...['--max-budget-usd', String(maxCost)],
        ...(model ? ['--model', model] : []),
      ],
      {
        ...how,
        onEvent(event) {
          events.push(event);
          if (event.type !== 'result') return;
          const answer = event.is_error ? undefined : reply();
          // Closing its input is not enough: it would wait for the app it started to end.
          if (answer === undefined) agent.stop();
          else agent.stdin.write(said(answer));
        },
      },
    );
    agent.stdin.write(said(prompt));
    const { code, err } = await agent.close;
    const last = events.findLast(({ type }) => type === 'result');
    if (!last) return err || `Claude Code ended with ${code}.`;
    if (last.is_error) return last.result ?? last.errors?.join(' ') ?? last.subtype;
    return undefined;
  },
};

/**
 * The StepHook commands that open a browser. Codex's sandbox stops Chromium on macOS, so a developer
 * is asked to approve them. Nobody can be asked here, so `--allow-browser` approves them before the
 * run, and nothing else. Codex tells the agent so, and still runs them in the sandbox when they share a line
 * with another command, a redirection or a variable.
 */
export const APPROVED = `prefix_rule(pattern=["npx", "stephook", ["try", "look"]], decision="allow")\n`;

/** Writes that approval where Codex looks for it, and keeps it out of what the agent changed. */
export function approveBrowser(cwd) {
  mkdirSync(join(cwd, '.codex/rules'), { recursive: true });
  writeFileSync(join(cwd, '.codex/rules/stephook.rules'), APPROVED);
  appendFileSync(join(cwd, '.git/info/exclude'), '\n/.codex/\n');
}

const codex = {
  command: 'codex',
  read: readCodex,
  async run({ prompt, mcp, model, fullAccess, allowBrowser, writable, reply, events, ...how }) {
    const browsers = browsersFolder();
    mkdirSync(browsers, { recursive: true });
    const toml = (value) => JSON.stringify(value);
    const approved = allowBrowser && !fullAccess;
    if (approved) approveBrowser(how.cwd);
    const settings = [
      // Any other request for approval is refused at once.
      ['approval_policy', toml(approved ? 'on-request' : 'never')],
      // Codex reads a project's rules only when it trusts the project. This is for the run alone.
      [
        'projects',
        `{${[...new Set([how.cwd, realpathSync(how.cwd)])]
          .map((path) => `${toml(path)}={trust_level="trusted"}`)
          .join(',')}}`,
      ],
      ['sandbox_mode', toml(fullAccess ? 'danger-full-access' : 'workspace-write')],
      ['sandbox_workspace_write.network_access', 'true'],
      ['sandbox_workspace_write.writable_roots', toml([...writable, browsers])],
      ...(mcp
        ? [
            ['mcp_servers.stephook.command', toml(mcp.command)],
            ['mcp_servers.stephook.args', toml(mcp.args)],
            // Codex starts a server with a short list of variables. These are the run's own.
            [
              'mcp_servers.stephook.env',
              `{${Object.entries(mcp.env)
                .map(([name, value]) => `${name}=${toml(value)}`)
                .join(',')}}`,
            ],
            ['mcp_servers.stephook.default_tools_approval_mode', toml('approve')],
          ]
        : []),
    ].flatMap(([name, value]) => ['-c', `${name}=${value}`]);
    let said = prompt;
    let thread;
    while (said !== undefined) {
      let failure;
      const agent = start(
        'codex',
        [
          'exec',
          ...(thread ? ['resume'] : []),
          ...['--json', '--ignore-user-config', ...(approved ? [] : ['--ignore-rules'])],
          ...settings,
          ...(model ? ['--model', model] : []),
          ...(thread ? [thread] : []),
          said,
        ],
        {
          ...how,
          onEvent(event) {
            events.push(event);
            if (event.type === 'thread.started') thread = event.thread_id;
            if (event.type === 'turn.failed') failure = event.error?.message;
          },
        },
      );
      agent.stdin.end();
      const { code, err } = await agent.close;
      if (failure !== undefined || code !== 0)
        return failure ?? (err || `Codex ended with ${code}.`);
      said = reply();
    }
    return undefined;
  },
};

export const AGENTS = { claude, codex };

/** The agent's version, or an error that says how to get it. */
export function versionOf(name, env) {
  try {
    return execFileSync(AGENTS[name].command, ['--version'], { encoding: 'utf8', env }).trim();
  } catch {
    throw new Error(`${AGENTS[name].command} is not installed here, or does not start.`);
  }
}
