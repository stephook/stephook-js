/**
 * The whole SDK in a real browser, with no WebMCP and no polyfill: the journey is performed by id,
 * the steps are done on the real page, and the observer follows as it follows anyone.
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

/** Not offered to any adapter: nothing here names a protocol. */
const journey = {
  id: 'book-visit',
  intent: 'create.appointment',
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } },
    { choose: 'service', schema: { type: 'string', enum: ['cut', 'colour'] } },
    { click: 'next' },
    { confirm: 'book' },
    { read: 'reference' },
  ],
};

const shop = `<!doctype html><body>
  <form data-stephook="form" novalidate>
    <label>Day <input data-stephook="day" aria-describedby="day-error"></label>
    <p id="day-error"></p>
    <label>Service <select data-stephook="service">
      <option value=""><option value="cut">Cut<option value="colour">Colour</select></label>
    <button data-stephook="next">Next</button>
  </form>
  <script>
    window.shopOf = () => window;
    window.heard = [];
    for (const type of ['input', 'change', 'click', 'focusin']) {
      document.addEventListener(type, (event) => window.heard.push(type), true);
    }
    const $ = (marker) => document.querySelector('[data-stephook=' + marker + ']');
    $('form').onsubmit = (event) => {
      event.preventDefault();
      const ok = $('day').value >= '2027';
      $('day').setAttribute('aria-invalid', String(!ok));
      document.getElementById('day-error').textContent = ok ? '' : 'Pick a day that is still to come.';
      if (!ok) return;
      $('form').outerHTML =
        '<div data-stephook="book"><button data-stephook="book-approve">Book it</button>' +
        '<button data-stephook="book-decline">Not now</button></div>';
      $('book-approve').onclick = () => {
        $('book').outerHTML =
          '<p>Reference <b data-stephook="reference">R-204</b></p><p data-stephook="booked">Booked</p>';
      };
      $('book-decline').onclick = () => $('book').remove();
    };
  </script>`;

interface Shop {
  stephook: Stephook;
  events: SentEvent[];
  heard: string[];
  result?: PerformResult;
}
const shopOf = () => window as unknown as Shop;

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
  await (await browser.newPage()).close();
}, 60_000);
afterAll(() => browser?.close());

const args = { day: '2027-03-01', service: 'cut' };

async function open(init: Record<string, unknown> = {}) {
  const page: Page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.route('https://shop.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: shop }),
  );
  await page.goto('https://shop.example/');
  await page.addScriptTag({ content: script });
  await page.evaluate(
    ([each, options]) => {
      const shop = window as unknown as Shop;
      shop.events = [];
      shop.stephook.on('event', (event) => shop.events.push(event as never));
      shop.stephook.init({ journeys: [each as never], ...options });
    },
    [journey, init] as const,
  );
  /** Starts a call and leaves it running: its result lands in `window.result`. */
  const start = (input: unknown, channel?: 'bot' | 'test') =>
    page.evaluate(
      ([given, tag]) => {
        const shop = window as unknown as Shop;
        delete shop.result;
        void (shop.stephook as never as Performs)[Symbol.for('stephook.perform')]!(
          'book-visit',
          given as never,
          tag ? { channel: tag } : undefined,
        ).then((result) => (shop.result = result));
      },
      [input, channel] as const,
    );
  const result = () => page.evaluate(() => shopOf().result);
  const finished = async () => {
    await expect.poll(result, { timeout: 8000 }).toBeDefined();
    return (await result())!;
  };
  const events = async (type: string) => {
    const all = await page.evaluate(() => shopOf().events);
    expectValid(all);
    return all.filter((event) => event.type === type);
  };
  return { page, start, result, finished, events };
}

