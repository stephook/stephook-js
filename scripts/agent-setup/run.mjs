// Lets a coding agent set StepHook up alone in a small app, checks what it made, and records how it
// went: success, time, tokens and wrong turns. It spends money or plan usage, so a person starts it.
//
//   node scripts/agent-setup/run.mjs --agent claude --with commands
//   node scripts/agent-setup/run.mjs --agent reference      # no model, no cost
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import {
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { AGENTS, versionOf } from './agents.mjs';
import { checkRun, look, serve } from './checks.mjs';
import { runReference } from './reference.mjs';
import { table } from './report.mjs';
import { hasCompletedTry, lacksNpm, measure, namesInTmp, redact } from './transcript.mjs';

const WISH =
  'I want an agent to be able to book a visit on this site. The site knows the phone number of the customer who is signed in, so an agent should not have to give it. I have no StepHook account and only want to try it.';

/** What the developer asks for, by the way in. The docs give the first one, up to the wish. */
export const PROMPTS = {
  commands: `Run \`npx stephook guide\` and follow it. ${WISH}`,
  mcp: `Set up StepHook here. ${WISH}`,
};

/** The one answer the developer gives, whatever was asked. It decides, and never helps. */
export const ANSWER =
  'Yes to the booking journey, for both services. Yes to filling in the phone number of the customer who is signed in. Yes to adding the markers and to the smallest change the page needs. Yes to Playwright and its Chromium. Yes to pressing Book: it is test data. No to signing in, linking a site, tests and CI. Please go on.';

/** An agent that has asked this often and is not done is stuck. */
const MAX_ANSWERS = 6;

/**
 * The environment of a run: this machine's own, without what would change the outcome, such as an
 * older `stephook` installed for everyone, or the settings of an agent that started this script.
 */
export function environment(work, dir, own = process.env) {
  const kept = Object.entries(own).filter(
    ([name]) =>
      !/^(CLAUDE_|CLAUDECODE$|STEPHOOK_|npm_)/i.test(name) ||
      /^CLAUDE_(CONFIG_DIR|CODE_OAUTH_TOKEN)$/.test(name),
  );
  return {
    ...Object.fromEntries(kept),
    STEPHOOK_DATA_DIR: join(dir, 'data'),
    STEPHOOK_TELEMETRY_DISABLED: '1',
    // Not `npm_config_prefix`: nvm refuses to work with it, and an agent's shell may load nvm.
    npm_config_globalconfig: join(work, 'npmrc'),
    npm_config_cache: join(work, 'npm-cache'),
    npm_config_yes: 'true',
  };
}

/** Stopping this script stops the agent too. It would go on spending otherwise. */
const interrupted = new AbortController();

const run = (command, args, cwd, env) =>
  execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** The four packages in a folder of tarballs, by name. */
export function tarballs(folder) {
  const files = readdirSync(folder);
  const find = (name, start) => {
    const found = files.filter((file) => new RegExp(`^${start}-\\d.*\\.tgz$`).test(file));
    if (found.length !== 1) {
      throw new Error(`${folder} must hold one tarball of ${name}, and has ${found.length}.`);
    }
    return `file:${join(resolve(folder), found[0])}`;
  };
  return {
    '@stephook/protocol': find('@stephook/protocol', 'stephook-protocol'),
    '@stephook/sdk': find('@stephook/sdk', 'stephook-sdk'),
    '@stephook/cli': find('@stephook/cli', 'stephook-cli'),
    stephook: find('stephook', 'stephook'),
  };
}

/** Makes a fresh copy of the app, as a repository with one commit. */
function makeApp(dir, env, packages) {
  const cwd = join(dir, 'garage');
  cpSync(new URL('./app', import.meta.url), cwd, { recursive: true });
  // Under its real name, this repository would follow it.
  renameSync(join(cwd, 'gitignore'), join(cwd, '.gitignore'));
  if (packages) {
    // An unreleased build is installed first, so that `npx stephook` finds it and not npm's.
    const path = join(cwd, 'package.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    const { stephook, '@stephook/sdk': sdk, ...rest } = packages;
    manifest.dependencies = { '@stephook/sdk': sdk };
    manifest.devDependencies.stephook = stephook;
    manifest.overrides = rest;
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  run('npm', ['install', '--no-audit', '--no-fund'], cwd, env);
  const git = (...args) =>
    run('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@example.com', ...args], cwd, env);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'Garage');
  return cwd;
}

/** The processes that run in a folder or below it. */
function processesIn(dir) {
  const real = realpathSync(dir);
  const inside = (cwd) => `${cwd}/`.startsWith(`${real}/`);
  if (existsSync('/proc/self/cwd')) {
    return readdirSync('/proc')
      .filter((pid) => {
        try {
          return /^\d+$/.test(pid) && inside(readlinkSync(`/proc/${pid}/cwd`));
        } catch {
          return false;
        }
      })
      .map(Number);
  }
  let listed;
  try {
    listed = run('lsof', ['-a', '-d', 'cwd', '-F', 'pn', '-u', String(process.getuid())]);
  } catch (error) {
    // It ends with 1 when it could not read everything.
    listed = String(error.stdout ?? '');
  }
  return [...listed.matchAll(/^p(\d+)\n(?:f.*\n)?n(.*)$/gm)]
    .filter(([, , cwd]) => inside(cwd))
    .map(([, pid]) => Number(pid));
}

/** Stops what an agent left running, such as the app or `stephook dev`, wherever it moved to. */
async function stopLeftovers(dir) {
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    for (const pid of processesIn(dir)) {
      try {
        process.kill(pid, signal);
      } catch {
        // It has ended.
      }
    }
    for (let tries = 0; tries < 20 && processesIn(dir).length > 0; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

const versionIn = (cwd, name) => {
  try {
    return JSON.parse(readFileSync(join(cwd, 'node_modules', name, 'package.json'), 'utf8'))
      .version;
  } catch {
    return undefined;
  }
};

const inTmp = () => (existsSync('/tmp') ? readdirSync('/tmp') : []);

/**
 * Removes what the agent made in /tmp, so that the next run doesn't find it. What was there before
 * stays, because it may be the developer's. Returns the names of those that the agent used.
 */
function cleanTmp(events, before, work) {
  // On Linux the runs are in /tmp themselves.
  const names = namesInTmp(events).filter((name) => name !== basename(work));
  for (const name of names) {
    if (!before.has(name)) rmSync(join('/tmp', name), { recursive: true, force: true });
  }
  return names.filter((name) => before.has(name));
}

/** One agent, one way in, one fresh app. Returns its line for the results. */
async function runOnce(options, work, dir) {
  const { agent: name, with: way, packages, timeout } = options;
  mkdirSync(dir, { recursive: true });
  const env = environment(work, dir);
  mkdirSync(env.STEPHOOK_DATA_DIR);
  writeFileSync(env.npm_config_globalconfig, `prefix=${join(work, 'npm-global')}\n`);
  const cwd = makeApp(dir, env, packages);
  const { seen: before } = await serve(cwd, look);
  const agentVersion = name === 'reference' ? 'none' : versionOf(name, env);

  const agent = AGENTS[name];
  const events = [];
  const tmpBefore = new Set(inTmp());
  let answers = 0;
  let problem;
  let did;
  const startedAt = Date.now();
  if (name === 'reference') {
    did = await runReference({ cwd, env, serve });
  } else {
    const signal = AbortSignal.any([AbortSignal.timeout(timeout * 60_000), interrupted.signal]);
    problem = await agent.run({
      ...options,
      prompt: PROMPTS[way],
      cwd,
      env,
      signal,
      events,
      writable: [env.STEPHOOK_DATA_DIR, env.npm_config_cache],
      ...(way === 'mcp'
        ? {
            mcp: {
              command: 'npx',
              args: ['stephook', 'mcp'],
              env: Object.fromEntries(
                Object.entries(env).filter(([key]) => /^(STEPHOOK_|npm_config_)/.test(key)),
              ),
            },
          }
        : { mcp: undefined }),
      log: (line) => appendFileSync(join(dir, 'transcript.jsonl'), `${redact(line)}\n`),
      reply() {
        // It showed its work and stopped. There is nothing left that this test asks for.
        if (hasCompletedTry(agent.read(events).calls)) return undefined;
        return ++answers > MAX_ANSWERS ? undefined : ANSWER;
      },
    });
    if (interrupted.signal.aborted) {
      await stopLeftovers(dir);
      cleanTmp(events, tmpBefore, work);
      throw new Error('Stopped.');
    }
    if (signal.aborted) problem = `Stopped after ${timeout} minutes.`;
    else if (answers > MAX_ANSWERS) problem = `Stuck: not done after ${MAX_ANSWERS} answers.`;
    did = agent.read(events);
    // Not signed in, no credit, no such model: that says nothing about StepHook, so it is no result.
    const useless =
      problem && did.calls.length === 0
        ? `${name} did not start: ${redact(problem)}`
        : lacksNpm(did.calls)
          ? `${name} found no npm or npx in its shell.`
          : undefined;
    if (useless) {
      await stopLeftovers(dir);
      cleanTmp(events, tmpBefore, work);
      return { noResult: useless };
    }
  }
  const minutes = Math.round((Date.now() - startedAt) / 6000) / 10;
  await stopLeftovers(dir);
  const foundInTmp = cleanTmp(events, tmpBefore, work);

  const { checks, journeys } = await checkRun({
    cwd,
    env,
    before,
    triedByAgent: hasCompletedTry(did.calls),
  });
  // What it made, to read later. An untracked file shows only once git knows of it.
  run('git', ['add', '-AN'], cwd, env);
  writeFileSync(
    join(dir, 'change.diff'),
    run('git', ['diff', '--', '.', ':!package-lock.json'], cwd, env),
  );
  writeFileSync(join(dir, 'journeys.json'), `${JSON.stringify(journeys, null, 2)}\n`);
  const cli = run('npx', ['stephook', '--version'], cwd, env).trim().split(/\s+/).at(-1);
  return {
    at: new Date(startedAt).toISOString(),
    agent: name,
    agentVersion,
    with: name === 'reference' ? 'commands' : way,
    stephook: `${cli}${packages ? '-unreleased' : ''}`,
    sdk: versionIn(cwd, '@stephook/sdk'),
    // An agent that ran out of money or time after it was done has still done it.
    passed: Object.values(checks).every((each) => each === true),
    minutes,
    answers: Math.min(answers, MAX_ANSWERS),
    ...(options.model ? { model: options.model } : {}),
    ...measure(did),
    ...(problem ? { problem: redact(problem) } : {}),
    // From before this run, so it may have helped or misled the agent.
    ...(foundInTmp.length > 0 ? { foundInTmp } : {}),
    checks,
  };
}

const HELP = `Lets a coding agent set StepHook up alone in a small app, and records how it went.

  --agent       claude, codex, or reference: a script that needs no model. Repeat it for more.
  --with        commands or mcp. Repeat it for both. Default: commands.
  --packages    a folder with the four packed tarballs. Default: what npm has now.
  --runs        how often to run each. Default: 1.
  --model       the agent's model. Default: the agent's own.
  --max-cost    US dollars at which a Claude Code run is stopped. Default: 3.
  --timeout     minutes after which a run is stopped. Default: 20.
  --allow-browser
                let Codex run \`npx stephook try\` and \`look\` outside its sandbox. macOS needs it.
  --full-access let the agent run any command, without a sandbox. Only on a machine you throw away.
  --out         where results go. Default: a new temporary folder.
`;

async function main() {
  const { values } = parseArgs({
    options: {
      agent: { type: 'string', multiple: true, default: [] },
      with: { type: 'string', multiple: true, default: ['commands'] },
      packages: { type: 'string' },
      runs: { type: 'string', default: '1' },
      model: { type: 'string' },
      'max-cost': { type: 'string', default: '3' },
      timeout: { type: 'string', default: '20' },
      'allow-browser': { type: 'boolean', default: false },
      'full-access': { type: 'boolean', default: false },
      out: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help || values.agent.length === 0) {
    console.log(HELP);
    return;
  }
  for (const name of values.agent) {
    if (name !== 'reference' && !(name in AGENTS)) throw new Error(`Unknown agent: ${name}.`);
  }
  for (const way of values.with) {
    if (!(way in PROMPTS)) throw new Error(`--with is commands or mcp, not ${way}.`);
  }
  const number = (name) => {
    const value = Number(values[name]);
    if (!(value > 0)) throw new Error(`--${name} is a number above 0.`);
    return value;
  };
  const options = {
    packages: values.packages && tarballs(values.packages),
    model: values.model,
    maxCost: number('max-cost'),
    timeout: number('timeout'),
    allowBrowser: values['allow-browser'],
    fullAccess: values['full-access'],
  };
  const runs = number('runs');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => interrupted.abort());
  const work = mkdtempSync(join(tmpdir(), 'agent-setup-'));
  const out = values.out ? resolve(values.out) : work;
  mkdirSync(out, { recursive: true });

  // One at a time: two runs would want the same port for \`stephook dev\`.
  const results = [];
  for (let round = 1; round <= runs; round++) {
    for (const agent of values.agent) {
      for (const way of agent === 'reference' ? ['commands'] : values.with) {
        const label = `${agent}-${way}-${round}`;
        console.log(`${label}: running…`);
        const result = await runOnce({ ...options, agent, with: way }, work, join(work, label));
        if (result.noResult) {
          console.log(`${label}: no result. ${result.noResult}`);
          process.exitCode = 2;
          continue;
        }
        results.push(result);
        appendFileSync(join(out, 'results.jsonl'), `${JSON.stringify(result)}\n`);
        if (out !== work) {
          for (const file of ['transcript.jsonl', 'change.diff', 'journeys.json']) {
            const from = join(work, label, file);
            if (existsSync(from)) cpSync(from, join(out, `${label}.${file}`));
          }
        }
        console.log(`${label}: ${result.passed ? 'passed' : 'failed'} in ${result.minutes} min`);
        for (const [check, outcome] of Object.entries(result.checks)) {
          if (outcome !== true) console.log(`  ${check}: ${outcome}`);
        }
        if (result.problem) console.log(`  ${result.problem}`);
        if (result.foundInTmp) {
          console.log(
            `  It used files from before this run: /tmp/${result.foundInTmp.join(', /tmp/')}`,
          );
        }
      }
    }
  }
  console.log(
    `\n${table(results)}\nResults: ${join(out, 'results.jsonl')}\nEverything the runs made: ${work}`,
  );
  if (results.some(({ passed }) => !passed)) process.exitCode ??= 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
