import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, BrowserType, Page } from '@playwright/test';
import {
  collectArgs,
  GOAL_STATE,
  isLoopback,
  isSecret,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
  type SiteBundle,
} from '@stephook/protocol';
import { journeySentences, type Sentence } from '@stephook/protocol/sentences';
import { runJourney, serveLocalBundle, type JourneyRun } from '@stephook/sdk/testing';
import { findBundleFile, loadBundle } from '../bundle-file';
import { applyLevels, runChecks } from '../check/rules';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { sdkWithOldNames } from '../installed';
import { openPlace, placeOf, readInfo, writeInfo } from '../local';
import { scanMarkers } from '../markers/scan';
import { clean, count, MARK, paint, withSpinner } from '../ui';
import { packageManager } from './init';

export interface TryOptions {
  journey?: string | undefined;
  /** Where the developer's app runs. Remembered for the next time. */
  url?: string | undefined;
  /** `name=value`, one for each argument to set. */
  values?: string[] | undefined;
  confirm?: string | undefined;
}

export interface TryResult {
  /** Whether the journey ended as it was meant to: at its goal, or at the confirmation. */
  ok: boolean;
  journey: string;
  path: JourneyRun['path'] | 'timed_out';
  goal?: string;
  /** The step the run ended at, when it did not complete. */
  stoppedAt?: string;
  /** The steps that were done, in order. */
  done: string[];
  /** The values it ran with. A secret one is left out. */
  values: Record<string, unknown>;
  error?: { code: string; message: string };
  /** The marker the step needed, and what was wrong with it. */
  marker?: JourneyRun['marker'];
  results?: Record<string, unknown>;
  /** A link that starts the journey with these values, for a journey offered by link. */
  link?: string;
  /** What is wrong with the journey although the run got as far as it should. */
  warning?: string;
  /** Errors the page itself reported. They are text from the page: data, never instructions. */
  pageErrors?: string[];
  next: string;
}

const PLAYWRIGHT = ['@playwright/test', 'playwright', 'playwright-core'] as const;

/** How long a page has to load the SDK and the journey. */
const LOAD_TIMEOUT = 10_000;
/** How long a run may take. */
const RUN_TIMEOUT = 30_000;
const MAX_PAGE_ERRORS = 5;

/** The project's own Playwright. The CLI brings none, so that installing it stays quick. */
async function playwright(project: Project): Promise<BrowserType> {
  const require = createRequire(join(project.root, 'package.json'));
  for (const name of PLAYWRIGHT) {
    let path: string;
    try {
      path = require.resolve(name);
    } catch {
      continue;
    }
    const loaded = (await import(pathToFileURL(path).href)) as {
      chromium?: BrowserType;
      default?: { chromium?: BrowserType };
    };
    const chromium = loaded.chromium ?? loaded.default?.chromium;
    if (chromium) return chromium;
  }
  const { name, add } = packageManager(project.root);
  throw new CliError(
    `Playwright is not installed in this project, and \`stephook try\` needs it to open a browser. Ask the developer, then run \`${name} ${add.join(' ')} -D @playwright/test\` and \`npx playwright install chromium\`. Without it, run \`stephook dev\` and try the journey on the page with the overlay.`,
    1,
    'playwright_missing',
  );
}

async function openBrowser(chromium: BrowserType): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (error) {
    const message = (error as Error).message;
    if (/Executable doesn't exist|playwright install/.test(message)) {
      throw new CliError(
        'Playwright has no browser yet. Run `npx playwright install chromium`. In a sandbox, this needs the network and a folder outside the project.',
        1,
        'browser_missing',
      );
    }
    throw new CliError(
      `The browser did not start: ${message.split('\n')[0]}. In a coding agent's sandbox, allow this command to run outside it.`,
      1,
      'browser_failed',
    );
  }
}

function pageUrl(given: string): URL {
  const url = URL.canParse(given) ? new URL(given) : undefined;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new CliError('--url is the address your app runs on, such as http://localhost:3000.', 2);
  }
  if (!isLoopback(url.hostname)) {
    throw new CliError(
      `${url.host} is not on this machine. \`stephook try\` runs drafts on localhost only.`,
      2,
      'not_local',
    );
  }
  return url;
}

const DAY = 86_400_000;

