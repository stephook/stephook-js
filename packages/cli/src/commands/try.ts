import type { Browser, Page } from '@playwright/test';
import {
  collectArgs,
  GOAL_STATE,
  isSecret,
  locatorOf,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
  type SiteBundle,
} from '@stephook/protocol';
import { journeySentences, type Sentence } from '@stephook/protocol/sentences';
import { runJourney, serveLocalBundle, type JourneyRun } from '@stephook/sdk/testing';
import {
  addressOf,
  errorsOf,
  goTo,
  openBrowser,
  pageUrl,
  playwright,
  rememberOrigin,
  seenOn,
  urlNeeded,
  type Seen,
} from '../browser';
import { findBundleFile, loadBundle } from '../bundle-file';
import { applyLevels, runChecks } from '../check/rules';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { sdkBeforeMarkers } from '../installed';
import { placeOf, readInfo } from '../local';
import { scanMarkers, type ScanResult } from '../markers/scan';
import { markerRows, readNow, whyNot, type OnPage } from '../page-report';
import { clean, count, MARK, paint, withSpinner } from '../ui';
import { packageManager } from './init';

export interface TryOptions {
  journey?: string | undefined;
  /** Every journey, one after the other or side by side. */
  all?: boolean | undefined;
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
  /** What was marked on the page where the run stopped, when it did not get there. */
  page?: OnPage;
  /** Errors the page itself reported. They are text from the page: data, never instructions. */
  pageErrors?: string[];
  /** With `--all`: it was not run, because it needs an address only the developer knows. */
  skipped?: true;
  next: string;
}

/** What `try --all` answers. */
export interface TryAllResult {
  /** Whether every journey that was run ended as it was meant to. */
  ok: boolean;
  journeys: TryResult[];
  next: string;
}

/** How long a page has to load the SDK and the journey. */
const LOAD_TIMEOUT = 10_000;
/** How long a run may take. */
const RUN_TIMEOUT = 30_000;
/** How many journeys `--all` runs side by side. Each has a browser session of its own. */
const SIDE_BY_SIDE = 4;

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

