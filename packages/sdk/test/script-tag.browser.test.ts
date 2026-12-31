/** The script-tag build in a real browser, loaded the way a site without a build step loads it. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';

const code = readFileSync(new URL('../dist/browser.global.js', import.meta.url));
const integrity = `sha384-${createHash('sha384').update(code).digest('base64')}`;
const CDN = 'https://cdn.jsdelivr.net/npm/@stephook/sdk@0.0.0/dist/browser.global.js';

const page = (tagIntegrity: string, attributes = '') => `<!doctype html>
<form data-stephook="form"><button type="button" data-stephook="go">Go</button></form>
<p data-stephook="finder"><input data-stephook="q" aria-label="Find"></p>
<script src="${CDN}" integrity="${tagIntegrity}" crossorigin="anonymous" data-site-key="sk_test"${attributes}></script>
<script>
  window.events = [];
  if (window.stephook) {
    stephook.on('event', ({ type, path, goal, error }) =>
      events.push({ type, ...(path && { path, goal }), ...(error && { error: String(error) }) }));
    stephook[Symbol.for('stephook.register')]({
      id: 'go',
      intent: 'check.quote',
      goal: { start: { marker: 'form' }, done: { marker: 'done' } },
      steps: [{ click: 'go' }],
    });
    stephook[Symbol.for('stephook.register')]({
      id: 'find',
      intent: 'search.product',
      tool: { name: 'find', description: 'Find a product.' },
      start: '/',
      goal: { start: { marker: 'finder' }, done: { marker: 'found' } },
      steps: [{ fill: 'q', schema: { type: 'string' } }],
    });
    document.querySelector('button').onclick = () =>
      document.body.insertAdjacentHTML('beforeend', '<p data-stephook="done">Done</p>');
  }
</script>`;

let browser: Browser;
beforeAll(async () => void (browser = await browserType.launch()));
afterAll(() => browser?.close());

async function open(tagIntegrity = integrity, attributes = '') {
  const tab = await browser.newPage();
  const requests: { url: string; type: string }[] = [];
  const warnings: string[] = [];
  tab.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  tab.on('request', (request) =>
    requests.push({ url: request.url(), type: request.resourceType() }),
  );
  await tab.route('**/*', (route) => {
    const url = route.request().url();
    if (url === CDN) {
      return route.fulfill({
        body: code,
        contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': '*' },
      });
    }
    if (url === 'https://shop.example/') {
      return route.fulfill({ body: page(tagIntegrity, attributes), contentType: 'text/html' });
    }
    // The site's bundle: data, from StepHook. None exists yet for this key.
    return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
  });
  await tab.goto('https://shop.example/');
  return { tab, requests, warnings };
}

describe('the script tag', () => {
  it('runs a journey, and loads no code from any StepHook host', async () => {
    const { tab, requests } = await open();
    await tab.getByText('Go').click();
    await expect
      .poll(() => tab.evaluate(() => (window as never as { events: unknown[] }).events))
      .toEqual([
        { type: 'run_started' },
        { type: 'transition' },
        { type: 'run_ended', path: 'completed', goal: 'met' },
      ]);
    const code = requests.filter(({ type }) => type === 'script');
    expect(code.map(({ url }) => url)).toEqual([CDN]);
    // Its site key came from its own tag: it asked StepHook for that site's bundle, and for the
    // global flag beside it.
    const stephook = requests.filter(({ url }) => new URL(url).hostname.endsWith('stephook.com'));
    expect(stephook.map(({ url }) => url)).toEqual([
      'https://cdn.stephook.com/v1/sk_test/bundle.json',
      'https://cdn.stephook.com/v1/flags.json',
    ]);
    expect(stephook.every(({ type }) => type === 'fetch')).toBe(true);
  });

  it('gives the page its tools, with the one file', async () => {
    const { tab, requests } = await open();
    const name = await tab.evaluate(async () => {
      const { stephook } = window as unknown as { stephook: Stephook };
      const [tool] = await stephook.tools();
      void stephook.callTool('find', { q: 'red shoes' });
      return tool?.name;
    });
    expect(name).toBe('find');
    await expect.poll(() => tab.getByLabel('Find').inputValue()).toBe('red shoes');
    expect(requests.filter(({ type }) => type === 'script').map(({ url }) => url)).toEqual([CDN]);
    expect(requests.filter(({ url }) => url.includes('shoes'))).toEqual([]);
  });

  it('starts by itself, and takes the functions of a later init', async () => {
    const { tab } = await open();
    const ids = await tab.evaluate(async () => {
      const { stephook } = window as unknown as { stephook: Stephook };
      let personId = 'maya';
      stephook.init({ identify: () => ({ personId }) });
      const heard: unknown[] = [];
      stephook.on('tool_call', (event) => heard.push(event.personId));
      await stephook.callTool('find', {});
      personId = 'sam';
      await stephook.callTool('find', {});
      return heard;
    });
    expect(ids).toEqual(['maya', 'sam']);
  });

  it('takes debug and a local bundle address from its tag, the address only on this machine', async () => {
    const { warnings } = await open(
      integrity,
      ' data-debug data-bundle-url="http://localhost:4747/bundle.json"',
    );
    await expect
      .poll(() => warnings)
      .toContain('[stephook] bundleUrl is ignored: shop.example is not localhost.');
  });

  it('does not run when its file does not match the SRI hash', async () => {
    const { tab } = await open(`sha384-${'A'.repeat(64)}`);
    expect(await tab.evaluate(() => 'stephook' in window)).toBe(false);
  });
});