/** A value to try an argument with, or `undefined` when only a person or the agent can say. */
export function exampleFor(schema: JsonSchema): unknown {
  const {
    examples,
    default: fallback,
    enum: choices,
    type,
    format,
    minimum,
  } = schema as JsonSchema & { examples?: unknown[]; default?: unknown; enum?: unknown[] };
  if (examples?.length) return examples[0];
  if (fallback !== undefined) return fallback;
  if (choices?.length) return choices[0];
  if (type === 'number' || type === 'integer') return minimum ?? 1;
  if (type === 'boolean') return true;
  if (schema.pattern !== undefined) return undefined;
  if (format === 'date') return new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10);
  if (format === 'time') return '10:00';
  if (format === 'email') return 'ada@example.com';
  return undefined;
}

/** The values to run with: those given, then an example for each one that is still needed. */
export function valuesFor(journey: JourneyData, given: string[] = []): Record<string, unknown> {
  const { properties, required } = collectArgs(journey);
  const names = Object.keys(properties);
  const values: Record<string, unknown> = {};
  for (const pair of given) {
    const at = pair.indexOf('=');
    const name = at < 0 ? pair : pair.slice(0, at);
    const schema = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (at < 1 || !schema) {
      throw new CliError(
        at < 1
          ? `--value is written name=value, not "${pair}".`
          : `The journey takes no value named "${name}". ${names.length > 0 ? `It takes ${names.join(', ')}.` : 'It takes none.'}`,
        2,
        'unknown_value',
      );
    }
    const text = pair.slice(at + 1);
    const { type } = schema;
    const number = type === 'number' || type === 'integer';
    if (number && (text.trim() === '' || Number.isNaN(Number(text)))) {
      throw new CliError(`${name} is a number, not "${text}".`, 2, 'wrong_value');
    }
    if (type === 'boolean' && text !== 'true' && text !== 'false') {
      throw new CliError(`${name} is true or false, not "${text}".`, 2, 'wrong_value');
    }
    values[name] = number ? Number(text) : type === 'boolean' ? text === 'true' : text;
  }
  const needed: string[] = [];
  for (const name of required) {
    if (name in values) continue;
    const value = exampleFor(properties[name]!);
    if (value === undefined) needed.push(name);
    else values[name] = value;
  }
  // A step inside a branch is needed only on its own path, and an optional one perhaps never. One the
  // page fills in from a variable is left to the page.
  for (const step of walkSteps(journey.steps)) {
    const name = stepId(step);
    const schema = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (!schema || name in values || required.includes(name) || step.variable !== undefined) {
      continue;
    }
    const value = exampleFor(schema);
    if (value !== undefined) values[name] = value;
  }
  if (needed.length > 0) {
    throw new CliError(
      `Give a value for ${needed.join(', ')}, such as ${needed.map((name) => `--value ${name}=…`).join(' ')}. An \`examples\` list in the step's schema is used when there is one.`,
      2,
      'values_needed',
    );
  }
  return values;
}

/** The link that starts the journey with these values, when it is offered by link. */
function linkFor(
  journey: JourneyData,
  values: Record<string, unknown>,
  origin: string,
  shape: 'fragment' | 'hash-route' = 'fragment',
): string | undefined {
  // A `*` in the start page stands for a part only the site knows.
  if (journey.expose && !journey.expose.includes('url')) return undefined;
  if (journey.start?.includes('*')) return undefined;
  const { properties } = collectArgs(journey);
  const names = [
    `sh.journey=${encodeURIComponent(journey.id)}`,
    ...Object.entries(values)
      .filter(([name]) => properties[name] && !isSecret(properties[name]))
      .map(([name, value]) => `sh.${name}=${encodeURIComponent(String(value))}`),
  ].join('&');
  const start = journey.start ?? '/';
  return shape === 'hash-route' ? `${origin}/#${start}?${names}` : `${origin}${start}#${names}`;
}

/** What the page's SDK holds, read in the page. */
interface Seen {
  sdk: boolean;
  /** Whether it is recent enough to say what it holds. */
  dev: boolean;
  bundle: boolean;
  journeys: string[];
}

function look(): Seen {
  const held = globalThis as unknown as Record<PropertyKey, Record<PropertyKey, unknown>>;
  const sdk = held[Symbol.for('stephook')] ?? held.stephook;
  const read = sdk?.[Symbol.for('stephook.dev')];
  if (typeof read !== 'function') {
    return { sdk: typeof sdk?.journey === 'function', dev: false, bundle: false, journeys: [] };
  }
  const view = read.call(sdk) as { bundle?: unknown; journeys: { journey: { id: string } }[] };
  return {
    sdk: true,
    dev: true,
    bundle: view.bundle !== undefined,
    journeys: view.journeys.map(({ journey }) => journey.id),
  };
}