describe('perform, on a page with no WebMCP', { timeout: 20_000 }, () => {
  it('does the steps, waits at the confirmation, and ends completed and met once the user approves', async () => {
    const { page, start, result, finished, events } = await open();
    expect(await page.evaluate(() => 'modelContext' in navigator)).toBe(false);
    await start(args);
    await page.getByText('Book it').waitFor();
    // Only the user answers. The call waits, and has not touched the control.
    await page.waitForTimeout(300);
    expect(await result()).toBeUndefined();
    await page.getByText('Book it').click();
    const runId = (await events('run_started'))[0]?.runId;
    expect(runId).toBeTruthy();
    expect(await finished()).toEqual({
      status: 'completed',
      // The same id as in the run's events.
      runId,
      goal: 'met',
      results: { reference: 'R-204' },
    });
    expect(await page.evaluate(() => 'modelContext' in navigator)).toBe(false);

    // The run is tagged with what drove it, and each step with whether a person's own input did it.
    expect(await events('run_started')).toMatchObject([{ channel: 'bot' }]);
    expect(await events('run_ended')).toMatchObject([
      { channel: 'bot', path: 'completed', goal: 'met' },
    ]);
    const steps = await events('transition');
    expect(steps.map(({ stepId, cause, isTrusted }) => `${stepId} ${cause} ${isTrusted}`)).toEqual([
      'day done false',
      'service done false',
      'next done false',
      'book approved true',
      'reference done undefined',
    ]);
  });

  it('ends declined when the user says no', async () => {
    const { page, start, finished } = await open();
    await start(args, 'test');
    await page.getByText('Not now').click();
    expect(await finished()).toMatchObject({ status: 'declined', goal: 'unknown' });
  });

  it('touches nothing when an argument is wrong', async () => {
    const { page, start, finished, events } = await open();
    await page.evaluate(() => (shopOf().heard = []));
    await start({ ...args, service: 'perm' });
    expect(await finished()).toMatchObject({
      status: 'not_run',
      error: { kind: 'invalid_arguments', argument: 'service' },
    });
    await start({ service: 'cut' });
    expect(await finished()).toMatchObject({ error: { argument: 'day' } });
    expect(await page.evaluate(() => shopOf().heard)).toEqual([]);
    expect(await page.inputValue('[data-stephook=day]')).toBe('');
    expect(await events('run_started')).toEqual([]);
  });

  it("returns the site's message for a refused value, and goes on when called with a better one", async () => {
    const { page, start, finished } = await open();
    await start({ ...args, day: '2020-01-01' });
    expect(await finished()).toMatchObject({
      status: 'rejected',
      error: { kind: 'rejected', argument: 'day', message: 'Pick a day that is still to come.' },
    });
    await start(args);
    await page.getByText('Book it').click();
    expect(await finished()).toMatchObject({ status: 'completed', goal: 'met' });
  });

  it('stops when its signal says so, leaves the run, and a later call rejoins it', async () => {
    const { page, start, finished, events } = await open();
    await page.evaluate((given) => {
      const shop = window as unknown as Shop;
      const stop = new AbortController();
      void (shop.stephook as never as Performs)[Symbol.for('stephook.perform')]!(
        'book-visit',
        given,
        { signal: stop.signal },
      ).then((result) => (shop.result = result));
      (shop as unknown as { stop: AbortController }).stop = stop;
    }, args);
    await page.getByText('Book it').waitFor();
    await page.evaluate(() => (shopOf() as unknown as { stop: AbortController }).stop.abort());
    expect(await finished()).toMatchObject({ status: 'not_run', error: { kind: 'cancelled' } });
    expect(await events('run_ended')).toEqual([]);
    await start({});
    await page.getByText('Book it').click();
    expect(await finished()).toMatchObject({ status: 'completed', goal: 'met' });
    expect(await events('run_started')).toHaveLength(1);
  });

  it('tags a run that nobody performed as page', async () => {
    const { page, events } = await open();
    await page.getByLabel('Day').fill('2027-03-01');
    await page.getByLabel('Service').selectOption('cut');
    await page.getByText('Next').click();
    await page.getByText('Book it').click();
    await expect
      .poll(() => events('run_ended'))
      .toMatchObject([{ channel: 'page', path: 'completed' }]);
    expect(await events('run_started')).toMatchObject([{ channel: 'page' }]);
  });

  it('says why a journey that is not registered is not performed', async () => {
    const { page } = await open();
    const perform = (id: string) =>
      page.evaluate(
        (each) =>
          (shopOf().stephook as never as Performs)[Symbol.for('stephook.perform')]!(each, {}),
        id,
      );
    expect(await perform('no-such')).toMatchObject({
      status: 'not_run',
      error: { kind: 'not_registered' },
    });
  });
});
