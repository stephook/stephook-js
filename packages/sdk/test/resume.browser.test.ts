/**
 * A journey that crosses page loads, in a real browser: each page loads the SDK afresh, and the run
 * goes on from what the page before left in `sessionStorage`.
 */
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Performs } from '../src/dev-hook';
import type { SentEvent } from '../src/events';
import type { PerformResult } from '../src/perform/result';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';
import { expectValid } from './valid';

const ORIGIN = 'https://shop.example';
const SAVED = 'stephook.run.get-quote';

const journey = (over: { gap?: number; wait?: number } = {}) => ({
  id: 'get-quote',
  intent: 'check.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'bought' } },
  steps: [
    { fill: 'zip', schema: { type: 'string' }, ...(over.gap && { maxGap: over.gap }) },
    { click: 'next' },
    { id: 'details-page', waitFor: { url: '/details' }, ...(over.wait && { timeout: over.wait }) },
    { choose: 'plan', schema: { type: 'string', enum: ['basic', 'full'] } },
    { confirm: 'buy' },
  ],
});

const pages: Record<string, string> = {
  '/quote': `
    <form data-stephook="form" action="/details">
      <label>ZIP <input name="zip" data-stephook="zip"></label>
      <button data-stephook="next">Next</button>
    </form>
    <a href="/help">Help</a>`,
  '/wrong': `
    <form data-stephook="form" action="/help">
      <label>ZIP <input name="zip" data-stephook="zip"></label>
      <button data-stephook="next">Next</button>
    </form>`,
  '/details': `
    <label>Plan <select data-stephook="plan">
      <option value=""><option value="basic">Basic<option value="full">Full</select></label>
    <button data-stephook="buy"
      onclick="this.outerHTML = '<p data-stephook=bought>Thank you</p>'">Buy</button>`,
  '/help': '<h1>Help</h1><button>Chat</button><a href="/quote">Back</a>',
};

interface Shop {
  stephook: Stephook;
  result?: PerformResult;
}
type Recorded = SentEvent & Record<string, unknown>;

