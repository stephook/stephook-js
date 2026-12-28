/**
 * Where a journey's tool is offered, on a site that changes page without a load and on one that
 * loads each page: it is there on the page the journey starts on, gone elsewhere, and stays through
 * a run, whatever pages the run crosses.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CallResult } from '../src/perform/result';
import { browserType } from './engine.browser';

const ORIGIN = 'https://shop.example';

const journey = {
  id: 'get-quote',
  intent: 'create.order',
  tool: { name: 'get_quote', description: 'Get a quote' },
  expose: ['webmcp'],
  start: '/quote',
  goal: { start: { marker: 'form' }, done: { marker: 'bought' } },
  steps: [
    { fill: 'zip', schema: { type: 'string', description: 'ZIP code' } },
    { click: 'next' },
    { id: 'plan-page', waitFor: { url: '/plan' } },
    { choose: 'plan', schema: { type: 'string', description: 'Plan', enum: ['basic', 'full'] } },
    { confirm: 'buy' },
    { read: 'number' },
  ],
};
const args = { zip: '94110', plan: 'full' };

/** Each page's content. A form goes to its `action`. */
const pages: Record<string, string> = {
  '/': '<h1>Home</h1><a href="/quote">Quote</a><a href="/account">Account</a>',
  '/account': '<h1>Account</h1><a href="/quote">Quote</a>',
  '/quote': `<h1>Quote</h1><form action="/plan" data-stephook="form">
    <input aria-label="ZIP" data-stephook="zip"><button data-stephook="next">Next</button>
    </form><a href="/account">Account</a>`,
  '/plan': `<h1>Plan</h1><form action="/bought">
    <select aria-label="Plan" data-stephook="plan">
      <option value=""><option value="basic">Basic<option value="full">Full</select>
    <button data-stephook="buy">Buy</button></form>`,
  '/bought': `<h1>Thank you</h1><p data-stephook="bought">Policy
    <b data-stephook="number">P-1</b></p><a href="/account">Account</a>`,
};

/** A small client-side router, over the path or over the `#`. */
const router = (isHash: boolean) => `
  const pages = ${JSON.stringify(pages)};
  const path = () => ${isHash ? "location.hash.slice(1) || '/'" : 'location.pathname'};
  const show = () => (document.getElementById('app').innerHTML = pages[path()] ?? 'Not found');
  const go = (to) => {
    history.pushState({}, '', ${isHash ? "'#' + to" : 'to'});
    // A router draws the page a moment after it changes the address.
    setTimeout(show, 30);
  };
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link) event.preventDefault(), go(link.getAttribute('href'));
  });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    go(event.target.getAttribute('action'));
  });
  addEventListener('popstate', show);
  show();`;

type Site = 'path' | 'hash' | 'loads';

const bindings = [
  { binding: 'polyfill', args: [] as string[] },
  ...(browserType.name() === 'chromium'
    ? [{ binding: 'native', args: ['--enable-features=WebMCP'] }]
    : []),
];
const browsers = new Map<string, Browser>();
let script: string;

beforeAll(async () => {
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page'
            ? `import { stephook } from ${JSON.stringify(new URL('../src/browser.ts', import.meta.url).pathname)};
               window.heard = [];
               stephook.on('event', ({ type }) => window.heard.push(type));
               stephook.init({ journeys: [window.journey] });`
            : null,
      },
    ],
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  for (const { binding, args } of bindings) {
    const browser = await browserType.launch({ args });
    browsers.set(binding, browser);
    await (await browser.newPage()).close();
  }
}, 60_000);
afterAll(() => Promise.all([...browsers.values()].map((browser) => browser.close())));

interface Agent {
  getTools(): Promise<{ name: string }[]>;
  executeTool(tool: unknown, input: object): Promise<string>;
}
interface Shop {
  document: { modelContext?: Agent };
  heard: string[];
}

