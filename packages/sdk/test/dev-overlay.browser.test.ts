/**
 * The development overlay in a real browser: it lists the page's journeys, flags a marker the page
 * lacks, draws the markers without touching the page, follows a run, and runs a journey through
 * `perform` up to the site's own confirmation.
 */
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SentEvent } from '../src/events';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';

const journey = {
  id: 'book-visit',
  title: 'Book a visit',
  intent: 'create.appointment',
  expose: ['webmcp'],
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', examples: ['2027-03-01'] } },
    { click: 'next' },
    { confirm: 'book' },
    { read: 'reference' },
  ],
};

const shop = `<!doctype html><body>
  <form data-stephook="form" onsubmit="event.preventDefault(); show()">
    <label>Day <input data-stephook="day"></label>
    <button data-stephook="next">Next</button>
  </form>
  <script>
    const $ = (marker) => document.querySelector('[data-stephook=' + marker + ']');
    window.show = () => {
      $('form').outerHTML = '<div data-stephook="book"><button data-stephook="book-approve">Book it</button></div>';
      $('book-approve').onclick = () => {
        $('book').outerHTML =
          '<p>Reference <b data-stephook="reference">R-204</b></p><p data-stephook="booked">Booked</p>';
      };
    };
  </script>`;

let browser: Browser;
let script: string;

beforeAll(async () => {
  const src = (path: string) => JSON.stringify(new URL(`../src/${path}`, import.meta.url).pathname);
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page'
            ? `import { stephook } from ${src('browser.ts')};
               import { overlay } from ${src('dev.ts')};
               window.stephook = stephook;
               window.overlay = overlay;`
            : null,
      },
    ],
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
  await (await browser.newPage()).close();
}, 60_000);
afterAll(() => browser?.close());

interface Shop {
  stephook: {
    init(options: object): void;
    on(type: string, handler: (e: SentEvent) => void): void;
  };
  overlay(stephook: unknown, options?: object): () => void;
  events: SentEvent[];
  warned: string[];
}

