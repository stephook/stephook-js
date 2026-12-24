/**
 * Events on their way to StepHook, in a real browser: with a site key they leave in a batch as a
 * run ends or the page is left, for the address the checked bundle names. Without a key nothing leaves. CI
 * runs it in Chromium, Firefox and WebKit (`STEPHOOK_BROWSER`).
 */
import { BATCH_MAX_BYTES, BATCH_MAX_EVENTS } from '@stephook/protocol';
import { validateEventBatch } from '@stephook/protocol/validate';
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserType } from './engine.browser';
import { bundleUrl, createSigner, emptyBundle, flagsUrl, served } from './signed';

const ORIGIN = 'https://shop.example';
const SITE = 'use1_shop';
const INGEST = 'https://e.stephook.example/v1/events';

const quote = {
  id: 'get-quote',
  intent: 'check.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
};

const html = (script: string) => `<!doctype html>
<form data-stephook-key="form" onsubmit="event.preventDefault();
  this.insertAdjacentHTML('afterend', '<p data-stephook-key=price>$40</p>')">
  <label>ZIP <input data-stephook-key="zip"></label>
  <button data-stephook-key="go">Go</button>
</form>
<script>
  // What the page hands the browser to send, as it hands it over.
  window.beacons = [];
  const send = window.fetch.bind(window);
  window.fetch = (url, init) => {
    if (init?.method === 'POST') window.beacons.push({ url: String(url), body: init.body });
    return send(url, init);
  };
</script>
<script>${script}</script>`;

interface Sent {
  url: string;
  body: unknown;
}

let browser: Browser;
let sign: (bundle: unknown) => Promise<string>;
/** The page's script, with a site key or with a journey of its own and no key. */
const scripts: { keyed?: string; bare?: string } = {};

beforeAll(async () => {
  const signer = await createSigner();
  sign = signer.sign;
  const page = async (init: string) => {
    const { output } = await build({
      input: 'page',
      plugins: [
        signer.keys,
        {
          name: 'page',
          resolveId: (id) => (id === 'page' ? id : null),
          load: (id) =>
            id === 'page'
              ? `import { stephook } from ${JSON.stringify(new URL('../src/browser.ts', import.meta.url).pathname)};
                 window.heard = [];
                 stephook.on('event', ({ type }) => heard.push(type));
                 stephook.identify({ sessionId: 'visit-1' });
                 stephook.init(${init});`
              : null,
        },
      ],
      write: false,
      platform: 'browser',
      output: { format: 'iife', codeSplitting: false },
    });
    return output[0].code;
  };
  scripts.keyed = await page(JSON.stringify({ siteKey: SITE }));
  scripts.bare = await page(JSON.stringify({ journeys: [quote] }));
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

async function visit(script: string, bundle?: string) {
  const page: Page = await browser.newPage();
  /** Every request but the page itself. */
  const asked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === `${ORIGIN}/`)
      return route.fulfill({ contentType: 'text/html', body: html(script) });
    asked.push(url);
    if (url === bundleUrl(SITE) && bundle !== undefined) return route.fulfill(served(bundle));
    if (url === INGEST) return route.fulfill({ status: 202, body: '' });
    return route.abort();
  });
  await page.goto(`${ORIGIN}/`);
  const walk = async () => {
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Go').click();
    await page.getByText('$40').waitFor();
    await expect
      .poll(() => page.evaluate(() => (window as never as { heard: string[] }).heard))
      .toContain('run_ended');
  };
  const beacons = () => page.evaluate(() => (window as never as { beacons: Sent[] }).beacons);
  /** The page is left, as the browser tells it. The tab stays, so the test can still ask it. */
  const leave = () =>
    page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  return { page, asked, walk, beacons, leave };
}

const published = (rest: object = {}) =>
  emptyBundle(SITE, { version: 1, journeys: [quote as never], ...rest });

describe('events on their way to StepHook', { timeout: 20_000 }, () => {
  it('leave in one batch as the run ends, for the address the bundle names', async () => {
    const { walk, beacons, leave } = await visit(
      scripts.keyed!,
      await sign(published({ ingest: INGEST })),
    );
    await walk();
    // The page is still there: a request sent as it goes can be lost with it.
    await expect.poll(beacons).toHaveLength(1);
    const sent = await beacons();
    expect(sent[0]!.url).toBe(INGEST);
    // A string goes as text/plain, which the browser sends without asking first.
    expect(typeof sent[0]!.body).toBe('string');
    const text = sent[0]!.body as string;
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(BATCH_MAX_BYTES);

    const batch = validateEventBatch(JSON.parse(text));
    expect(batch).toMatchObject({ ok: true });
    const events = (JSON.parse(text) as { events: Record<string, unknown>[] }).events;
    expect(events.length).toBeLessThanOrEqual(BATCH_MAX_EVENTS);
    expect(events.map(({ type }) => type)).toEqual([
      'run_started',
      'transition',
      'transition',
      'run_ended',
    ]);
    // Each says which site, which release of its bundle, and whose visit by the site's own id.
    for (const event of events) {
      expect(event).toMatchObject({
        site: SITE,
        bundleVersion: 1,
        source: 'stephook',
        install: 'npm',
        sessionId: 'visit-1',
        journeyId: 'get-quote',
        intent: 'check.quote',
        channel: 'page',
      });
    }
    expect(new Set(events.map(({ eventId }) => eventId)).size).toBe(events.length);
    // One id for the page load, on every event.
    expect(new Set(events.map(({ pageVisitId }) => pageVisitId)).size).toBe(1);
    expect(events[0]?.pageVisitId).toMatch(/^[\w-]{8,64}$/);
    // What the visitor typed and what the page showed are in none of it.
    expect(text).not.toContain('94110');
    expect(text).not.toContain('$40');

    // Each event leaves once.
    await leave();
    expect(await beacons()).toHaveLength(1);
  });

  it('go nowhere when the bundle names no address', async () => {
    const { walk, beacons, leave, asked } = await visit(scripts.keyed!, await sign(published()));
    await walk();
    await leave();
    expect(await beacons()).toEqual([]);
    expect(asked).toEqual([bundleUrl(SITE), flagsUrl]);
  });

  it('go nowhere without a site key: the page makes no request at all', async () => {
    const { walk, beacons, leave, asked } = await visit(scripts.bare!);
    await walk();
    await leave();
    expect(await beacons()).toEqual([]);
    expect(asked).toEqual([]);
  });
});
