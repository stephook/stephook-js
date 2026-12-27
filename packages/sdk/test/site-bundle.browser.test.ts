/**
 * The site bundle in a real browser: the page's code holds no journey, only a site key. The
 * journeys come from the bundle StepHook serves, once its signatures are checked. CI runs it in
 * Chromium, Firefox and WebKit (`STEPHOOK_BROWSER`).
 */
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Performs } from '../src/dev-hook';
import type { PerformResult } from '../src/perform/result';

import { browserType } from './engine.browser';
import { bundleUrl, createSigner, emptyBundle, flagsUrl, served } from './signed';

const ORIGIN = 'https://shop.example';
const SITE = 'use1_shop';

const quote = {
  id: 'get-quote',
  intent: 'check.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
};
const claim = { ...quote, id: 'file-claim' };

const html = (script: string) => `<!doctype html>
<form data-stephook="form" onsubmit="event.preventDefault();
  this.insertAdjacentHTML('afterend', '<p data-stephook=price>$40</p>')">
  <label>ZIP <input data-stephook="zip"></label>
  <button data-stephook="go">Go</button>
</form>
<script>${script}</script>`;

let browser: Browser;
let script: string;
let sign: (bundle: unknown) => Promise<string>;
let signFlag: (flags: unknown) => Promise<string>;

