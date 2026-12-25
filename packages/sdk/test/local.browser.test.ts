/**
 * A draft pulled to disk, run in a real browser with the test helper serving it: no dev server, no
 * change to the app, and nothing asked of StepHook.
 */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectPlace } from '@stephook/protocol/local';
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { expectJourney, runJourney, serveLocalBundle } from '../src/testing';
import { browserType } from './engine.browser';

const SITE = 'use1_shop';

const quote = {
  id: 'get-quote',
  intent: 'check.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
};

/** What `stephook pull --drafts` writes: release 0, marked as a draft, never signed. */
const pulled = {
  site: SITE,
  environment: 'production',
  version: 0,
  configHash: 'ab'.repeat(32),
  draft: true,
  killed: { site: false, journeys: [] },
  journeys: [quote],
  catalogs: [],
  briefs: [],
  settings: { journeys: {} },
};

const html = (script: string) => `<!doctype html>
<form data-stephook-key="form" onsubmit="event.preventDefault();
  this.insertAdjacentHTML('afterend', '<p data-stephook-key=price>$40</p>')">
  <label>ZIP <input data-stephook-key="zip"></label>
  <button data-stephook-key="go">Go</button>
</form>
<script>${script}</script>`;

let browser: Browser;
let script: string;
let keyless: string;
let file: string;

/** The page's code: the SDK, started with these options. */
async function pageScript(options: object) {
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
               stephook.init(${JSON.stringify(options)});`
            : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  return output[0].code;
}

beforeAll(async () => {
  script = await pageScript({ siteKey: SITE });
  keyless = await pageScript({});
  file = join(await mkdtemp(join(tmpdir(), 'stephook-local-')), 'bundle.json');
  await writeFile(file, JSON.stringify(pulled));
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

/** A tab on the app at `origin`, with the page's only other requests recorded and refused. */
async function visit(origin: string, code = script) {
  const page: Page = await browser.newPage();
  const asked: string[] = [];
  await page.route(`${origin}/`, (route) =>
    route.fulfill({ contentType: 'text/html', body: html(code) }),
  );
  await serveLocalBundle(page, { file });
  page.on('request', (request) => {
    if (request.url() !== `${origin}/`) asked.push(request.url());
  });
  await page.route('https://cdn.stephook.com/**', (route) => route.abort());
  return { page, asked };
}

describe('a pulled draft', { timeout: 20_000 }, () => {
  it('runs on a page on this machine, and nothing is asked of StepHook', async () => {
    const { page, asked } = await visit('http://localhost:5173');
    await page.goto('http://localhost:5173/');
    const run = await runJourney(page, 'get-quote', { zip: '94110' });
    expectJourney(run).toComplete();
    expect(asked.filter((url) => new URL(url).hostname.endsWith('.stephook.com'))).toEqual([]);
    expect(asked).toContain('http://127.0.0.1:4319/bundle.json');
  });

  it('is ignored on any other host, which asks StepHook for the signed bundle', async () => {
    const { page, asked } = await visit('https://shop.example');
    await page.goto('https://shop.example/');
    await expect.poll(() => asked).toContain(`https://cdn.stephook.com/v1/${SITE}/bundle.json`);
    expect(asked).not.toContain('http://127.0.0.1:4319/bundle.json');
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(() =>
        (
          window as never as { stephook: { journey(id: string): { perform(): Promise<unknown> } } }
        ).stephook
          .journey('get-quote')
          .perform(),
      ),
    ).toMatchObject({ status: 'not_run', error: { kind: 'not_registered' } });
  });

  it('runs with no site key, asking nothing but this machine', async () => {
    const { page, asked } = await visit('http://localhost:5173', keyless);
    await page.goto('http://localhost:5173/');
    await expect
      .poll(async () => (await runJourney(page, 'get-quote', { zip: '94110' })).path)
      .toBe('completed');
    expect(new Set(asked)).toEqual(new Set(['http://127.0.0.1:4319/bundle.json']));
  });

  it('is not even asked for with no site key on any other host', async () => {
    const { page, asked } = await visit('https://shop.example', keyless);
    await page.goto('https://shop.example/');
    await page.waitForTimeout(300);
    expect(asked).toEqual([]);
  });

  it("is found in the project's folder in the home folder when no file is named", async () => {
    const project = await mkdtemp(join(tmpdir(), 'stephook-project-'));
    vi.stubEnv('STEPHOOK_DATA_DIR', await mkdtemp(join(tmpdir(), 'stephook-data-')));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(project);
    const page = await browser.newPage();
    await expect(serveLocalBundle(page)).rejects.toThrow(/no local drafts/);
    const place = projectPlace(project);
    await mkdir(place.dir, { recursive: true });
    await writeFile(place.bundle, JSON.stringify(pulled));
    await serveLocalBundle(page);
    cwd.mockRestore();
    vi.unstubAllEnvs();
    await page.close();
  });

  it('fails in the test when the file is missing', async () => {
    const page = await browser.newPage();
    await expect(
      serveLocalBundle(page, { file: join(tmpdir(), 'no-such-bundle.json') }),
    ).rejects.toThrow(/ENOENT/);
    await page.close();
  });
});