async function visit(binding: string, site: Site, path: string, the: object = journey) {
  const page: Page = await browsers
    .get(binding)!
    .newPage({ viewport: { width: 800, height: 600 } });
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const body = site === 'loads' ? pages[pathname] : `<script>${router(site === 'hash')}</script>`;
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><body><div id="app"></div>${body}
        <script>window.journey = ${JSON.stringify(the)};</script><script>${script}</script></body>`,
    });
  });
  await page.goto(ORIGIN + (site === 'hash' ? `/#${path}` : path));
  /** The names of the tools an agent finds now. */
  const tools = () =>
    page.evaluate(async () => {
      const { modelContext } = (window as unknown as Shop).document;
      return ((await modelContext?.getTools()) ?? []).map(({ name }) => name);
    });
  const call = (input: object = args) =>
    page.evaluate(async (given) => {
      const { modelContext } = (window as unknown as Shop).document;
      const [tool] = await modelContext!.getTools();
      return JSON.parse(await modelContext!.executeTool(tool, given)) as CallResult;
    }, input);
  const check = async () => {
    // The status tool comes just after the answer to the call it is about.
    await expect.poll(tools).toContain('get_quote_status');
    return page.evaluate(async () => {
      const { modelContext } = (window as unknown as Shop).document;
      const tool = (await modelContext!.getTools()).find(({ name }) => name === 'get_quote_status');
      return JSON.parse(await modelContext!.executeTool(tool, {})) as CallResult;
    });
  };
  const open = async (link: string, heading: string) => {
    await page.getByRole('link', { name: link }).click();
    await page.getByRole('heading', { name: heading }).waitFor();
  };
  const heard = (type: string) =>
    page.evaluate((type) => (window as unknown as Shop).heard.filter((t) => t === type), type);
  return { page, tools, call, check, open, heard };
}

/** Long enough for a tool that should not come to have come. */
const settle = (page: Page) => page.waitForTimeout(400);

describe.each(bindings)('a tool, answered by the $binding', { timeout: 20_000 }, ({ binding }) => {
  it.each(['path', 'hash', 'loads'] as const)(
    'is offered on the page its journey starts on and nowhere else (%s)',
    async (site) => {
      const { page, tools, open } = await visit(binding, site, '/');
      await settle(page);
      expect(await tools()).toEqual([]);
      await open('Quote', 'Quote');
      await expect.poll(tools).toEqual(['get_quote']);
      await open('Account', 'Account');
      await expect.poll(tools).toEqual([]);
      await page.goBack();
      await page.getByRole('heading', { name: 'Quote' }).waitFor();
      await expect.poll(tools).toEqual(['get_quote']);
      await page.close();
    },
  );

  it.each(['path', 'hash'] as const)(
    'stays through a run that changes page, and until its result is told (%s)',
    async (site) => {
      const { page, tools, call, check, open } = await visit(binding, site, '/quote');
      await expect.poll(tools).toEqual(['get_quote']);
      expect(await call()).toMatchObject({ status: 'waiting_for_confirmation' });
      await page.getByRole('heading', { name: 'Plan' }).waitFor();
      await settle(page);
      await expect.poll(tools).toEqual(['get_quote', 'get_quote_status']);
      expect(await check()).toMatchObject({ status: 'waiting_for_confirmation' });

      await page.getByRole('button', { name: 'Buy' }).click();
      await page.getByRole('heading', { name: 'Thank you' }).waitFor();
      await settle(page);
      // The run is over, and the agent can ask how it went as often as it likes.
      for (let i = 0; i < 2; i++) {
        // What the page said is told once: nothing here shows that the same user asks again.
        const { results, ...rest } = await check();
        expect(rest).toEqual({ status: 'completed', goal: 'met' });
        expect(results).toEqual(i === 0 ? { number: 'P-1' } : undefined);
        await expect.poll(tools).toEqual(['get_quote_status']);
      }
      await open('Account', 'Account');
      await settle(page);
      expect(await tools()).toEqual([]);
      await page.close();
    },
  );

  it('tells the result on the page that loads after the user has confirmed', async () => {
    const { page, tools, call, check } = await visit(binding, 'loads', '/plan');
    await settle(page);
    expect(await tools()).toEqual([]);
    await page.goto(`${ORIGIN}/quote`);
    await expect.poll(tools).toEqual(['get_quote']);
    // The page the call was made on goes, and the call with it.
    void call().catch(() => {});
    await page.getByRole('heading', { name: 'Plan' }).waitFor();
    await expect.poll(tools).toEqual(['get_quote', 'get_quote_status']);
    expect(await call()).toMatchObject({ status: 'waiting_for_confirmation' });

    await page.getByRole('button', { name: 'Buy' }).click();
    await page.getByRole('heading', { name: 'Thank you' }).waitFor();
    await expect.poll(tools).toEqual(['get_quote', 'get_quote_status']);
    await settle(page);
    for (let i = 0; i < 2; i++) {
      const { results, ...rest } = await check();
      expect(rest).toEqual({ status: 'completed', goal: 'met' });
      expect(results).toEqual(i === 0 ? { number: 'P-1' } : undefined);
    }
    await page.goto(`${ORIGIN}/account`);
    await settle(page);
    expect(await tools()).toEqual([]);
    await page.close();
  });

  it('is offered on every page when its journey names no start page', async () => {
    const anywhere = { ...journey, start: undefined };
    const { page, tools, open } = await visit(binding, 'path', '/', anywhere);
    await expect.poll(tools).toEqual(['get_quote']);
    await open('Account', 'Account');
    await settle(page);
    expect(await tools()).toEqual(['get_quote']);
    await page.close();
  });

  it('says it is offered once, however often the visitor comes back', async () => {
    const { page, tools, open, heard } = await visit(binding, 'path', '/quote');
    await expect.poll(tools).toEqual(['get_quote']);
    await open('Account', 'Account');
    await expect.poll(tools).toEqual([]);
    await open('Quote', 'Quote');
    await expect.poll(tools).toEqual(['get_quote']);
    expect(await heard('connection')).toHaveLength(1);
    expect(await heard('sdk_error')).toEqual([]);
    await page.close();
  });
});