async function open(
  origin = 'http://localhost:5173',
  the: object = journey,
  /** What `stephook dev` says of the bundle. With it, the page gets its journey from there. */
  servedFrom?: object,
  /** Its answer to whether StepHook has something newer. Without one the request fails. */
  newest?: object,
  siteKey?: string,
) {
  const page: Page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.route(`${origin}/**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: shop }),
  );
  await page.route('https://cdn.stephook.com/**', (route) => route.abort());
  if (servedFrom) {
    const bundle = {
      site: 'us1_abc',
      environment: 'production',
      version: 1,
      configHash: 'h',
      publishedAt: '2026-12-30T00:00:00Z',
      journeys: [the],
      settings: { journeys: {} },
      killed: { site: false, journeys: [] },
      servedFrom,
    };
    const headers = { 'access-control-allow-origin': origin };
    await page.route('http://127.0.0.1:4319/**', (route) =>
      route.request().url().endsWith('/newest.json')
        ? newest
          ? route.fulfill({ json: newest, headers })
          : route.abort()
        : route.fulfill({ json: bundle, headers }),
    );
  }
  await page.goto(`${origin}/`);
  await page.addScriptTag({ content: script });
  await page.evaluate(
    ([each, fromServer, key]) => {
      const shop = window as unknown as Shop;
      shop.events = [];
      shop.warned = [];
      const warn = console.warn;
      console.warn = (...args: unknown[]) => {
        shop.warned.push(args.join(' '));
        warn(...args);
      };
      shop.stephook.on('event', (event) => shop.events.push(event));
      shop.stephook.init(fromServer ? (key ? { siteKey: key } : {}) : { journeys: [each] });
      shop.overlay(shop.stephook, { open: true });
    },
    [the, servedFrom !== undefined, siteKey] as const,
  );
  const panel = page.locator('stephook-dev-overlay').locator('.panel');
  return { page, panel };
}

describe('the dev overlay', { timeout: 20_000 }, () => {
  it('shows the logo, and its button still has a name', async () => {
    const { page, panel } = await open();
    const button = page.getByRole('button', { name: 'StepHook', exact: true });
    expect(await button.getAttribute('aria-expanded')).toBe('true');
    for (const logo of [button.locator('svg.lockup'), panel.locator('header svg.lockup')]) {
      // The brand's smallest size on a screen.
      expect((await logo.boundingBox())!.width).toBeGreaterThanOrEqual(96);
    }
    await button.click();
    expect(await panel.isVisible()).toBe(false);
  });

  it("lists the page's journeys with their steps, and flags a marker the page lacks", async () => {
    const { panel } = await open();
    await expect.poll(() => panel.locator('h3').allTextContents()).toEqual(['Book a visit']);
    const steps = await panel.locator('li').allTextContents();
    expect(steps).toEqual([
      'Fills in day: text.',
      'Presses next.',
      'Stops at book. The visitor confirms there. book not on this page',
      'Reads reference. reference not on this page',
    ]);
    expect(await panel.locator('.tag').allTextContents()).toContain('WebMCP');
    expect(await panel.locator('header').textContent()).toContain('3 marker keys');
  });

  it('says where the journeys come from, as the dev server tells it', async () => {
    const { panel } = await open();
    const origin = panel.locator('.origin');
    expect(await origin.textContent()).toContain('From this page\u2019s code');

    const at = new Date().toISOString();
    const pulled = {
      from: 'pulled',
      draft: true,
      site: 'Garage QA',
      environment: 'production',
      at,
    };
    const { panel: served } = await open(undefined, journey, pulled);
    const line = served.locator('.origin');
    await expect.poll(() => line.locator('strong').textContent()).toBe('Draft from Garage QA');
    expect(await line.textContent()).toContain('Pulled from StepHook today at');
    expect(await line.textContent()).toContain('npx stephook pull --drafts');
  });

  it('names the other project whose dev server is running, and shows none of its journeys', async () => {
    const at = new Date().toISOString();
    const from = { from: 'pulled', draft: true, site: 'Garage QA', project: 'garage', at };
    const { panel } = await open(undefined, journey, from, undefined, 'us1_clinic');
    await expect
      .poll(() => panel.getByRole('status').textContent())
      .toBe(
        "stephook dev is running for another project, garage, so its journeys are not used here. Stop it, then run npx stephook dev in this page's project.",
      );
    expect(await panel.locator('h3').count()).toBe(0);
    // Its own project's: named, so that two pages without a key can be told apart too.
    const { panel: own } = await open(undefined, journey, from, undefined, 'us1_abc');
    await expect.poll(() => own.locator('.origin').textContent()).toContain('Project garage.');
  });

  it('says whether StepHook has a newer draft, and nothing when that is not known', async () => {
    const pulled = { from: 'pulled', draft: true, site: 'Garage QA', at: new Date().toISOString() };
    const newest = 'http://127.0.0.1:4319/newest.json';
    const says = async (answer: object | undefined, from: object = { ...pulled, newest }) => {
      const { panel } = await open(undefined, journey, from, answer);
      const line = panel.locator('.origin');
      await expect.poll(() => line.locator('strong').textContent()).toBe('Draft from Garage QA');
      return line;
    };
    const newer = await says({ newer: true, checkedAt: pulled.at });
    await expect
      .poll(() => newer.textContent())
      .toContain('StepHook has a newer draft. To get it, run npx stephook pull --drafts');
    const same = await says({ newer: false, checkedAt: pulled.at });
    await expect.poll(() => same.textContent()).toContain('It is the newest draft, checked today');
    // Signed out or offline, no answer at all, and an address that isn't this machine.
    const elsewhere = { ...pulled, newest: 'https://shop.example/newest.json' };
    for (const line of [await says({}), await says(undefined), await says({}, elsewhere)]) {
      expect(await line.textContent()).toContain('Later changes there show after');
      expect(await line.textContent()).not.toContain('newe');
    }
  });

  it('says whether the page has a function for a variable, and never asks it', async () => {
    const [day, ...rest] = journey.steps;
    const the = { ...journey, steps: [{ ...day, variable: 'visitDay' }, ...rest] };
    const { page, panel } = await open(undefined, the);
    const first = panel.locator('li').first();
    await expect
      .poll(() => first.textContent())
      .toContain('{{visitDay}}: this page has no function for it');
    await page.evaluate(() =>
      (window as unknown as { stephook: Stephook }).stephook.init({
        variables: { visitDay: () => '2027-04-09' },
      }),
    );
    await expect
      .poll(() => first.textContent())
      .toContain('{{visitDay}}: this page has a function for it');
    expect(await panel.textContent()).not.toContain('2027-04-09');
  });

  it('draws the markers in its own layer and changes nothing on the page', async () => {
    const { page, panel } = await open();
    const before = await page.evaluate(() => document.querySelector('form')!.outerHTML);
    await panel.getByRole('button', { name: 'Show markers' }).click();
    const boxes = page.locator('stephook-dev-overlay').locator('.box span');
    await expect.poll(() => boxes.allTextContents()).toEqual(['form', 'day', 'next']);
    expect(await page.evaluate(() => document.querySelector('form')!.outerHTML)).toBe(before);
  });

  it('runs a journey on the test channel to the confirmation, and follows it to the end', async () => {
    const { page, panel } = await open();
    await panel.getByRole('button', { name: 'Run' }).click();
    // The page's own control: the overlay never presses it.
    await page.getByText('Book it').waitFor();
    await expect.poll(() => panel.locator('li.current').textContent()).toContain('Stops at book');
    await page.waitForTimeout(300);
    expect(await page.locator('body > p').count()).toBe(0);
    await page.getByText('Book it').click();
    await expect
      .poll(() => panel.locator('pre').textContent(), { timeout: 8000 })
      .toContain('"completed"');
    expect(await panel.textContent()).toContain('Last run: completed, goal met');
    const events = await page.evaluate(() => (window as unknown as Shop).events);
    expect(events.find((event) => event.type === 'run_started')?.channel).toBe('test');
  });

  it('gives a coding agent what went wrong, and nothing the page said', async () => {
    const [day, , ...rest] = journey.steps;
    const the = { ...journey, steps: [day, { click: 'nowhere', timeout: 300 }, ...rest] };
    const { page, panel } = await open(undefined, the);
    const button = panel.getByRole('button', { name: 'Copy for your agent' });
    expect(await button.count()).toBe(0);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (text: string) => void Object.assign(window, { copied: text }) },
      });
    });
    await panel.getByRole('button', { name: 'Run' }).click();
    await button.waitFor({ timeout: 15_000 });
    await button.click();
    const copied = () => page.evaluate(() => (window as unknown as { copied?: string }).copied);
    await expect.poll(copied).toContain('The StepHook journey "book-visit" didn\'t work');
    expect(await copied()).toContain('2. Presses nowhere.');
    expect(await copied()).toContain('nowhere: not_found (missing), data-stephook="nowhere"');
    expect(await copied()).toContain('npx stephook try book-visit --url http://localhost:5173');
  });

  it('opens only on this machine', async () => {
    const { page } = await open('https://shop.example');
    expect(await page.locator('stephook-dev-overlay').count()).toBe(0);
    const warned = await page.evaluate(() => (window as unknown as Shop).warned);
    expect(warned).toContain(
      '[stephook] The dev overlay opens only on this machine, such as on localhost.',
    );
  });
});
