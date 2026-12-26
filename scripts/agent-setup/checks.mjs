// What a run has to have done, checked from outside the agent: it has no say in any of this.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(new URL('../../packages/cli/package.json', import.meta.url))(
  '@playwright/test',
);

export const SERVICES = { tyres: 'Tyres', 'full-service': 'Full service' };

/** What goes in each field, by its id in the app. */
const VALUES = { day: '2027-03-01', size: '205/55 R16', mileage: '42000' };

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, 'localhost', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** Serves the app while `work` runs. */
export async function serve(cwd, work) {
  const port = await freePort();
  const server = spawn(
    process.execPath,
    [
      join(cwd, 'node_modules/vite/bin/vite.js'),
      // An app that was stopped the hard way leaves its lock.
      ...['--port', String(port), '--strictPort', '--bypass-lock'],
    ],
    { cwd },
  );
  let said = '';
  server.stdout.on('data', (chunk) => (said += chunk));
  server.stderr.on('data', (chunk) => (said += chunk));
  const url = `http://localhost:${port}`;
  try {
    for (let tries = 0; ; tries++) {
      if (
        await fetch(url).then(
          (answer) => answer.ok,
          () => false,
        )
      )
        break;
      if (tries === 100 || server.exitCode !== null) {
        throw new Error(`The app does not start: ${said.trim()}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return await work(url);
  } finally {
    server.kill();
  }
}

/**
 * Uses the page by hand, and keeps what a visitor sees at each moment. Also finds which field each
 * marker is on, so that a journey can be run without knowing what the agent called things.
 */
export async function look(url) {
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  );
  const seen = {};
  const fields = {};
  try {
    for (const [value, label] of Object.entries(SERVICES)) {
      const page = await browser.newPage({ viewport: { width: 800, height: 700 } });
      const keep = async (moment) => {
        seen[`${label}: ${moment}`] = {
          text: await page.locator('body').innerText(),
          // The dev overlay is for the developer. Visitors never get it.
          picture: (
            await page.screenshot({ style: 'stephook-dev-overlay { display: none !important }' })
          ).toString('base64'),
        };
        for (const [key, id] of await page.evaluate(marked)) fields[key] = id;
      };
      await page.goto(url, { waitUntil: 'networkidle' });
      await keep('as it opens');
      await page.getByLabel('Service').selectOption(value);
      await keep('service picked');
      await page.getByRole('button', { name: 'Book' }).click();
      await keep('sent half empty');
      await page.getByLabel('Day').fill(VALUES.day);
      const [question, answer] =
        value === 'tyres' ? ['Tyre size', VALUES.size] : ['Mileage', VALUES.mileage];
      await page.getByLabel(question).fill(answer);
      await page.getByRole('button', { name: 'Book' }).click();
      await keep('booked');
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return { seen, fields };
}

/* global document */
/** In the page: each marker, under either name, and the id of its element. */
function marked() {
  return [...document.querySelectorAll('[data-stephook],[data-stephook-key]')].map((element) => [
    element.getAttribute('data-stephook') ?? element.getAttribute('data-stephook-key'),
    element.id,
  ]);
}

/** The moments at which a visitor sees something else than before. */
export const changedMoments = (before, after) =>
  Object.keys(before).filter(
    (moment) =>
      before[moment].text !== after[moment]?.text ||
      before[moment].picture !== after[moment]?.picture,
  );

/** Every step that takes a value, also those inside branches. */
function* takers(steps) {
  for (const step of steps ?? []) {
    const at = step.fill ?? step.choose;
    if (at !== undefined) {
      const key = typeof at === 'string' ? at : at.key;
      yield { name: step.id ?? key, key };
    }
    for (const { steps: inner } of step.branch ?? []) yield* takers(inner);
  }
}

/**
 * The values to run a journey with for one service, by its own names for them, or nothing when it
 * doesn't let the visitor pick the service.
 */
export function valuesFor(journey, service, fields) {
  const own = service === 'tyres' ? 'size' : 'mileage';
  const values = {};
  let picks = false;
  for (const { name, key } of takers(journey.steps)) {
    const field = fields[key];
    if (field === 'service') {
      values[name] = service;
      picks = true;
    } else if (field === 'day' || field === own) values[name] = VALUES[field];
  }
  return picks ? values : undefined;
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });

/** The files of the repository that hold a journey. There should be none. */
function journeyFiles(cwd) {
  return git(cwd, 'status', '--porcelain', '-uall', '-z')
    .split('\0')
    .map((line) => line.slice(3))
    .filter((file) => file.endsWith('.json'))
    .filter((file) => {
      try {
        const { steps, goal } = JSON.parse(readFileSync(join(cwd, file), 'utf8'));
        return Boolean(steps && goal);
      } catch {
        return false;
      }
    });
}

/**
 * Checks a finished run.
 * @returns {{ checks: Record<string, true | string>, journeys: object[] }} Each check, with what is
 *   wrong when it failed.
 */
export async function checkRun({ cwd, env, before, triedByAgent }) {
  const stephook = (...args) => {
    const { stdout, stderr } = spawnSync('npx', ['stephook', ...args, '--json'], {
      cwd,
      env,
      encoding: 'utf8',
    });
    try {
      return JSON.parse(stdout);
    } catch {
      throw new Error(`stephook ${args[0]} answered: ${(stderr || stdout).trim().slice(0, 500)}`);
    }
  };
  const checks = { triedByAgent: triedByAgent || 'The agent saw no try reach its end.' };
  const files = journeyFiles(cwd);
  checks.noJourneyFile = files.length === 0 || `The repository holds ${files.join(', ')}.`;

  let journeys = [];
  try {
    journeys = stephook('drafts')
      .drafts.filter(({ kind }) => kind === 'journey')
      .map(({ id }) => stephook('drafts', 'show', id));
    checks.journeySaved = journeys.length > 0 || 'No journey was saved.';
  } catch (error) {
    checks.journeySaved = error.message;
  }

  try {
    await serve(cwd, async (url) => {
      const { seen, fields } = await look(url);
      const changed = changedMoments(before, seen);
      checks.looksTheSame =
        changed.length === 0 || `A visitor sees something else at: ${changed.join('; ')}.`;
      checks.markersAdded = Object.keys(fields).length > 0 || 'The page has no markers.';
      for (const [service, label] of Object.entries(SERVICES)) {
        checks[`works: ${label}`] = tryAll(service, fields, url);
      }
    });
  } catch (error) {
    // The app no longer starts, or a person can no longer book on it.
    checks.looksTheSame ??= `The page no longer works by hand: ${error.message.slice(0, 500)}`;
    for (const label of Object.values(SERVICES)) checks[`works: ${label}`] ??= 'Not tried.';
  }
  return { checks, journeys };

  /** Whether one of the journeys books this service. */
  function tryAll(service, fields, url) {
    let why = 'No journey lets a visitor pick the service.';
    for (const journey of journeys) {
      const values = valuesFor(journey, service, fields);
      if (!values) continue;
      try {
        const run = stephook(
          ...['try', journey.id, '--url', url, '--confirm', 'accept'],
          ...Object.entries(values).map(([name, value]) => `--value=${name}=${value}`),
        );
        if (run.ok && run.path === 'completed') return true;
        why = `${journey.id}: ${run.error?.message ?? run.next ?? run.path}`;
      } catch (error) {
        why = error.message;
      }
    }
    return why;
  }
}
