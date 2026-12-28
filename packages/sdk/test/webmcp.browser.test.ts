/**
 * The whole SDK in a real browser: an agent calls the tool, the adapter acts, the observer follows.
 * Every test runs against the official polyfill, and in Chromium also against the browser's own
 * WebMCP, so the adapter is held to the same answers on both.
 */
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Performs } from '../src/dev-hook';
import type { CallResult } from '../src/perform/result';
import { browserType } from './engine.browser';

const journey = {
  id: 'get-quote',
  intent: 'check.quote',
  tool: { name: 'get_quote', description: 'Get a quote' },
  expose: ['webmcp'],
  goal: { start: { marker: 'form' }, done: { marker: 'result' } },
  steps: [
    { fill: 'zip', schema: { type: 'string', description: 'ZIP code' } },
    { choose: 'plan', schema: { type: 'string', description: 'Plan' } },
    { click: 'send' },
    { read: 'price' },
  ],
};

/** Below the fold, with its radio buttons hidden behind styled labels, as many sites have them. */
const shop = `<!doctype html><body>
  <div style="height: 2000px">Car insurance</div>
  <form data-stephook="form" novalidate>
    <label>ZIP <input data-stephook="zip" aria-describedby="zip-error"></label>
    <p id="zip-error"></p>
    <fieldset data-stephook="plan"><legend>Plan</legend>
      <label><input style="display: none" type="radio" name="plan" value="basic">Basic</label>
      <label><input style="display: none" type="radio" name="plan" value="full">Full</label>
    </fieldset>
    <button data-stephook="send">Send</button>
  </form>
  <script>
    const $ = (marker) => document.querySelector('[data-stephook=' + marker + ']');
    $('form').onsubmit = (event) => {
      event.preventDefault();
      const ok = /^\\d{5}$/.test($('zip').value);
      $('zip').setAttribute('aria-invalid', String(!ok));
      document.getElementById('zip-error').textContent = ok ? '' : 'Enter a 5-digit ZIP code.';
      if (!ok) return;
      const plan = new FormData($('form')).get('plan');
      $('form').outerHTML =
        '<b data-stephook="price">' + plan + ': $82</b><p data-stephook="result">Done</p>';
    };
  </script>`;

/** The same journey with the site's own Send button as the step where the user commits. */
const buying = {
  ...journey,
  steps: [journey.steps[0], journey.steps[1], { confirm: 'send' }, journey.steps[3]],
};

/** What answers the agent: the polyfill everywhere, and Chromium's own WebMCP where it has one. */
const bindings = [
  { binding: 'polyfill', args: [] as string[] },
  ...(browserType.name() === 'chromium'
    ? [{ binding: 'native', args: ['--enable-features=WebMCP'] }]
    : []),
];

const browsers = new Map<string, Browser>();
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
  for (const { binding, args } of bindings) {
    const browser = await browserType.launch({ args });
    browsers.set(binding, browser);
    // The first page in an engine is the slow one. Pay for it here, not in the first test.
    await (await browser.newPage()).close();
  }
}, 60_000);
afterAll(() => Promise.all([...browsers.values()].map((browser) => browser.close())));

interface Heard {
  type: string;
  channel?: string;
  stepId?: string;
  cause?: string;
  path?: string;
  goal?: string;
  binding?: string;
}

async function open(binding: string, the: object = journey) {
  const page = await browsers.get(binding)!.newPage({ viewport: { width: 800, height: 600 } });
  await page.route('https://shop.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: shop }),
  );
  await page.goto('https://shop.example/');
  await page.addScriptTag({ content: script });
  await page.evaluate(
    (the) =>
      new Promise<void>((resolve) => {
        const shop = window as unknown as {
          heard: Heard[];
          stephook: {
            on(type: string, handler: (event: Heard) => void): void;
            init(options: object): void;
          };
        };
        shop.heard = [];
        shop.stephook.on('event', (event) => shop.heard.push(event));
        shop.stephook.on('connection', () => resolve());
        shop.stephook.init({ journeys: [the] });
      }),
    the,
  );
  const heard = () => page.evaluate(() => (window as unknown as { heard: Heard[] }).heard);
  /** Performs the journey from the page's own code, with no adapter between. */
  const perform = (input: object) =>
    page.evaluate(
      (args) =>
        (window as unknown as { stephook: Performs }).stephook[Symbol.for('stephook.perform')]!(
          'get-quote',
          args,
        ),
      input,
    );
  const call = (input: object) =>
    page.evaluate(async (args) => {
      const agent = (document as unknown as { modelContext: Agent }).modelContext;
      const [tool] = await agent.getTools();
      return JSON.parse(await agent.executeTool(tool, args)) as CallResult;
    }, input);
  return { page, call, heard, perform };
}

interface Agent {
  getTools(): Promise<unknown[]>;
  executeTool(tool: unknown, input: object): Promise<string>;
}

