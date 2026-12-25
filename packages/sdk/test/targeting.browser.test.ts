/**
 * Targeting by agent in a real browser: a rule that switches a journey off for visitors taken for
 * agents takes its tool away from them, and leaves it, and its observer, for a person.
 */
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveLocalBundle } from '../src/testing';
import { browserType } from './engine.browser';

const SITE = 'use1_shop';
const ORIGIN = 'http://127.0.0.1:4173';

const quote = {
  id: 'get-quote',
  intent: 'check.quote',
  tool: { name: 'get_quote', description: 'Get a quote' },
  expose: ['webmcp'],
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
};

/** Offered by link, to everyone but likely agents. */
const visitJourney = {
  id: 'book-visit',
  intent: 'create.appointment',
  title: 'Book a visit',
  tool: { name: 'book_visit', description: 'Book a visit.' },
  expose: ['url'],
  start: '/',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string' } },
    { fill: 'name', schema: { type: 'string' } },
    { confirm: 'book' },
  ],
};

const pulled = {
  site: SITE,
  environment: 'production',
  version: 0,
  configHash: 'ab'.repeat(32),
  draft: true,
  killed: { site: false, journeys: [] },
  journeys: [quote, visitJourney],
  catalogs: [],
  briefs: [],
  settings: {
    journeys: {
      'get-quote': {
        targeting: [{ id: 'no-unknown-agents', agent: 'likely_agent', enabled: false }],
      },
      'book-visit': {
        targeting: [{ id: 'no-unknown-agents', agent: 'likely_agent', enabled: false }],
      },
    },
  },
};

const html = (script: string) => `<!doctype html>
<form data-stephook-key="form" onsubmit="event.preventDefault();
  this.insertAdjacentHTML('afterend', '<p data-stephook-key=price>$40</p>')">
  <label>ZIP <input data-stephook-key="zip"></label>
  <button data-stephook-key="go">Go</button>
</form>
<form data-stephook-key="visit-form" onsubmit="event.preventDefault()">
  <label>Day <input data-stephook-key="day"></label>
  <label>Name <input data-stephook-key="name"></label>
  <button data-stephook-key="book">Book</button>
</form>
<script>window.heard = [];</script>
<script>${script}</script>`;

let browser: Browser;
let script: string;
let file: string;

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
               stephook.on('event', (event) => window.heard.push(event));
               stephook.init({ siteKey: ${JSON.stringify(SITE)} });`
            : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  file = join(await mkdtemp(join(tmpdir(), 'stephook-targeting-')), 'bundle.json');
  await writeFile(file, JSON.stringify(pulled));
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

interface Heard {
  type: string;
  ok?: boolean;
  agent?: string;
  rule?: string;
  stepId?: string;
}

/** A visit, by a browser that says it is automated or by one that looks like a person's. */
async function visit(automated: boolean, hash = '') {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36',
  });
  await context.addInitScript((flag) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => flag });
    for (const key of Object.keys(window)) {
      if (/^(cdc_|__playwright|__pw)/.test(key)) delete (window as never)[key];
    }
  }, automated);
  const page = await context.newPage();
  await page.route(`${ORIGIN}/`, (route) =>
    route.fulfill({ contentType: 'text/html', body: html(script) }),
  );
  await serveLocalBundle(page, { file });
  await page.route('https://cdn.stephook.com/**', (route) => route.abort());
  await page.goto(`${ORIGIN}/${hash}`);
  const heard = () => page.evaluate(() => (window as never as { heard: Heard[] }).heard);
  return { page, heard };
}

describe('a rule that switches a journey off for likely agents', { timeout: 20_000 }, () => {
  it('offers the tool to a person, and the observer follows their run', async () => {
    const { page, heard } = await visit(false);
    await expect
      .poll(async () => (await heard()).filter(({ type }) => type === 'connection'))
      .toMatchObject([{ ok: true, agent: 'human' }]);
    await page.mouse.move(5, 5);
    await page.getByLabel('ZIP').click();
    await page.keyboard.type('94103', { delay: 60 });
    await page.getByText('Go').click();
    await expect
      .poll(async () => (await heard()).filter(({ type }) => type === 'run_ended'))
      .toMatchObject([{ agent: 'human' }]);
    await page.context().close();
  });

  it('fills in the whole link a person opens: what the SDK types is not taken for an agent', async () => {
    const link = '#sh.journey=book-visit&sh.day=2027-03-01&sh.name=Ada';
    const { page, heard } = await visit(false, link);
    await expect
      .poll(async () => (await heard()).filter(({ type }) => type === 'link_performed'))
      .toMatchObject([{ status: 'waiting_for_confirmation', agent: 'human' }]);
    expect(await page.getByLabel('Day').inputValue()).toBe('2027-03-01');
    expect(await page.getByLabel('Name').inputValue()).toBe('Ada');
    await page.context().close();
  });

  it('offers no tool to a visitor taken for an agent, and still observes the run', async () => {
    const { page, heard } = await visit(true);
    await page.getByLabel('ZIP').fill('94103');
    await page.getByText('Go').click();
    await expect
      .poll(async () => (await heard()).filter(({ type }) => type === 'run_ended'))
      .toMatchObject([{ agent: 'likely_agent', rule: 'no-unknown-agents' }]);
    expect((await heard()).filter(({ type }) => type === 'connection')).toEqual([]);
    await page.context().close();
  });
});