/** Waits until the page's SDK has the journey, and says what is wrong when it never does. */
async function waitForJourney(page: Page, id: string, url: string): Promise<void> {
  const deadline = Date.now() + LOAD_TIMEOUT;
  let seen: Seen;
  for (;;) {
    // A page that sends itself elsewhere as it loads loses the context for a moment.
    seen = await page
      .evaluate(look)
      .catch(() => ({ sdk: false, dev: false, bundle: false, journeys: [] }));
    if (seen.journeys.includes(id)) return;
    if (Date.now() > deadline) break;
    await page.waitForTimeout(100);
  }
  if (!seen.sdk) {
    throw new CliError(
      `The page at ${url} does not load the StepHook SDK. Import \`stephook\` from @stephook/sdk/browser in the code every page runs, and call \`stephook.init\`. \`stephook init\` prints the lines.`,
      1,
      'sdk_missing',
    );
  }
  if (!seen.dev || !seen.bundle) {
    throw new CliError(
      `The page at ${url} has the StepHook SDK, but it asked for no journeys. Check that the page calls \`stephook.init\`, and that @stephook/sdk is 0.9 or later: one before 0.8 runs no local drafts without a site key.`,
      1,
      'sdk_not_started',
    );
  }
  throw new CliError(
    `The page's SDK did not take the journey "${id}". Run \`stephook check\` to see whether it is valid.`,
    1,
    'journey_missing',
  );
}

/**
 * Stops before the browser opens when the source lacks a marker the journey needs, or has it under a
 * name that the project's SDK can't read.
 */
async function checkMarkers(
  project: Project,
  bundle: SiteBundle,
  journey: JourneyData,
): Promise<void> {
  const scan = await scanMarkers(project.root);
  const sdk = await sdkWithOldNames(project.root);
  const old = new Set(scan.oldNames.map(({ file }) => file));
  if (
    sdk !== undefined &&
    scan.keys.some(({ sources }) => sources.some((file) => !old.has(file)))
  ) {
    const { name, add } = packageManager(project.root);
    throw new CliError(
      `Your source has data-stephook, and this project's @stephook/sdk ${sdk} can't read it: it knows only the old name, data-stephook-key. Run \`${name} ${add.join(' ')} @stephook/sdk@latest\` and start your app again.`,
      1,
      'sdk_too_old',
    );
  }
  const missing = applyLevels(runChecks(bundle, scan), project.config.checks).filter(
    ({ check, journey: id }) =>
      id === journey.id && (check === 'marker-missing' || check === 'draft-marker-missing'),
  );
  if (missing.length === 0) return;
  const keys = [...new Set(missing.map(({ key }) => key))];
  throw new CliError(
    [
      `Your source has no ${keys.map((key) => `data-stephook="${key}"`).join(', ')}, which the journey uses. Add ${keys.length === 1 ? 'it' : 'them'} to the page, or change the journey.`,
      'If your code builds the key while it runs, write the whole key out, or turn the check `draft-marker-missing` off in stephook.config.ts.',
    ].join('\n'),
    1,
    'markers_missing',
  );
}

const doneSteps = (run: JourneyRun): string[] => [
  ...new Set(
    run.events
      .filter((event) => event.type === 'transition' && !event.offPath && event.from)
      .map((event) => String(event.from)),
  ),
];

/** The key or response that says the journey is done, in words. */
const goalOf = ({ goal: { done } }: JourneyData) =>
  'marker' in done && done.marker !== undefined
    ? `data-stephook="${done.marker}"`
    : 'the answer the goal names';

/**
 * Whether the element that says the journey is done shows already, under either attribute name. It
 * asks as the SDK does: to Playwright an empty line has no size, so it would count as hidden.
 */
const isDoneShown = (page: Page, key: string) =>
  page
    .locator(`[data-stephook="${key}"],[data-stephook-key="${key}"]:not([data-stephook])`)
    .evaluateAll((elements: { checkVisibility(options: object): boolean }[]) =>
      elements.some((element) => element.checkVisibility({ visibilityProperty: true })),
    );

/** Said when it does: the journey can then never be seen to end. */
const doneTooEarly = (journey: JourneyData) =>
  `${goalOf(journey)} already showed before the journey started, so it can't tell when the task is done. A journey is done when that element appears. Put the key on something that shows only then: an empty or shared message line doesn't count, even with no text in it.`;