let browser: Browser;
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
               window.stephook = stephook;
               // Events are kept across pages, as a site's own analytics would keep them.
               stephook.on('event', (event) => {
                 const all = JSON.parse(sessionStorage.getItem('events') ?? '[]');
                 all.push({ ...event, ...(event.error && { error: String(event.error) }) });
                 sessionStorage.setItem('events', JSON.stringify(all));
               });
               stephook.init({ journeys: [window.journey] });`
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

/** A tab on the site. Every page of it starts the SDK with the journey `current` holds. */
async function visit(first = journey()) {
  const current = { journey: first };
  const page: Page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route(`${ORIGIN}/**`, (route) => {
    const body = pages[new URL(route.request().url()).pathname] ?? '<h1>Not found</h1>';
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body>${body}
        <script>window.journey = ${JSON.stringify(current.journey)};</script>
        <script>${script}</script></body>`,
    });
  });
  const events = async (type?: string) => {
    const all = await page.evaluate(
      () => JSON.parse(sessionStorage.getItem('events') ?? '[]') as Recorded[],
    );
    expectValid(all);
    return all.filter((event) => type === undefined || event.type === type);
  };
  const saved = () => page.evaluate((key) => sessionStorage.getItem(key), SAVED);
  const ended = async () => {
    await expect.poll(() => events('run_ended'), { timeout: 8000 }).toHaveLength(1);
    return (await events('run_ended'))[0]!;
  };
  const perform = (args: Record<string, unknown>) =>
    page.evaluate((given) => {
      const shop = window as unknown as Shop;
      void (shop.stephook as never as Performs)[Symbol.for('stephook.perform')]!(
        'get-quote',
        given,
        { channel: 'test' },
      ).then((result) => (shop.result = result));
    }, args);
  return { page, current, errors, events, saved, ended, perform };
}

describe('a journey over two pages', { timeout: 20_000 }, () => {
  it('is one run, from the first page to the last', async () => {
    const { page, events, ended, saved, errors } = await visit();
    await page.goto(`${ORIGIN}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Next').click();
    await page.waitForURL('**/details?*');
    await page.getByLabel('Plan').selectOption('full');
    await page.getByText('Buy').click();
    expect(await ended()).toMatchObject({ path: 'completed', goal: 'met', channel: 'page' });

    const all = await events();
    expect(all.filter(({ type }) => type === 'run_started')).toHaveLength(1);
    expect(new Set(all.filter(({ runId }) => runId).map(({ runId }) => runId)).size).toBe(1);
    expect(
      all
        .filter(({ type }) => type === 'transition')
        .map(({ stepId, cause }) => `${stepId} ${cause}`),
    ).toEqual(['zip done', 'next done', 'details-page done', 'plan done', 'buy approved']);
    // What was kept for the next page holds nothing the visitor typed, and is gone at the end.
    expect(await saved()).toBeNull();
    expect(errors).toEqual([]);
  });

  it('keeps the state of the run between pages, and no value', async () => {
    const { page, saved } = await visit();
    await page.goto(`${ORIGIN}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Next').click();
    await page.waitForURL('**/details?*');
    // The new page catches up with what led to it a moment after it loads.
    await expect
      .poll(async () => JSON.parse((await saved())!) as unknown, { timeout: 5000 })
      .toMatchObject({ snapshot: { value: 'plan', status: 'active' }, keep: { channel: 'page' } });
    expect(await saved()).not.toContain('94110');
  });

  it('stops at the step that waits for a page when another page loads', async () => {
    const { page, ended, saved } = await visit(journey({ wait: 600 }));
    await page.goto(`${ORIGIN}/wrong`);
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Next').click();
    await page.waitForURL('**/help?*');
    expect(await ended()).toMatchObject({
      path: 'failed',
      stepId: 'details-page',
      errorKind: 'timeout',
    });
    expect(await saved()).toBeNull();
  });

  it('lets the visitor take a detour, and goes on when they are back', async () => {
    const { page, events, ended } = await visit();
    await page.goto(`${ORIGIN}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    await page.keyboard.press('Tab');
    await page.getByText('Help').click();
    await page.getByText('Chat').click();
    await page.getByText('Back').click();
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Next').click();
    await page.waitForURL('**/details?*');
    await page.getByLabel('Plan').selectOption('basic');
    await page.getByText('Buy').click();
    expect(await ended()).toMatchObject({ path: 'completed', goal: 'met' });
    expect(await events('run_started')).toHaveLength(1);
  });

  it('ends the run as stale, once, when they come back after the gap of its step', async () => {
    const { page, events, saved } = await visit(journey({ gap: 400 }));
    await page.goto(`${ORIGIN}/quote`);
    await page.getByLabel('ZIP').pressSequentially('9');
    await page.goto(`${ORIGIN}/help`);
    expect(await events('run_ended')).toEqual([]);
    await page.waitForTimeout(600);
    await page.goto(`${ORIGIN}/quote`);
    await expect.poll(() => events('run_ended')).toHaveLength(1);
    expect((await events('run_ended'))[0]).toMatchObject({
      path: 'abandoned',
      reason: 'stale',
      stepId: 'zip',
      goal: 'unknown',
    });
    expect(await saved()).toBeNull();
    await page.reload();
    await page.waitForTimeout(200);
    expect(await events('run_ended')).toHaveLength(1);
  });

  it('never goes on with a run on another version of the journey', async () => {
    const { page, current, events, saved } = await visit();
    await page.goto(`${ORIGIN}/quote`);
    await page.getByLabel('ZIP').fill('94110');
    const [{ runId, journeyVersion }] = (await events('run_started')) as [Recorded];
    current.journey = { ...journey(), steps: journey().steps.slice(0, 4) };
    await page.getByText('Next').click();
    await page.waitForURL('**/details?*');
    await expect.poll(() => events('run_ended')).toHaveLength(1);
    expect((await events('run_ended'))[0]).toMatchObject({
      runId,
      journeyVersion,
      path: 'abandoned',
      reason: 'journey_changed',
      stepId: expect.any(String),
    });
    expect(await saved()).toBeNull();
  });

  it('ignores a saved run it can not read, with no error on the page', async () => {
    const { page, events, saved, errors } = await visit();
    await page.goto(`${ORIGIN}/help`);
    for (const broken of ['{"runId":', '[]', '{"runId":"a","snapshot":{"value":"nowhere"}}']) {
      await page.evaluate(([key, text]) => sessionStorage.setItem(key!, text!), [SAVED, broken]);
      await page.goto(`${ORIGIN}/quote`);
      await page.waitForTimeout(100);
      expect(await saved()).toBeNull();
    }
    expect(errors).toEqual([]);
    expect(await events('sdk_error')).toEqual([]);
    // The journey still starts as on any page.
    await page.getByLabel('ZIP').fill('94110');
    await expect.poll(() => events('run_started')).toHaveLength(1);
  });

  it('is rejoined by a call with the same arguments on the next page', async () => {
    const { page, events, ended, perform } = await visit();
    await page.goto(`${ORIGIN}/quote`);
    const args = { zip: '94110', plan: 'full' };
    await perform(args);
    await page.waitForURL('**/details?*');
    await perform(args);
    await page.getByText('Buy').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as Shop).result))
      .toMatchObject({ status: 'completed', goal: 'met' });
    expect(await ended()).toMatchObject({ channel: 'test', path: 'completed' });
    expect(await events('run_started')).toHaveLength(1);
  });
});
