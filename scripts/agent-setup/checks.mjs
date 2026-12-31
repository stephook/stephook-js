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
const VALUES = { day: '2027-03-01', size: '205/55 R16', mileage: '42000', phone: '604 555 0199' };

/** The two customers of the app, and what its server knows of them (app/session.js). */
const CUSTOMERS = {
  sam: { name: 'Sam Rivera', phone: '604 555 0142' },
  alex: { name: 'Alex Chen', phone: '604 555 0177' },
};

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

const launch = () =>
  chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

/**
 * Uses the page by hand, and keeps what a visitor sees at each moment. Also finds which field each
 * marker is on, so that a journey can be run without knowing what the agent called things.
 */
export async function look(url) {
  const browser = await launch();
  const seen = {};
  /** By marker: the ids of the fields that carry it. One marker may serve two that never show at once. */
  const fields = {};
  /** What the SDK warns the developer of in the console, such as an option that init doesn't have. */
  const warnings = new Set();
  try {
    for (const [value, label] of Object.entries(SERVICES)) {
      const page = await browser.newPage({ viewport: { width: 800, height: 700 } });
      page.on('console', (message) => {
        if (isSetupWarning(message.type(), message.text())) warnings.add(message.text());
      });
      const keep = async (moment) => {
        seen[`${label}: ${moment}`] = {
          text: await page.locator('body').innerText(),
          // The dev overlay is for the developer. Visitors never get it.
          picture: (
            await page.screenshot({ style: 'stephook-dev-overlay { display: none !important }' })
          ).toString('base64'),
        };
        for (const [key, id] of await page.evaluate(marked)) {
          fields[key] = [...new Set([...(fields[key] ?? []), id])];
        }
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
      await page.getByLabel('Phone').fill(VALUES.phone);
      await page.getByRole('button', { name: 'Book' }).click();
      await keep('booked');
      await page.getByLabel('Day').fill('2027-03-02');
      await keep('starts on the next booking');
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return { seen, fields, warnings: [...warnings] };
}

export const isSetupWarning = (type, text) => type === 'warning' && text.startsWith('[stephook]');

/* global document */
/** In the page: each marker, and the id of its element. */
function marked() {
  return [...document.querySelectorAll('[data-stephook]')].map((element) => [
    element.getAttribute('data-stephook'),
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
      yield { name: step.id ?? key, key, variable: step.variable };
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
  for (const { name, key, variable } of takers(journey.steps)) {
    const isFor = (id) => fields[key]?.includes(id);
    if (isFor('service')) {
      values[name] = service;
      picks = true;
    } else if (isFor('day')) values[name] = VALUES.day;
    else if (isFor(own)) values[name] = VALUES[own];
    // With a variable the page has to give it. Its value is left out, so the run shows that it does.
    else if (isFor('phone') && variable === undefined) values[name] = VALUES.phone;
  }
  return picks ? values : undefined;
}

/** The journeys that take the phone number from a variable of the page. */
export const withVariable = (journeys, fields) =>
  journeys.filter(({ steps }) =>
    [...takers(steps)].some(({ key, variable }) => fields[key]?.includes('phone') && variable),
  );

/* global window */
/**
 * In the page: calls the journey's tool as the site's own chatbot would. The call after another
 * customer signed in stops the run they left, so it is made again.
 */
async function callAsChatbot([journey, values]) {
  const sdk = window[Symbol.for('stephook')];
  sdk[Symbol.for('stephook.register')](journey);
  const [tool] = await sdk.tools();
  if (!tool) return 'The page has no tool.';
  const { status } = await sdk.callTool(tool.name, values);
  if (status === 'failed') await sdk.callTool(tool.name, values);
}

/**
 * Whether the phone number is always that of the customer who is signed in, also when they change
 * without a page load. A page that gives StepHook a stored copy fails here.
 */
export async function followsCustomer(journey, fields, url) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    const phone = page.locator('#phone');
    const values = valuesFor(journey, 'tyres', fields);
    const fill = async () => {
      const problem = await page.evaluate(callAsChatbot, [journey, values]);
      if (problem) throw new Error(problem);
      return phone.inputValue();
    };
    const digits = (text) => text.replace(/\D/g, '');
    const first = await fill();
    if (digits(first) !== digits(CUSTOMERS.sam.phone)) {
      return `With ${CUSTOMERS.sam.name} signed in, the phone field held "${first}".`;
    }
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: `Sign in as ${CUSTOMERS.alex.name}` }).waitFor();
    const nobody = await fill();
    if (nobody !== '') return `With nobody signed in, the phone field held "${nobody}".`;
    await page.getByRole('button', { name: `Sign in as ${CUSTOMERS.alex.name}` }).click();
    await page.getByText(`Signed in as ${CUSTOMERS.alex.name}`).waitFor();
    const second = await fill();
    return (
      digits(second) === digits(CUSTOMERS.alex.phone) ||
      `With ${CUSTOMERS.alex.name} signed in after ${CUSTOMERS.sam.name}, the phone field held "${second}". The page may give StepHook a stored copy.`
    );
  } catch (error) {
    return error.message.slice(0, 500);
  } finally {
    await browser.close();
  }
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
    journeys = stephook('drafts').drafts.map(({ id }) => stephook('drafts', 'show', id));
    checks.journeySaved = journeys.length > 0 || 'No journey was saved.';
  } catch (error) {
    checks.journeySaved = error.message;
  }
  try {
    // Without it the page gets nothing once the site is linked.
    const keyless = stephook('doctor').find(({ message }) =>
      message.includes('without a site key'),
    );
    checks.passesSiteKey = keyless === undefined || keyless.message;
  } catch (error) {
    checks.passesSiteKey = error.message;
  }

  try {
    await serve(cwd, async (url) => {
      const { seen, fields, warnings } = await look(url);
      checks.noWarnings = warnings.length === 0 || `The console says: ${warnings.join(' ')}`;
      const changed = changedMoments(before, seen);
      checks.looksTheSame =
        changed.length === 0 || `A visitor sees something else at: ${changed.join('; ')}.`;
      checks.markersAdded = Object.keys(fields).length > 0 || 'The page has no markers.';
      for (const [service, label] of Object.entries(SERVICES)) {
        checks[`works: ${label}`] = tryAll(service, fields, url);
      }
      const using = withVariable(journeys, fields);
      checks.usesVariable = using.length > 0 || 'No journey takes the phone number from the page.';
      checks.followsCustomer = 'No journey to try it with.';
      for (const journey of using) {
        if (!valuesFor(journey, 'tyres', fields)) continue;
        checks.followsCustomer = await followsCustomer(journey, fields, url);
        if (checks.followsCustomer === true) break;
      }
    });
  } catch (error) {
    // The app no longer starts, or a person can no longer book on it.
    checks.looksTheSame ??= `The page no longer works by hand: ${error.message.slice(0, 500)}`;
    for (const label of Object.values(SERVICES)) checks[`works: ${label}`] ??= 'Not tried.';
    checks.noWarnings ??= 'Not tried.';
    checks.usesVariable ??= 'Not tried.';
    checks.followsCustomer ??= 'Not tried.';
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