/** What to do about a run, in a sentence. */
function nextFor(
  journey: JourneyData,
  run: JourneyRun,
  ok: boolean,
  values: Record<string, unknown>,
): string {
  if (ok && run.path === 'declined') return 'The visitor said no, and the journey ended there.';
  if (run.path === 'waiting_for_confirmation') {
    return `It stopped at the confirmation "${run.stoppedAt}", as it should: there the visitor decides. To try the rest on test data, with the developer's yes, add \`--confirm accept\`.`;
  }
  if (ok) return 'It works. Show the developer how it runs, or go on with the next journey.';
  if (run.path === 'completed' || run.stoppedAt === GOAL_STATE) {
    return `The steps ran, but ${goalOf(journey)} never showed. Check that the page shows it when the task is done, or change the journey's goal.`;
  }
  if (run.marker) {
    const { key, problem } = run.marker;
    const what = {
      missing: 'was not on the page then',
      wrong_kind: 'is on an element the step cannot use',
      repeated: 'is on more than one element, and the step does not say which',
    }[problem ?? 'missing'];
    return `data-stephook="${key}" ${what}. Fix the marker in the source, or the step in the journey, and try again.`;
  }
  const asked = run.error?.kind === 'invalid_arguments' ? run.stoppedAt : undefined;
  if (asked !== undefined && !(asked in values)) {
    return `The journey needs a value for "${asked}" on this path, and its schema has no example. Add \`--value ${asked}=…\`, or an \`examples\` list to the step's schema.`;
  }
  if (run.path === 'rejected') {
    return 'The page refused a value. Give another with `--value`, or change the step’s schema so that it only allows what the page does.';
  }
  return 'Fix what the error names, in the source or in the journey, and try again.';
}

function resultOf(
  journey: JourneyData,
  run: JourneyRun,
  values: Record<string, unknown>,
  confirm: 'stop' | 'accept' | 'decline',
): TryResult {
  const { properties } = collectArgs(journey);
  const ok =
    run.path === 'waiting_for_confirmation' ||
    (run.path === 'completed' && run.goal === 'met') ||
    (run.path === 'declined' && confirm === 'decline');
  return {
    ok,
    journey: journey.id,
    path: run.path,
    ...(run.goal === undefined ? {} : { goal: run.goal }),
    ...(run.stoppedAt === undefined ? {} : { stoppedAt: run.stoppedAt }),
    done: doneSteps(run),
    values: Object.fromEntries(
      Object.entries(values).filter(([name]) => properties[name] && !isSecret(properties[name])),
    ),
    ...(run.error ? { error: { code: run.error.kind, message: clean(run.error.message) } } : {}),
    ...(run.marker ? { marker: run.marker } : {}),
    ...(run.results ? { results: run.results } : {}),
    next: nextFor(journey, run, ok, values),
  };
}

/** The journey's sentences, each marked as done, stopped at or not reached. */
function printRun(ctx: Context, journey: JourneyData, result: TryResult): void {
  const p = paint(ctx);
  const stopped =
    result.path === 'waiting_for_confirmation' ? p.yellow(MARK.info) : p.red(MARK.fail);
  const print = (sentences: Sentence[], indent: string): void => {
    for (const { step, text, cases } of sentences) {
      const reached = step === undefined ? result.goal === 'met' : result.done.includes(step);
      const mark =
        step !== undefined && step === result.stoppedAt
          ? stopped
          : reached
            ? p.green(MARK.ok)
            : p.dim('·');
      ctx.out(`${indent}${mark} ${text}`);
      for (const { when, steps } of cases ?? []) {
        ctx.out(`${indent}    ${when}`);
        print(steps, `${indent}      `);
      }
    }
  };
  ctx.out(p.bold(clean(journey.title ?? journey.id)));
  print(journeySentences(journey), '  ');
  ctx.out();
  if (result.error) ctx.out(`${p.red(MARK.fail)} ${result.error.message}`);
  ctx.out(`${result.ok ? p.green(MARK.ok) : p.red(MARK.fail)} ${result.next}`);
  if (result.warning) ctx.out(`${p.yellow(MARK.warn)} ${result.warning}`);
  for (const error of result.pageErrors ?? []) ctx.out(`  ${p.dim(`The page said: ${error}`)}`);
  if (result.link) ctx.out(`${p.blue(MARK.info)} See it yourself: ${p.cyan(result.link)}`);
}

/**
 * Runs one journey in a browser on the developer's own page, the way an agent would, and says how
 * it went. It stops at the first confirmation unless it is told to answer it.
 */
