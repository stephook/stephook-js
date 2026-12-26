/**
 * The privacy promise: without a site key, the SDK makes no network request, to StepHook or
 * anyone else. Events go only to `stephook.on` handlers on the page. CI runs it in Chromium,
 * Firefox and WebKit (`STEPHOOK_BROWSER`).
 */
import { build } from 'rolldown';
import { describe, expect, it } from 'vitest';
import { browserType } from './engine.browser';

const ORIGIN = 'https://shop.example';
const source = JSON.stringify(new URL('../src/browser.ts', import.meta.url).pathname);

/** The whole runtime in one file, lazy parts included, so loading it needs no request. */
async function bundle() {
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page' ? `import { stephook } from ${source}; window.stephook = stephook;` : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  return output[0].code;
}

const page = (script: string) => `<!doctype html>
<form data-stephook="form">
  <input data-stephook="zip">
  <button type="button" data-stephook="go">Go</button>
</form>
<script>${script}</script>
<script>
  window.events = [];
  stephook.on('event', ({ type }) => events.push(type));
  stephook.init({
    debug: true,
    journeys: [{
      id: 'get-quote',
      intent: 'check.quote',
      tool: { name: 'get_quote', description: 'Get a quote' },
      expose: ['webmcp'],
      goal: {
        start: { marker: 'form' },
        done: { response: { url: '/api/quotes', method: 'POST', report: ['plan'] } },
      },
      steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'go' }],
    }],
  });
  document.querySelector('button').onclick = () =>
    fetch('/api/quotes', { method: 'POST' });
</script>`;

describe('without a site key', () => {
  it('makes no network request, while a journey runs from start to goal', async () => {
    const script = await bundle();
    const browser = await browserType.launch();
    try {
      const tab = await browser.newPage();
      const requests: string[] = [];
      tab.on('request', (request) => requests.push(request.url()));
      tab.on('websocket', (socket) => requests.push(socket.url()));
      await tab.route('**/*', (route) => {
        const url = route.request().url();
        if (url === `${ORIGIN}/`)
          return route.fulfill({ body: page(script), contentType: 'text/html' });
        if (url === `${ORIGIN}/api/quotes`) {
          return route.fulfill({ status: 201, json: { plan: 'standard' } });
        }
        return route.abort();
      });
      await tab.goto(`${ORIGIN}/`);
      await tab.locator('input').fill('94103');
      await tab.locator('input').blur();
      await tab.getByText('Go').click();
      await expect
        .poll(() => tab.evaluate(() => (window as never as { events: string[] }).events))
        .toContain('run_ended');
      // Long enough for anything sent when the run ends, or on a timer.
      await tab.waitForTimeout(1000);
      await tab.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await tab.close({ runBeforeUnload: true });
      // The page itself and the site's own request: nothing from the SDK.
      expect(requests).toEqual([`${ORIGIN}/`, `${ORIGIN}/api/quotes`]);
    } finally {
      await browser.close();
    }
  });
});
