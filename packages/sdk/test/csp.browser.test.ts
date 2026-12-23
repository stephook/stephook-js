/**
 * The Content Security Policies that the docs give, in a real browser: under each one a journey
 * runs, and the browser refuses nothing. The policies are read from the docs' own samples, so the
 * page a customer copies from is what is tested. CI runs it in Chromium, Firefox and WebKit
 * (`STEPHOOK_BROWSER`).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserType } from './engine.browser';
import { bundleUrl, createSigner, emptyBundle, flagsUrl, served } from './signed';

const ORIGIN = 'https://shop.example';
const SITE = 'us1_shop';
const INGEST = 'https://e.stephook.com/v1/events';
const TAG = 'https://cdn.jsdelivr.net/npm/@stephook/sdk@0.0.0/dist/browser.global.js';
const POLYFILL = 'https://cdn.jsdelivr.net/npm/@w3c/webmcp-polyfill@0.2.2/dist/polyfill.js';

/** A policy as the docs show it, on one line as a header has it. */
const policy = (name: string) =>
  readFileSync(new URL(`../../../apps/docs/src/samples/${name}.txt`, import.meta.url), 'utf8')
    .replaceAll('\n', ' ')
    .trim();

const quote = {
  id: 'get-quote',
  intent: 'check.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
};

const html = (scripts: string) => `<!doctype html>
<script src="/watch.js"></script>
<form data-stephook-key="form">
  <label>ZIP <input data-stephook-key="zip"></label>
  <button data-stephook-key="go">Go</button>
</form>
${scripts}`;

/** The page's own code, in files, because the policies allow no inline script. */
const watch = `
  window.refused = [];
  document.addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI }) =>
    refused.push(effectiveDirective + ' ' + blockedURI));
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    const price = document.createElement('p');
    price.dataset.stephookKey = 'price';
    price.textContent = '$40';
    document.body.append(price);
  });`;

let browser: Browser;
let app: string;
let bundle: string;

beforeAll(async () => {
  const signer = await createSigner();
  bundle = await signer.sign(
    emptyBundle(SITE, { version: 1, ingest: INGEST, journeys: [quote as never] }),
  );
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
               stephook.init({ siteKey: ${JSON.stringify(SITE)} });`
            : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  app = output[0].code;
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

async function visit(csp: string, scripts: string) {
  const page = await browser.newPage();
  const asked: string[] = [];
  const code = (body: string | Buffer) => ({
    body,
    contentType: 'text/javascript',
    headers: { 'access-control-allow-origin': '*' },
  });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === `${ORIGIN}/`) {
      return route.fulfill({
        body: html(scripts),
        contentType: 'text/html',
        headers: { 'content-security-policy': csp },
      });
    }
    if (url === `${ORIGIN}/watch.js`) return route.fulfill(code(watch));
    if (url === `${ORIGIN}/app.js`) return route.fulfill(code(app));
    asked.push(url);
    if (url === bundleUrl(SITE)) return route.fulfill(served(bundle));
    if (url === INGEST) return route.fulfill({ status: 204 });
    if (url === TAG) {
      return route.fulfill(
        code(readFileSync(new URL('../dist/browser.global.js', import.meta.url))),
      );
    }
    if (url === POLYFILL) {
      const auto = createRequire(import.meta.url).resolve('@w3c/webmcp-polyfill/auto');
      return route.fulfill(code(readFileSync(join(dirname(auto), 'polyfill.js'))));
    }
    return route.abort();
  });
  await page.goto(`${ORIGIN}/`);
  const walk = async () => {
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Go').click();
    await page.getByText('$40').waitFor();
  };
  const refused = () => page.evaluate(() => (window as never as { refused: string[] }).refused);
  return { page, asked, walk, refused };
}

describe('the policy for the npm build', { timeout: 20_000 }, () => {
  it('lets the bundle in and the events out, and nothing is refused', async () => {
    const { page, asked, walk, refused } = await visit(
      policy('csp-npm'),
      '<script src="/app.js"></script>',
    );
    // Saved only once its signatures are checked: the journey is on the page from here.
    await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(1);
    await walk();
    await expect.poll(() => asked).toContain(INGEST);
    expect(new Set(asked)).toEqual(new Set([bundleUrl(SITE), flagsUrl, INGEST]));
    expect(await refused()).toEqual([]);
  });

  it('needs both hosts: without them the page works, and no journey runs', async () => {
    const { asked, walk, refused } = await visit(
      policy('csp-npm').replace(/ https:\/\/\S+/g, ''),
      '<script src="/app.js"></script>',
    );
    await walk();
    await expect.poll(async () => (await refused()).length).toBeGreaterThan(0);
    expect(asked).toEqual([]);
  });
});

describe('the policy for the script tag', { timeout: 20_000 }, () => {
  it('lets both tags load and the bundle in, and nothing is refused', async () => {
    const { page, asked, walk, refused } = await visit(
      policy('csp-script-tag'),
      `<script src="${POLYFILL}" crossorigin="anonymous"></script>
       <script src="${TAG}" crossorigin="anonymous" data-site-key="${SITE}"></script>`,
    );
    await walk();
    expect(await page.evaluate(() => 'stephook' in window)).toBe(true);
    await expect.poll(() => asked).toContain(bundleUrl(SITE));
    expect(asked).toEqual(expect.arrayContaining([POLYFILL, TAG]));
    expect(await refused()).toEqual([]);
  });
});