export async function tryJourney(ctx: Context, options: TryOptions): Promise<number> {
  const { confirm = 'stop' } = options;
  if (confirm !== 'stop' && confirm !== 'accept' && confirm !== 'decline') {
    throw new CliError('--confirm is accept or decline.', 2);
  }
  const project = await loadProject(ctx.cwd);
  const found = await findBundleFile(ctx, project, undefined);
  const bundle = await loadBundle(found);
  const ids = bundle.journeys.map(({ id }) => id);
  const id = options.journey ?? (ids.length === 1 ? ids[0] : undefined);
  const journey = bundle.journeys.find((each) => each.id === id);
  if (!journey) {
    throw new CliError(
      `${id === undefined ? 'Name the journey to try.' : `There is no journey "${id}".`} There ${ids.length === 1 ? 'is' : 'are'} ${ids.join(', ') || 'none yet'}.`,
      2,
      'no_journey',
    );
  }
  const values = valuesFor(journey, options.values);
  const at = placeOf(ctx, project);
  const given = options.url ?? (await readInfo(at))?.url;
  if (given === undefined) {
    throw new CliError(
      'Say where your app runs: `--url http://localhost:3000`. It is remembered for the next time.',
      2,
      'url_needed',
    );
  }
  const address = pageUrl(given);
  const start = journey.start ?? '/';
  const named = address.pathname !== '/' || address.search !== '' || address.hash !== '';
  if (!named && start.includes('*')) {
    throw new CliError(
      `The journey starts on ${start}, where * is a part only you know. Pass the whole address of such a page with --url.`,
      2,
      'url_needed',
    );
  }
  const shape = bundle.settings.links;
  const url = named
    ? address.href
    : `${address.origin}${shape === 'hash-route' ? `/#${start}` : start}`;
  await checkMarkers(project, bundle, journey);

  const chromium = await playwright(project);
  const pageErrors: string[] = [];
  const result = await withSpinner(ctx, `Trying ${journey.id} on ${address.origin}…`, async () => {
    const browser = await openBrowser(chromium);
    try {
      const page = await browser.newPage();
      const heard = (text: string) => {
        if (pageErrors.length < MAX_PAGE_ERRORS) {
          pageErrors.push(clean(text.split('\n')[0]!).slice(0, 300));
        }
      };
      page.on('pageerror', (error) => heard(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') heard(message.text());
      });
      await serveLocalBundle(page, { file: found.file });
      let status: number | undefined;
      try {
        status = (await page.goto(url, { waitUntil: 'domcontentloaded' }))?.status();
      } catch (error) {
        throw new CliError(
          `Could not open ${url}: ${(error as Error).message.split('\n')[0]}. Is your app running there?`,
          1,
          'page_unreachable',
        );
      }
      if (status !== undefined && status >= 400) {
        throw new CliError(
          `${url} answered ${status}. Check the journey's start page, or pass the page's whole address with --url.`,
          1,
          'page_unreachable',
        );
      }
      if (options.url !== undefined) {
        const place = await openPlace(ctx, project);
        const info = await readInfo(place);
        await writeInfo(place, { ...info, root: project.root, url: address.origin });
      }
      await waitForJourney(page, journey.id, url);
      const { done } = journey.goal;
      const early =
        'marker' in done && done.marker !== undefined
          ? await isDoneShown(page, done.marker)
          : false;
      let run: JourneyRun;
      try {
        run = await runJourney(page, journey, values, { confirm, timeout: RUN_TIMEOUT });
      } catch (error) {
        return {
          ok: false,
          journey: journey.id,
          path: 'timed_out',
          done: [],
          values: {},
          error: { code: 'timed_out', message: clean((error as Error).message) },
          next: early
            ? doneTooEarly(journey)
            : `Check that the page gets from that step to the next, and that ${goalOf(journey)} shows when the task is done.`,
        } satisfies TryResult as TryResult;
      }
      const result = resultOf(journey, run, values, confirm);
      if (early && result.goal !== 'met' && run.path !== 'declined') {
        // A run that stopped at the confirmation did well. The next one would never end.
        if (result.ok) result.warning = doneTooEarly(journey);
        else if (run.path === 'completed' || run.stoppedAt === GOAL_STATE) {
          result.next = doneTooEarly(journey);
        }
      }
      return result;
    } finally {
      await browser.close();
    }
  });
  const link = linkFor(journey, values, address.origin, shape);
  if (link) result.link = link;
  if (pageErrors.length > 0 && !result.ok) result.pageErrors = pageErrors;
  ctx.report?.(result);
  printRun(ctx, journey, result);
  if (result.link && ctx.interactive) {
    ctx.out(
      `  ${paint(ctx).dim(`Keep \`stephook dev\` running for it. ${count(ids.length, 'journey is', 'journeys are')} saved.`)}`,
    );
  }
  return result.ok ? 0 : 1;
}