/**
 * A browser keeps the page a visitor leaves, to show it again at once when they go back. Playwright
 * turns that off, so this turns it on again, with a real server: a page with a route of the test's
 * is not kept. Only Chromium keeps pages under Playwright.
 */
describe.runIf(browserType.name() === 'chromium')('pages the browser keeps', () => {
  let browser: Browser;
  let server: Server;
  let origin: string;
  beforeAll(async () => {
    server = createServer((request, response) => {
      const { pathname } = new URL(request.url!, 'http://localhost');
      response.setHeader('content-type', 'text/html');
      response.end(`<!doctype html><meta charset="utf-8"><body>${pages[pathname] ?? ''}
        <script>
          window.journey = ${JSON.stringify({ ...journey, expose: [] })};
          addEventListener('pageshow', (event) => (window.kept = event.persisted));
        </script><script>${script}</script></body>`);
    });
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
    origin = `http://localhost:${(server.address() as AddressInfo).port}`;
    // The full browser: the headless shell the other tests use keeps no page.
    browser = await browserType.launch({
      channel: 'chromium',
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
    });
  });
  afterAll(async () => {
    await browser.close();
    server.close();
  });

  const saved = (page: Page) =>
    page.evaluate(() => {
      const text = sessionStorage.getItem('stephook.run.get-quote');
      return text === null ? null : (JSON.parse(text) as { snapshot: { value: string } }).snapshot;
    });
  /** A page that was kept doesn't load again, so there is no load to wait for. */
  const back = (page: Page) => page.goBack({ waitUntil: 'commit' });
  const wasKept = (page: Page) =>
    page.evaluate(() => (window as unknown as { kept: boolean }).kept);

  it('hand the run on, with the click that led to the next page', async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('heading', { name: 'Plan' }).waitFor();
    await expect.poll(() => saved(page)).toMatchObject({ value: 'plan', status: 'active' });
    await page.close();
  });

  it('never take an answer on a page that loads again for one that led anywhere', async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('heading', { name: 'Plan' }).waitFor();
    await expect.poll(() => saved(page)).toMatchObject({ value: 'plan' });
    // The site sends the form back, as one that refuses it on the server does.
    await page.evaluate(() => {
      const form = document.querySelector('form')!;
      form.addEventListener('submit', (event) => (event.preventDefault(), location.reload()));
    });
    await page.getByLabel('Plan').selectOption('full');
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Buy' }).click(),
    ]);
    await settle(page);
    const heard = await page.evaluate(() => (window as unknown as Shop).heard);
    expect(heard).not.toContain('confirm');
    expect(await saved(page)).toMatchObject({ status: 'active' });
    await page.close();
  });

  it('go on from where the later pages left the run, or start again once it is over', async () => {
    const page = await browser.newPage();
    const ended = () =>
      page.evaluate(() =>
        (window as unknown as Shop).heard.filter((type) => /run_(started|ended)/.test(type)),
      );
    await page.goto(`${origin}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('heading', { name: 'Plan' }).waitFor();
    await expect.poll(() => saved(page)).toMatchObject({ value: 'plan' });
    await back(page);
    await page.getByRole('heading', { name: 'Quote' }).waitFor();
    expect(await wasKept(page)).toBe(true);
    expect(await saved(page)).toMatchObject({ value: 'plan', status: 'active' });

    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('heading', { name: 'Plan' }).waitFor();
    await page.getByLabel('Plan').selectOption('full');
    await page.getByRole('button', { name: 'Buy' }).click();
    await page.getByRole('heading', { name: 'Thank you' }).waitFor();
    await expect.poll(ended).toEqual(['run_ended']);
    expect(await saved(page)).toBeNull();

    // The first page still remembers its run. It must not end it a second time, or go on with it.
    await back(page);
    await back(page);
    await page.getByRole('heading', { name: 'Quote' }).waitFor();
    expect(await wasKept(page)).toBe(true);
    await settle(page);
    expect(await ended()).toEqual(['run_started']);
    await page.getByLabel('ZIP').fill('10001');
    await expect.poll(ended).toEqual(['run_started', 'run_started']);
    await page.close();
  });
});
