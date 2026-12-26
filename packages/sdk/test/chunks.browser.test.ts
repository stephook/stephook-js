/**
 * What a page downloads. The SDK is built into files as it ships, and a real browser asks for them:
 * a site that offers nothing to agents never fetches the WebMCP adapter, the polyfill or the code
 * that performs a journey.
 */
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserType } from './engine.browser';

const journey = {
  id: 'get-quote',
  intent: 'check.quote',
  tool: { name: 'get_quote', description: 'Get a quote' },
  goal: { start: { marker: 'form' }, done: { marker: 'result' } },
  steps: [{ fill: 'zip', schema: { type: 'string', description: 'ZIP code' } }, { click: 'send' }],
};

const shop = `<!doctype html><body>
  <form data-stephook="form">
    <input data-stephook="zip"><button type="button" data-stephook="send">Send</button>
  </form>
  <script type="module">
    import { stephook } from '/sdk/entry.js';
    window.stephook = stephook;
  </script>`;

const ORIGIN = 'https://shop.example';
/** The files only a site that offers a journey over WebMCP needs. */
const FOR_AGENTS = /src\/adapters\/webmcp|webmcp-polyfill|src\/perform\//;

let browser: Browser;
const files = new Map<string, string>();
const forAgents = new Set<string>();

beforeAll(async () => {
  const { output } = await build({
    input: { entry: new URL('../src/browser.ts', import.meta.url).pathname },
    write: false,
    output: { format: 'esm', entryFileNames: '[name].js' },
  });
  for (const file of output) {
    if (file.type !== 'chunk') continue;
    files.set(`/sdk/${file.fileName}`, file.code);
    if (file.moduleIds.some((id) => FOR_AGENTS.test(id))) forAgents.add(`/sdk/${file.fileName}`);
  }
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser.close());

/** Opens the shop with one journey and gives the SDK files the page asked for. */
async function visit(expose: string[]) {
  const page = await browser.newPage();
  const asked: string[] = [];
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const code = files.get(pathname);
    if (code === undefined) return route.fulfill({ contentType: 'text/html', body: shop });
    asked.push(pathname);
    return route.fulfill({ contentType: 'text/javascript', body: code });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => 'stephook' in window);
  await page.evaluate(
    (the) =>
      (window as unknown as { stephook: { init(options: object): void } }).stephook.init({
        journeys: [the],
      }),
    { ...journey, expose },
  );
  // A person uses the form, so the observer and everything a run needs has loaded.
  await page.fill('[data-stephook=zip]', '94103');
  await page.click('[data-stephook=send]');
  await page.waitForLoadState('networkidle');
  return { page, asked };
}

describe('what a page downloads', () => {
  it('has files that only agents need', () => {
    expect(forAgents.size).toBeGreaterThan(0);
    expect(forAgents.has('/sdk/entry.js')).toBe(false);
  });

  it('asks for no WebMCP code when its journeys are offered to no agent', async () => {
    const { page, asked } = await visit([]);
    expect(asked).toContain('/sdk/entry.js');
    expect(asked.filter((file) => forAgents.has(file))).toEqual([]);
    await page.close();
  });

  it('asks for it once a journey is offered over WebMCP', async () => {
    const { page, asked } = await visit(['webmcp']);
    await expect.poll(() => asked.filter((file) => forAgents.has(file)).length).toBeGreaterThan(0);
    await page.close();
  });
});
