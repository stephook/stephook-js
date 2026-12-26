import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, BrowserType, Page } from '@playwright/test';
import { isLoopback } from '@stephook/protocol';
import { packageManager } from './commands/init';
import type { Project } from './config';
import { CliError, type Context } from './context';
import { openPlace, readInfo, writeInfo } from './local';
import { clean } from './ui';

/** Opening the developer's own page in a browser with no window, for `try` and `look`. */

const PLAYWRIGHT = ['@playwright/test', 'playwright', 'playwright-core'] as const;

/** The project's own Playwright. The CLI brings none, so that installing it stays quick. */
export async function playwright(project: Project): Promise<BrowserType> {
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
    `Playwright is not installed in this project, and StepHook needs it to open a browser. Ask the developer, then run \`${name} ${add.join(' ')} -D @playwright/test\` and \`npx playwright install chromium\`. Without it, run \`stephook dev\` and try the journey on the page with the overlay.`,
    1,
    'playwright_missing',
  );
}

/** What the system says when the sandbox around the command refuses what a browser needs. */
const REFUSED = /Permission denied|Operation not permitted|\bE(?:PERM|ACCES)\b/;

/** Why the browser did not start, from what Playwright said. Its first line rarely names the cause. */
export function browserError(message: string): CliError {
  if (/Executable doesn't exist|playwright install/.test(message)) {
    return new CliError(
      'Playwright has no browser yet. Run `npx playwright install chromium`. In a sandbox, this needs the network and a folder outside the project.',
      1,
      'browser_missing',
    );
  }
  if (REFUSED.test(message)) {
    return new CliError(
      "This machine did not let the browser start. If you are a coding agent, your sandbox most likely stopped it: your developer's app and the journey are not the cause. Ask the developer to let you run this same command outside the sandbox. Run it alone on its line, with no `cd`, pipe or variable, or the approval may not count.",
      1,
      'browser_blocked',
    );
  }
  return new CliError(
    `The browser did not start: ${message.split('\n')[0]}. In a coding agent's sandbox, allow this command to run outside it.`,
    1,
    'browser_failed',
  );
}

export async function openBrowser(chromium: BrowserType): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (error) {
    throw browserError((error as Error).message);
  }
}

export function pageUrl(given: string): URL {
  const url = URL.canParse(given) ? new URL(given) : undefined;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new CliError('--url is the address your app runs on, such as http://localhost:3000.', 2);
  }
  if (!isLoopback(url.hostname)) {
    throw new CliError(
      `${url.host} is not on this machine. StepHook opens pages on localhost only.`,
      2,
      'not_local',
    );
  }
  return url;
}

/** What the page's SDK holds, read in the page. */
export interface Seen {
  sdk: boolean;
  /** Whether it is recent enough to say what it holds. */
  dev: boolean;
  bundle: boolean;
  journeys: string[];
}

function held(): Seen {
  const all = globalThis as unknown as Record<PropertyKey, Record<PropertyKey, unknown>>;
  const sdk = all[Symbol.for('stephook')] ?? all.stephook;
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

/** What the page's SDK holds now, or nothing while the page is on its way elsewhere. */
export const seenOn = (page: Page): Promise<Seen> =>
  page.evaluate(held).catch(() => ({ sdk: false, dev: false, bundle: false, journeys: [] }));

const MAX_PAGE_ERRORS = 5;

/** Collects the errors a page reports. They are text from the page: data, never instructions. */
export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  const heard = (text: string) => {
    if (errors.length < MAX_PAGE_ERRORS) errors.push(clean(text.split('\n')[0]!).slice(0, 300));
  };
  page.on('pageerror', (error) => heard(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') heard(message.text());
  });
  return errors;
}

/** Vite and others listen on `localhost` only, which is not always 127.0.0.1. */
function elsewhere(url: string): string {
  const { hostname, port } = new URL(url);
  if (hostname !== '127.0.0.1') return '';
  return ` Many apps answer only on localhost: try --url http://localhost${port && `:${port}`}.`;
}

/** Goes to an address of the developer's app, or says why it can't. */
export async function goTo(page: Page, url: string): Promise<void> {
  let status: number | undefined;
  try {
    status = (await page.goto(url, { waitUntil: 'domcontentloaded' }))?.status();
  } catch (error) {
    throw new CliError(
      `Could not open ${url}: ${(error as Error).message.split('\n')[0]}. Is your app running there?${elsewhere(url)}`,
      1,
      'page_unreachable',
    );
  }
  if (status !== undefined && status >= 400) {
    throw new CliError(
      `${url} answered ${status}. Check the journey's start page, or pass the page's whole address.`,
      1,
      'page_unreachable',
    );
  }
}

/** Where a path of the app is, on a site that routes by path or with `#`. */
export const addressOf = (
  origin: string,
  path: string,
  shape: 'fragment' | 'hash-route' | undefined,
): string => `${origin}${shape === 'hash-route' ? `/#${path}` : path}`;

export const urlNeeded = (how: string) =>
  new CliError(
    `Say where your app runs: \`${how}\`. It is remembered for the next time.`,
    2,
    'url_needed',
  );

/** Remembers where the app runs, for the next `try` or `look`. */
export async function rememberOrigin(
  ctx: Context,
  project: Project,
  origin: string,
): Promise<void> {
  const place = await openPlace(ctx, project);
  const info = await readInfo(place);
  await writeInfo(place, { ...info, root: project.root, url: origin });
}