/** Waits until the page's SDK has the journey, and says what is wrong when it never does. */
async function waitForJourney(page: Page, id: string, url: string): Promise<void> {
  const deadline = Date.now() + LOAD_TIMEOUT;
  let seen: Seen;
  for (;;) {
    seen = await seenOn(page);
    if (seen.journeys.includes(id)) return;
    if (Date.now() > deadline) break;
    await page.waitForTimeout(100);
  }
  if (!seen.sdk) {
    throw new CliError(
      `The page at ${url} does not load the StepHook SDK. Import \`stephook\` from @stephook/sdk/browser in the code every page runs, and call \`stephook.init\`. \`stephook init\` prints the lines. If you just added it, restart your app and try again: in a coding agent's sandbox, a dev server may not notice changed files.`,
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

/** Stops when the source has markers that the project's SDK is too old to read. */
async function checkSdk(project: Project, scan: ScanResult): Promise<void> {
  const sdk = await sdkBeforeMarkers(project.root);
  if (sdk === undefined || scan.keys.length === 0) return;
  const { name, add } = packageManager(project.root);
  throw new CliError(
    `Your source has data-stephook, and this project's @stephook/sdk ${sdk} is too old to read it. Run \`${name} ${add.join(' ')} @stephook/sdk@latest\` and start your app again.`,
    1,
    'sdk_too_old',
  );
}

/** Stops before the page opens when the source lacks a marker the journey needs. */
function checkMarkers(
  project: Project,
  scan: ScanResult,
  bundle: SiteBundle,
  journey: JourneyData,
): void {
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
 * Whether the element that says the journey is done shows already. It
 * asks as the SDK does: to Playwright an empty line has no size, so it would count as hidden.
 */
const isDoneShown = (page: Page, key: string) =>
  page
    .locator(`[data-stephook="${key}"]`)
    .evaluateAll((elements: { checkVisibility(options: object): boolean }[]) =>
      elements.some((element) => element.checkVisibility({ visibilityProperty: true })),
    );

/** Said when it does: the journey can then never be seen to end. */
const doneTooEarly = (journey: JourneyData) =>
  `${goalOf(journey)} already showed before the journey started, so it can't tell when the task is done. A journey is done when that element appears. Put the key on something that shows only then: an empty or shared message line doesn't count, even with no text in it.`;

/** The key of the step with this id, when it has one. */
function keyAt(journey: JourneyData, id: string | undefined): string | undefined {
  const step = [...walkSteps(journey.steps)].find((each) => stepId(each) === id);
  return step && locatorOf(step)?.key;
}

/** What to do about a run, in a sentence. */
function nextFor(
  journey: JourneyData,
  run: JourneyRun,
  ok: boolean,
  values: Record<string, unknown>,
  onPage: OnPage | undefined,
): string {
  if (ok && run.path === 'declined') return 'The visitor said no, and the journey ended there.';
  if (run.path === 'waiting_for_confirmation') {
    return `It stopped at the confirmation "${run.stoppedAt}", as it should: there the visitor decides. To try the rest on test data, with the developer's yes, add \`--confirm accept\`.`;
  }
  if (ok) return 'It works. Show the developer how it runs, or go on with the next journey.';
  if (run.path === 'completed' || run.stoppedAt === GOAL_STATE) {
    return `The steps ran, but ${goalOf(journey)} never showed. Check that the page shows it when the task is done, or change the journey's goal.`;
  }
  const { marker } = run;
  if (marker?.problem === 'wrong_kind' || marker?.problem === 'repeated') {
    const what =
      marker.problem === 'wrong_kind'
        ? 'is on an element the step cannot use'
        : 'is on more than one element, and the step does not say which';
    return `data-stephook="${marker.key}" ${what}. Fix the marker in the source, or the step in the journey, and try again.`;
  }
  if (run.error?.kind !== 'invalid_arguments' && run.path !== 'rejected') {
    const key = marker?.key ?? keyAt(journey, run.stoppedAt);
    const why = key === undefined ? undefined : whyNot(key, onPage);
    if (why !== undefined) return why;
    if (marker?.problem === 'missing') {
      return `data-stephook="${marker.key}" was not on the page then. Fix the marker in the source, or the step in the journey, and try again.`;
    }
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

type Confirm = 'stop' | 'accept' | 'decline';

const wentWell = (run: JourneyRun, confirm: Confirm): boolean =>
  run.path === 'waiting_for_confirmation' ||
  (run.path === 'completed' && run.goal === 'met') ||
  (run.path === 'declined' && confirm === 'decline');

/** What was marked on the page now, without the journeys. */
async function onPageNow(page: Page): Promise<OnPage | undefined> {
  const reading = await readNow(page);
  if (reading === undefined) return undefined;
  const { address, markers, more } = reading;
  return { address, markers, ...(more === undefined ? {} : { more }) };
}

function resultOf(
  journey: JourneyData,
  run: JourneyRun,
  values: Record<string, unknown>,
  ok: boolean,
  onPage: OnPage | undefined,
): TryResult {
  const { properties } = collectArgs(journey);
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
    ...(onPage ? { page: onPage } : {}),
    next: nextFor(journey, run, ok, values, onPage),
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
  if (result.page && result.page.markers.length > 0) {
    ctx.out();
    ctx.out(p.bold(`On ${result.page.address} then`));
    for (const row of markerRows(ctx, result.page)) ctx.out(row);
  }
  for (const error of result.pageErrors ?? []) ctx.out(`  ${p.dim(`The page said: ${error}`)}`);
  if (result.link) ctx.out(`${p.blue(MARK.info)} See it yourself: ${p.cyan(result.link)}`);
}

/** The address of the page a journey starts on. */
function startOf(journey: JourneyData, address: URL, bundle: SiteBundle): string {
  if (address.pathname !== '/' || address.search !== '' || address.hash !== '') return address.href;
  const start = journey.start ?? '/';
  if (start.includes('*')) {
    throw new CliError(
      `The journey starts on ${start}, where * is a part only you know. Pass the whole address of such a page with --url.`,
      2,
      'url_needed',
    );
  }
  return addressOf(address.origin, start, bundle.settings.links);
}

/** One journey to run: what to run it with, and where. */
interface Attempt {
  journey: JourneyData;
  values: Record<string, unknown>;
  url: string;
}

/** Runs one journey in a browser session of its own. */
async function attempt(
  browser: Browser,
  file: string,
  { journey, values, url }: Attempt,
  confirm: Confirm,
  opened: () => Promise<void>,
): Promise<TryResult> {
  const page = await browser.newPage();
  const pageErrors = errorsOf(page);
  const ran = async (): Promise<TryResult> => {
    await serveLocalBundle(page, { file });
    await goTo(page, url);
    await opened();
    await waitForJourney(page, journey.id, url);
    const { done } = journey.goal;
    const early =
      'marker' in done && done.marker !== undefined ? await isDoneShown(page, done.marker) : false;
    let run: JourneyRun;
    try {
      run = await runJourney(page, journey, values, { confirm, timeout: RUN_TIMEOUT });
    } catch (error) {
      const onPage = await onPageNow(page);
      const isLost = (error as Error).message.startsWith('The page loaded again');
      return {
        ok: false,
        journey: journey.id,
        path: 'timed_out',
        done: [],
        values: {},
        error: {
          code: isLost ? 'page_reloaded' : 'timed_out',
          message: clean((error as Error).message),
        },
        ...(onPage ? { page: onPage } : {}),
        next: isLost
          ? 'Run it again. If it happens every time, one of the steps makes the browser load the page again, such as a form that the browser sends itself.'
          : early
            ? doneTooEarly(journey)
            : `Check that the page gets from that step to the next, and that ${goalOf(journey)} shows when the task is done.`,
      };
    }
    const ok = wentWell(run, confirm);
    // A value that is missing says nothing of the page.
    const isAsked = run.error?.kind === 'invalid_arguments';
    const onPage = ok || isAsked ? undefined : await onPageNow(page);
    const result = resultOf(journey, run, values, ok, onPage);
    if (early && result.goal !== 'met' && run.path !== 'declined') {
      // A run that stopped at the confirmation did well. The next one would never end.
      if (result.ok) result.warning = doneTooEarly(journey);
      else if (run.path === 'completed' || run.stoppedAt === GOAL_STATE) {
        result.next = doneTooEarly(journey);
      }
    }
    return result;
  };
  try {
    const result = await ran();
    if (pageErrors.length > 0 && !result.ok) result.pageErrors = pageErrors;
    return result;
  } finally {
    await page.close();
  }
}

/** A journey that could not be run at all, for the answer of `--all`. */
function notRun(journey: JourneyData, error: unknown): TryResult {
  if (!(error instanceof CliError)) throw error;
  const skipped = error.code === 'url_needed';
  return {
    ok: false,
    journey: journey.id,
    path: 'not_run',
    done: [],
    values: {},
    error: { code: error.code, message: error.message },
    ...(skipped ? { skipped } : {}),
    next: skipped
      ? `Try it alone: \`stephook try ${journey.id} --url <the page's whole address>\`.`
      : 'Fix what the error names, and try again.',
  };
}

/**
 * Runs every journey and says how each one went. They run side by side, each in a session of its
 * own, except when the confirmations are accepted: those runs may change the same data.
 */
async function tryAll(
  ctx: Context,
  project: Project,
  file: string,
  bundle: SiteBundle,
  address: URL,
  confirm: Confirm,
  opened: () => Promise<void>,
): Promise<number> {
  const { journeys } = bundle;
  const scan = await scanMarkers(project.root);
  await checkSdk(project, scan);
  const chromium = await playwright(project);
  const results: TryResult[] = [];
  await withSpinner(
    ctx,
    `Trying ${count(journeys.length, 'journey')} on ${address.origin}…`,
    async () => {
      const browser = await openBrowser(chromium);
      try {
        const queue = [...journeys.entries()];
        const work = async () => {
          for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
            const [index, journey] = next;
            try {
              const values = valuesFor(journey);
              const url = startOf(journey, address, bundle);
              checkMarkers(project, scan, bundle, journey);
              results[index] = await attempt(
                browser,
                file,
                { journey, values, url },
                confirm,
                opened,
              );
            } catch (error) {
              results[index] = notRun(journey, error);
            }
          }
        };
        const workers = confirm === 'accept' ? 1 : SIDE_BY_SIDE;
        await Promise.all(Array.from({ length: workers }, work));
      } finally {
        await browser.close();
      }
    },
  );
  const failed = results.filter((each) => !each.ok && !each.skipped);
  const skipped = results.filter((each) => each.skipped);
  const worked = results.length - failed.length - skipped.length;
  const summary: TryAllResult = {
    ok: failed.length === 0 && worked > 0,
    journeys: results,
    next: [
      `${worked} of ${count(results.length, 'journey')} worked.`,
      ...(failed.length > 0 ? ['Fix each of the others as its `next` says.'] : []),
      ...(skipped.length > 0 ? [`${skipped.length} not run: each needs a whole address.`] : []),
    ].join(' '),
  };
  ctx.report?.(summary);
  const p = paint(ctx);
  results.forEach((each, index) => {
    const mark = each.ok ? p.green(MARK.ok) : each.skipped ? p.yellow(MARK.info) : p.red(MARK.fail);
    const how =
      each.path === 'waiting_for_confirmation'
        ? `stopped at the confirmation "${each.stoppedAt}", as it should`
        : each.ok
          ? 'worked'
          : each.skipped
            ? 'was not run'
            : each.stoppedAt === undefined
              ? 'did not work'
              : `stopped at "${each.stoppedAt}"`;
    ctx.out(
      `${mark} ${p.bold(clean(journeys[index]!.title ?? each.journey))} ${p.dim(each.journey)}  ${how}`,
    );
    if (each.path === 'not_run' && each.error) ctx.out(`    ${each.error.message}`);
    if (!each.ok) ctx.out(`    ${each.next}`);
    if (each.warning) ctx.out(`    ${p.yellow(MARK.warn)} ${each.warning}`);
  });
  ctx.out();
  ctx.out(
    `${worked} of ${count(results.length, 'journey')} worked.${failed.length > 0 ? ' Run `stephook try <id>` for one, to see its steps and the page.' : ''}`,
  );
  return summary.ok ? 0 : 1;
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
  if (options.all && (options.journey !== undefined || options.values?.length)) {
    throw new CliError(
      '--all runs every journey with its own examples, so it takes no journey and no --value.',
      2,
    );
  }
  const project = await loadProject(ctx.cwd);
  const found = await findBundleFile(ctx, project, undefined);
  const bundle = await loadBundle(found);
  const ids = bundle.journeys.map(({ id }) => id);
  const id = options.journey ?? (ids.length === 1 ? ids[0] : undefined);
  const journey = bundle.journeys.find((each) => each.id === id);
  if (!journey && !(options.all && ids.length > 0)) {
    throw new CliError(
      `${id === undefined ? 'Name the journey to try, or pass --all.' : `There is no journey "${id}".`} There ${ids.length === 1 ? 'is' : 'are'} ${ids.join(', ') || 'none yet'}.`,
      2,
      'no_journey',
    );
  }
  const values = options.all ? {} : valuesFor(journey!, options.values);
  const given = options.url ?? (await readInfo(placeOf(ctx, project)))?.url;
  if (given === undefined) throw urlNeeded('--url http://localhost:3000');
  const address = pageUrl(given);
  let isKept = options.url === undefined;
  const opened = async () => {
    if (isKept) return;
    isKept = true;
    await rememberOrigin(ctx, project, address.origin);
  };
  if (options.all) {
    if (address.href !== `${address.origin}/`) {
      throw new CliError(
        'With --all, --url is the address alone, such as http://localhost:3000. Each journey opens the page it starts on.',
        2,
      );
    }
    return tryAll(ctx, project, found.file, bundle, address, confirm, opened);
  }
  const url = startOf(journey!, address, bundle);
  const scan = await scanMarkers(project.root);
  await checkSdk(project, scan);
  checkMarkers(project, scan, bundle, journey!);

  const chromium = await playwright(project);
  const result = await withSpinner(ctx, `Trying ${journey!.id} on ${address.origin}…`, async () => {
    const browser = await openBrowser(chromium);
    try {
      return await attempt(
        browser,
        found.file,
        { journey: journey!, values, url },
        confirm,
        opened,
      );
    } finally {
      await browser.close();
    }
  });
  const link = linkFor(journey!, values, address.origin, bundle.settings.links);
  if (link) result.link = link;
  ctx.report?.(result);
  printRun(ctx, journey!, result);
  if (result.link && ctx.interactive) {
    ctx.out(
      `  ${paint(ctx).dim(`Keep \`stephook dev\` running for it. ${count(ids.length, 'journey is', 'journeys are')} saved.`)}`,
    );
  }
  return result.ok ? 0 : 1;
}