beforeAll(async () => {
  const signer = await createSigner();
  sign = signer.sign;
  signFlag = signer.signFlag;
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
               window.stephook = stephook;
               window.events = [];
               stephook.on('event', ({ type, journeyId, reason, path, goal }) =>
                 events.push({ type, journeyId, reason, path, goal }));
               stephook.init({ siteKey: ${JSON.stringify(SITE)} });`
            : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

/**
 * A tab on the site. `cdn.body` is what StepHook serves next: `undefined` is no answer at all.
 * `cdn.flags` is the global flag file: `undefined` is no answer, `'hang'` an answer that never comes.
 */
async function visit(first: string | undefined, origin = ORIGIN) {
  const cdn: { body: string | undefined; flags?: string | undefined } = { body: first };
  const page: Page = await browser.newPage();
  const asked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === `${origin}/`)
      return route.fulfill({ contentType: 'text/html', body: html(script) });
    asked.push(url);
    if (url === bundleUrl(SITE) && cdn.body !== undefined) return route.fulfill(served(cdn.body));
    if (url === flagsUrl && cdn.flags === 'hang') return undefined;
    if (url === flagsUrl && cdn.flags !== undefined) return route.fulfill(served(cdn.flags));
    return route.abort();
  });
  const events = () =>
    page.evaluate(() => (window as never as { events: Record<string, string>[] }).events);
  /** Fills the form and sends it, as a visitor would. */
  const walk = async () => {
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Go').click();
    await page.getByText('$40').waitFor();
  };
  const ended = () => events().then((all) => all.filter(({ type }) => type === 'run_ended'));
  return { page, cdn, asked, events, walk, ended };
}

const published = (version: number, rest: object = {}) =>
  emptyBundle(SITE, { version, journeys: [quote as never], ...rest });

describe('a site with only a site key', { timeout: 20_000 }, () => {
  it('runs the journey that the signed bundle brings', async () => {
    const { page, asked, walk, ended } = await visit(await sign(published(1)));
    await page.goto(`${ORIGIN}/`);
    await walk();
    await expect
      .poll(ended)
      .toMatchObject([{ journeyId: 'get-quote', path: 'completed', goal: 'met' }]);
    // One request, for data: the bundle.
    expect(asked).toEqual([bundleUrl(SITE), flagsUrl]);
  });

  it('uses no bundle that was changed after it was signed, and keeps the last good one', async () => {
    const good = await sign(published(1));
    const { page, cdn, walk, ended, events } = await visit(good);
    await page.goto(`${ORIGIN}/`);
    await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(1);

    // The next release is changed on its way: it now carries another journey.
    const next = JSON.parse(await sign(published(2, { journeys: [claim] }))) as { payload: string };
    const other = JSON.parse(await sign(published(2, { journeys: [quote, claim] }))) as {
      payload: string;
    };
    cdn.body = JSON.stringify({ ...next, payload: other.payload });
    await page.reload();
    await expect
      .poll(events)
      .toContainEqual(
        expect.objectContaining({ type: 'settings_rejected', reason: 'bad_signature' }),
      );
    await walk();
    await expect.poll(ended).toMatchObject([{ journeyId: 'get-quote', path: 'completed' }]);
    expect((await events()).map(({ journeyId }) => journeyId)).not.toContain('file-claim');
  });

  it('runs nothing from a bundle nobody signed', async () => {
    const { page, walk, events } = await visit(JSON.stringify(published(1)));
    await page.goto(`${ORIGIN}/`);
    await expect.poll(events).toEqual([expect.objectContaining({ reason: 'bad_shape' })]);
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toHaveLength(1);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });

  it('runs from the last good copy when StepHook can not be reached', async () => {
    const { page, cdn, walk, ended, events } = await visit(await sign(published(3)));
    await page.goto(`${ORIGIN}/`);
    await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(1);
    cdn.body = undefined;
    await page.reload();
    await walk();
    await expect.poll(ended).toMatchObject([{ path: 'completed', goal: 'met' }]);
    expect((await events()).filter(({ type }) => type === 'settings_rejected')).toEqual([]);
  });

  it('does not run a journey the bundle has killed, and says so to code that asks', async () => {
    const killed = { killed: { site: false, journeys: ['get-quote'] } };
    const { page, walk, events } = await visit(
      await sign(published(1, { journeys: [quote, claim], ...killed })),
    );
    await page.goto(`${ORIGIN}/`);
    await walk();
    // The other journey of the bundle, on the same markers, ran. The killed one did not.
    await expect
      .poll(events)
      .toContainEqual(expect.objectContaining({ type: 'run_ended', journeyId: 'file-claim' }));
    expect((await events()).map(({ journeyId }) => journeyId)).not.toContain('get-quote');
    const result = await page.evaluate(() =>
      (window as never as { stephook: Performs }).stephook[Symbol.for('stephook.perform')]!(
        'get-quote',
        { zip: '94110' },
        { channel: 'test' },
      ),
    );
    expect(result).toMatchObject({ status: 'not_run', error: { kind: 'turned_off' } } satisfies {
      status: PerformResult['status'];
      error: object;
    });
  });

  it('stops a journey on the next page after it is killed, before the new bundle is checked', async () => {
    const { page, cdn, walk, events } = await visit(await sign(published(1)));
    await page.goto(`${ORIGIN}/`);
    await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(1);
    cdn.body = await sign(published(2, { killed: { site: true, journeys: [] } }));
    await page.reload();
    // This page starts on the copy of release 1, and release 2 arrives while it is open.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem(Object.keys(localStorage)[0]!)))
      .toBe(cdn.body);
    await page.reload();
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);
  });
});

describe('what stops everything', { timeout: 20_000 }, () => {
  const perform = (page: Page) =>
    page.evaluate(() =>
      (window as never as { stephook: Performs }).stephook[Symbol.for('stephook.perform')]!(
        'get-quote',
        { zip: '94110' },
        { channel: 'test' },
      ),
    );

  it('runs nothing on a host the bundle does not list', async () => {
    const copycat = 'https://copycat.example';
    const { page, walk, events } = await visit(await sign(published(1)), copycat);
    const warnings: string[] = [];
    page.on('console', (message) => void warnings.push(message.text()));
    await page.goto(`${copycat}/`);
    await expect.poll(() => warnings.join()).toContain('copycat.example');
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);
    expect(await perform(page)).toMatchObject({ status: 'not_run' });
  });

  it("runs nothing while StepHook's global flag is on, and again once it is off", async () => {
    const { page, cdn, walk, events, ended } = await visit(await sign(published(1)));
    cdn.flags = await signFlag({ killed: true, version: 2 });
    await page.goto(`${ORIGIN}/`);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('stephook:flags')))
      .toBe('true 2');
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);
    expect(await perform(page)).toMatchObject({ status: 'not_run', error: { kind: 'turned_off' } });

    // StepHook can't be reached on the next page: the flag it saw last still stops everything.
    cdn.flags = undefined;
    await page.reload();
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);

    // An old file that said "carry on" lifts nothing, and neither does one nobody signed.
    cdn.flags = await signFlag({ killed: false, version: 1 });
    await page.reload();
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);
    cdn.flags = JSON.stringify({ killed: false, version: 3 });
    await page.reload();
    await walk();
    await page.waitForTimeout(300);
    expect(await events()).toEqual([]);

    cdn.flags = await signFlag({ killed: false, version: 3 });
    await page.reload();
    await walk();
    await expect.poll(ended).toMatchObject([{ journeyId: 'get-quote', path: 'completed' }]);
  });

  it('is not waited for: a flag that never answers holds nothing up', async () => {
    const { page, cdn, walk, ended } = await visit(await sign(published(1)));
    cdn.flags = 'hang';
    await page.goto(`${ORIGIN}/`);
    await walk();
    await expect.poll(ended).toMatchObject([{ journeyId: 'get-quote', path: 'completed' }]);
  });
});