describe.each(bindings)('an agent calling the tool, answered by the $binding', ({ binding }) => {
  const start = (the?: object) => open(binding, the);

  it('is answered by what the test means to check', async () => {
    const { heard } = await start();
    expect((await heard()).find(({ type }) => type === 'connection')).toMatchObject({ binding });
  });

  it('is told what the site refused, then gets the price', async () => {
    const { call } = await start();
    expect(await call({ zip: '941', plan: 'full' })).toMatchObject({
      status: 'rejected',
      error: { argument: 'zip', message: 'Enter a 5-digit ZIP code.' },
    });
    expect(await call({ zip: '94103', plan: 'full' })).toEqual({
      status: 'completed',
      goal: 'met',
      results: { price: 'full: $82' },
    });
  });

  it('ignores a hidden copy of a field, and waits while a visible one is there', async () => {
    const { page, call } = await start();
    await page.evaluate(() =>
      document.body.insertAdjacentHTML(
        'afterbegin',
        '<input data-stephook="plan" hidden><input data-stephook="zip" id="copy">',
      ),
    );
    const answer = call({ zip: '94103', plan: 'basic' });
    await page.waitForTimeout(400);
    const values = await page
      .locator('[data-stephook=zip]')
      .evaluateAll((all) => all.map((each) => (each as HTMLInputElement).value));
    expect(values).toEqual(['', '']);
    await page.evaluate(() => document.getElementById('copy')!.remove());
    expect(await answer).toMatchObject({ status: 'completed', goal: 'met' });
  });

  it('can do nothing while a banner covers the page, and goes on once it is gone', async () => {
    const { page, call } = await start();
    await page.evaluate(() => {
      const banner = document.createElement('div');
      banner.id = 'banner';
      banner.style.cssText = 'position: fixed; inset: 0; background: white';
      document.body.append(banner);
    });
    const answer = call({ zip: '94103', plan: 'basic' });
    await page.waitForTimeout(400);
    expect(await page.inputValue('[data-stephook=zip]')).toBe('');
    await page.evaluate(() => document.getElementById('banner')!.remove());
    expect(await answer).toMatchObject({ status: 'completed', goal: 'met' });
  });

  it('is told the run waits for confirmation, and gets the result once the user has confirmed', async () => {
    const { page, call } = await start(buying);
    const waiting = await call({ zip: '94103', plan: 'full' });
    expect(waiting).toMatchObject({ status: 'waiting_for_confirmation' });
    expect(waiting.message).toContain('waiting for confirmation on the page');
    // The form is filled, and nothing has pressed the site's button.
    expect(await page.inputValue('[data-stephook=zip]')).toBe('94103');
    expect(await page.locator('[data-stephook=price]').count()).toBe(0);

    await page.getByText('Send').click();
    // The run went on to its end while the agent was away. The next call says how it went.
    await expect
      .poll(() => call({ zip: '94103', plan: 'full' }), { timeout: 3000 })
      .toEqual({
        status: 'completed',
        goal: 'met',
        results: { price: 'full: $82' },
        message:
          'This call did nothing: this is how the run before it ended. Call get_quote again to start a new one.',
      });
  });

  it('does what a call of perform does: the same steps, path and goal, on another channel', async () => {
    const args = { zip: '94103', plan: 'basic' };
    const story = (events: Heard[]) =>
      events.flatMap(({ type, stepId, cause, path, goal }) => {
        if (type === 'transition') return [`${stepId} ${cause}`];
        return type === 'run_ended' ? [`= ${path} ${goal}`] : [];
      });
    const channels = (events: Heard[]) => [
      ...new Set(events.flatMap(({ channel }) => (channel === undefined ? [] : [channel]))),
    ];

    const tool = await start();
    const answered = await tool.call(args);
    const code = await start();
    const returned = await code.perform(args);

    // The run's id is for whoever reads the events. An agent is not sent it.
    const { runId, ...same } = returned as { runId?: string };
    expect(answered).toEqual(same);
    const runOf = async (heard: () => Promise<{ type: string; runId?: string }[]>) =>
      (await heard()).find(({ type }) => type === 'run_started')?.runId;
    expect(runId).toBe(await runOf(code.heard));
    expect((await tool.heard()).find(({ type }) => type === 'tool_call')).toMatchObject({
      runId: await runOf(tool.heard),
    });
    expect(story(await tool.heard())).toEqual(story(await code.heard()));
    expect(story(await tool.heard())).toEqual([
      'zip done',
      'plan done',
      'send done',
      'price done',
      '= completed met',
    ]);
    expect(channels((await tool.heard()).filter(({ type }) => type !== 'tool_call'))).toEqual([
      'webmcp',
    ]);
    expect(channels(await code.heard())).toEqual(['bot']);
  });
});
