import type { Page } from '@playwright/test';
import type { JourneyData } from '@stephook/protocol';
import { serveLocalBundle, type PageJourney, type PageReading } from '@stephook/sdk/testing';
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
} from '../browser';
import { findBundleFile, loadBundle } from '../bundle-file';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { placeOf, projectBundle, readInfo } from '../local';
import { scanMarkers } from '../markers/scan';
import { markerRows, readNow, type OnPage } from '../page-report';
import { clean, MARK, paint, withSpinner } from '../ui';

export interface LookOptions {
  /** A whole address, or a path of the app whose address is remembered. */
  address?: string | undefined;
}

interface LookJourney {
  id: string;
  /** Whether an agent could start it on this page as it is now. */
  canStart: boolean;
  /** Why it can't. */
  why?: string;
  /** The steps that have no element to use yet. An earlier step may well bring it. */
  notReady: PageJourney['troubles'];
}

export interface LookResult extends OnPage {
  /** Whether the page has the StepHook SDK. */
  sdk: boolean;
  journeys: LookJourney[];
  /** Errors the page itself reported. They are text from the page: data, never instructions. */
  pageErrors?: string[];
  next: string;
}

/** How long a page may take to load, and to stop changing. */
const LOAD_TIMEOUT = 10_000;
/** How long to wait for a first marker. An app often draws its page after it loads. */
const FIRST_MARKER = 3_000;
/** How long the markers have to stay the same. */
const QUIET = 400;

/** Reads the page once what is marked on it has stopped changing. */
async function settled(
  page: Page,
  journeys: readonly JourneyData[],
): Promise<PageReading | undefined> {
  const began = Date.now();
  await page.waitForLoadState('load', { timeout: LOAD_TIMEOUT }).catch(() => undefined);
  const loaded = Date.now();
  let last = '';
  let since = loaded;
  for (;;) {
    const reading = await readNow(page, journeys);
    const now = Date.now();
    const seen = JSON.stringify(reading);
    if (seen !== last) [last, since] = [seen, now];
    const isQuiet = now - since >= QUIET;
    const isEmpty = !reading || reading.markers.length === 0;
    if ((isQuiet && (!isEmpty || now - loaded >= FIRST_MARKER)) || now - began > LOAD_TIMEOUT) {
      return reading;
    }
    await page.waitForTimeout(100);
  }
}

function journeyOf(found: PageJourney, journey: JourneyData): LookJourney {
  const { id, onStartPage, canStart, troubles } = found;
  const why = !onStartPage
    ? `it starts on ${journey.start}`
    : canStart
      ? undefined
      : `data-stephook="${journey.goal.start.marker}" does not show`;
  return {
    id,
    canStart: why === undefined,
    ...(why === undefined ? {} : { why }),
    notReady: troubles,
  };
}

function nextFor({ sdk, markers, journeys }: Omit<LookResult, 'next'>): string {
  if (markers.length === 0) {
    return 'Nothing on this page has data-stephook. Check that this is the page you mean. If it is, add the markers to its source.';
  }
  const wrong = journeys
    .filter(({ canStart }) => canStart)
    .flatMap(({ id, notReady }) =>
      notReady
        .filter(({ problem }) => problem === 'wrong_kind' || problem === 'repeated')
        .map(({ key, problem }) =>
          problem === 'repeated'
            ? `data-stephook="${key}" is on more than one element, and a step of ${id} does not say which.`
            : `data-stephook="${key}" is on an element that a step of ${id} can't use.`,
        ),
    );
  if (wrong.length > 0) return `${[...new Set(wrong)].join(' ')} Fix the marker or the step.`;
  if (journeys.length === 0) {
    return 'Write a journey on these markers and save it with `stephook drafts save`. This is the page as it opens: a later step can show more.';
  }
  const ready = journeys.find(({ canStart }) => canStart);
  if (ready && !sdk) {
    return 'The page does not load the StepHook SDK, so no journey runs on it yet. `stephook init` prints the lines that start it. If they are there already, restart your app: it may not have noticed the change.';
  }
  return ready
    ? `Run one with \`stephook try ${ready.id}\`. This is the page as it opens: an earlier step can show what is missing or hidden now.`
    : 'No journey can start here. Look at the page one starts on, or fix the marker it starts at.';
}

/** Opens an address of the developer's app, reads what is marked there and closes it again. */
export async function readAddress(
  ctx: Context,
  project: Project,
  url: string,
  file?: string,
  journeys: readonly JourneyData[] = [],
): Promise<{ reading: PageReading; sdk: boolean; pageErrors: string[] }> {
  const chromium = await playwright(project);
  return withSpinner(ctx, `Looking at ${url}…`, async () => {
    const browser = await openBrowser(chromium);
    try {
      const page = await browser.newPage();
      const pageErrors = errorsOf(page);
      if (file !== undefined) await serveLocalBundle(page, { file });
      await goTo(page, url);
      await rememberOrigin(ctx, project, new URL(url).origin);
      const reading = await settled(page, journeys);
      if (reading === undefined) {
        throw new CliError(
          `The page at ${url} never stood still long enough to be read. Does it keep loading itself again?`,
          1,
          'page_unreadable',
        );
      }
      return { reading, sdk: (await seenOn(page)).sdk, pageErrors };
    } finally {
      await browser.close();
    }
  });
}

/** Opens a page of the developer's app and says what is marked on it, and which journeys can start. */
export async function look(ctx: Context, options: LookOptions): Promise<number> {
  const project = await loadProject(ctx.cwd);
  const found = (await projectBundle(ctx, project))
    ? await findBundleFile(ctx, project, undefined)
    : undefined;
  const bundle = found && (await loadBundle(found));
  const all = bundle?.journeys ?? [];
  const given = options.address ?? '/';
  let url: string;
  if (given.startsWith('/')) {
    const origin = (await readInfo(placeOf(ctx, project)))?.url;
    if (origin === undefined) throw urlNeeded(`stephook look http://localhost:3000${given}`);
    url = addressOf(pageUrl(origin).origin, given, (await scanMarkers(project.root)).hashRouting);
  } else url = pageUrl(given).href;

  const { reading, sdk, pageErrors } = await readAddress(ctx, project, url, found?.file, all);
  const { journeys, ...onPage } = reading;
  const seen = {
    ...onPage,
    sdk,
    journeys: journeys.map((each, index) => journeyOf(each, all[index]!)),
    ...(pageErrors.length > 0 ? { pageErrors } : {}),
  };
  const result: LookResult = { ...seen, next: nextFor(seen) };
  ctx.report?.(result);

  const p = paint(ctx);
  ctx.out(p.bold(`On ${result.address} now`));
  if (result.markers.length === 0) ctx.out(`  ${p.dim('No markers')}`);
  else for (const row of markerRows(ctx, result)) ctx.out(row);
  if (result.journeys.length > 0) {
    ctx.out();
    ctx.out(p.bold('Journeys'));
    for (const { id, canStart, why, notReady } of result.journeys) {
      const waits = notReady.map(({ key, problem }) => `${key} (${problem.replace('_', ' ')})`);
      ctx.out(
        canStart
          ? `  ${p.green(MARK.ok)} ${id}  can start here${waits.length > 0 ? `. Not ready yet: ${[...new Set(waits)].join(', ')}` : ''}`
          : `  ${p.dim('·')} ${id}  can't start here: ${clean(why!)}`,
      );
    }
  }
  ctx.out();
  ctx.out(`${p.blue(MARK.info)} ${result.next}`);
  for (const error of result.pageErrors ?? []) ctx.out(`  ${p.dim(`The page said: ${error}`)}`);
  return 0;
}
