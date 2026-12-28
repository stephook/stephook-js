/**
 * A page's own chatbot in a real browser: it lists the page's tools and calls them, with no WebMCP
 * anywhere. The site is one page with a client-side route, and its own Buy button.
 */
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PageTool, ToolResult } from '../src/index';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';

const buy = {
  id: 'buy-cover',
  intent: 'create.order',
  tool: { name: 'buy_cover', description: 'Buy the cover' },
  start: '/buy',
  goal: { start: { marker: 'form' }, done: { marker: 'policy' } },
  steps: [
    { fill: 'zip', schema: { type: 'string', description: 'ZIP code' } },
    { confirm: 'pay' },
    { read: 'policy' },
  ],
};

const shop = `<!doctype html><body>
  <form data-stephook="form">
    <label>ZIP <input data-stephook="zip"></label>
    <button data-stephook="pay">Pay</button>
  </form>
  <script>
    document.querySelector('form').onsubmit = (event) => {
      event.preventDefault();
      event.target.outerHTML = '<p data-stephook="policy">P-7</p>';
    };
  </script>`;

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
               window.stephook = stephook;`
            : null,
      },
    ],
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

async function open(path: string) {
  const page = await browser.newPage();
  await page.route('https://shop.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: shop }),
  );
  await page.goto(`https://shop.example${path}`);
  await page.addScriptTag({ content: script });
  await page.evaluate((journey) => {
    const the = window as unknown as { stephook: Stephook; channels: unknown[] };
    the.channels = [];
    the.stephook.on('event', (event) => {
      if ('channel' in event) the.channels.push(event.channel);
    });
    the.stephook.init({ journeys: [journey as never] });
  }, buy);
  const list = () =>
    page.evaluate(async () =>
      (await (window as unknown as { stephook: Stephook }).stephook.tools()).map(
        ({ name }: PageTool) => name,
      ),
    );
  const call = (args: Record<string, unknown>): Promise<ToolResult> =>
    page.evaluate(
      (args) => (window as unknown as { stephook: Stephook }).stephook.callTool('buy_cover', args),
      args,
    );
  return { page, list, call };
}

describe("a page's own chatbot", () => {
  it('is given a tool on the page it starts on, and not elsewhere', async () => {
    const { page, list } = await open('/');
    expect(await list()).toEqual([]);
    await page.evaluate(() => history.pushState(null, '', '/buy'));
    expect(await list()).toEqual(['buy_cover']);
  });

  it('is answered at once where the user must say yes, and gets the result after', async () => {
    const { page, call, list } = await open('/buy');
    // This would never settle if the call waited for the user.
    expect(await call({ zip: '94103' })).toMatchObject({ status: 'waiting_for_confirmation' });
    expect(await page.inputValue('[data-stephook=zip]')).toBe('94103');
    expect(await call({ zip: '94103' })).toMatchObject({ status: 'waiting_for_confirmation' });

    await page.getByText('Pay').click();
    // The tool stays, wherever the user's yes took them, until the result has been told.
    await page.evaluate(() => history.pushState(null, '', '/done'));
    expect(await list()).toEqual(['buy_cover', 'buy_cover_status']);
    await expect
      .poll(() => call({ zip: '94103' }), { timeout: 3000 })
      .toEqual({
        status: 'completed',
        goal: 'met',
        results: { policy: 'P-7' },
        // Or an agent that was asked for a second one would take this for it.
        message:
          'This call did nothing: this is how the run before it ended. Call buy_cover again to start a new one.',
      });
    // The agent can ask again until the user goes elsewhere.
    expect(await list()).toEqual(['buy_cover_status']);
    await page.evaluate(() => history.pushState(null, '', '/account'));
    expect(await list()).toEqual([]);
  });

  it('asks only for what is missing while a run waits, and offers `replace`', async () => {
    const { page, call } = await open('/buy');
    const schema = () =>
      page.evaluate(async () => {
        const [tool] = await (window as unknown as { stephook: Stephook }).stephook.tools();
        const { required, properties } = tool!.inputSchema;
        return { required, names: Object.keys(properties) };
      });
    const before = await schema();
    expect(before.required).toEqual(['zip']);
    expect(before.names).not.toContain('replace');
    await call({ zip: '94103' });
    const during = await schema();
    expect(during.required).toEqual([]);
    expect(during.names).toContain('replace');
  });

  it('is counted as the bot, and needs no WebMCP', async () => {
    const { page, call } = await open('/buy');
    await call({ zip: '94103' });
    const { channels, context } = await page.evaluate(() => ({
      channels: [...new Set((window as unknown as { channels: unknown[] }).channels)],
      context: 'modelContext' in document,
    }));
    expect(channels).toEqual(['bot']);
    expect(context).toBe(false);
  });
});
