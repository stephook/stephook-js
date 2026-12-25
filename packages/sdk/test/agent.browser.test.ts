/**
 * Telling agents from people, in a real browser with real input. Each test hides the automation
 * flags the test browser itself sets, so it starts as a person would, then adds one signal.
 */
import { build } from 'rolldown';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Recognition, Recognizer } from '../src/agent';
import { browserType } from './engine.browser';

const ORIGIN = 'https://shop.example';
const source = JSON.stringify(new URL('../src/agent.ts', import.meta.url).pathname);
const PERSON =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36';

let script: string;
let browser: Browser;

beforeAll(async () => {
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page'
            ? `import { createRecognizer } from ${source};
               window.recognizer = createRecognizer();
               window.changes = 0;
               recognizer.subscribe(() => changes++);`
            : null,
      },
    ],
    write: false,
    platform: 'browser',
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
});

afterAll(() => browser?.close());

/** A page as a person's browser shows it: no automation flag, an ordinary user agent. */
async function open({ userAgent = PERSON, webdriver = false } = {}): Promise<Page> {
  const context = await browser.newContext({ userAgent });
  await context.addInitScript((flag) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => flag });
    for (const key of Object.keys(window)) {
      if (/^(cdc_|__playwright|__pw)/.test(key)) delete (window as never)[key];
    }
  }, webdriver);
  const tab = await context.newPage();
  await tab.route(`${ORIGIN}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
        <input id="zip" type="text"><input id="agree" type="checkbox">
        <button id="go" type="button">Go</button>
        <script>${script}</script>`,
    }),
  );
  await tab.goto(`${ORIGIN}/`);
  return tab;
}

const read = (tab: Page) =>
  tab.evaluate(() =>
    (window as never as { recognizer: { read(): Recognition } }).recognizer.read(),
  );

describe('a person', () => {
  it('who uses a mouse and types is human', async () => {
    const tab = await open();
    await tab.mouse.move(10, 10);
    await tab.locator('#zip').click();
    await tab.keyboard.type('94103', { delay: 90 });
    await tab.locator('#agree').click();
    await tab.locator('#go').click();
    expect(await read(tab)).toEqual({ agent: 'human', signals: [] });
    await tab.context().close();
  });

  it('who uses only the keyboard is human', async () => {
    const tab = await open();
    await tab.keyboard.press('Tab');
    await tab.keyboard.type('94103', { delay: 90 });
    await tab.keyboard.press('Tab');
    await tab.keyboard.press('Space');
    await tab.keyboard.press('Tab');
    await tab.keyboard.press('Enter');
    expect(await read(tab)).toEqual({ agent: 'human', signals: [] });
    await tab.context().close();
  });

  it('whose browser fills a field stays human: one kind of behaviour is not enough', async () => {
    const tab = await open();
    await tab.mouse.move(10, 10);
    await tab.locator('#zip').fill('94103');
    expect(await read(tab)).toEqual({ agent: 'human', signals: ['instant_fill'] });
    await tab.context().close();
  });

  it('whose browser fills a field with a keydown that has no key breaks nothing', async () => {
    const tab = await open();
    const errors: Error[] = [];
    tab.on('pageerror', (error) => errors.push(error));
    await tab.evaluate(() =>
      document.querySelector('#zip')!.dispatchEvent(new Event('keydown', { bubbles: true })),
    );
    expect((await read(tab)).agent).toBe('human');
    expect(errors).toEqual([]);
    await tab.context().close();
  });
});

describe('an agent', () => {
  it('that fills instantly and types like a machine is likely an agent', async () => {
    const tab = await open();
    await tab.locator('#zip').fill('9');
    await tab.locator('#zip').pressSequentially('4103', { delay: 0 });
    const { agent, signals } = await read(tab);
    expect(agent).toBe('likely_agent');
    expect(signals).toEqual(expect.arrayContaining(['instant_fill', 'machine_typing']));
    expect(await tab.evaluate(() => (window as never as { changes: number }).changes)).toBe(1);
    await tab.context().close();
  });

  it('whose browser says it is automated is likely an agent', async () => {
    const tab = await open({ webdriver: true });
    expect(await read(tab)).toEqual({ agent: 'likely_agent', signals: ['webdriver'] });
    await tab.context().close();
  });

  it('that names itself in its user agent is declared, by that name', async () => {
    const tab = await open({ userAgent: `${PERSON} Claude-User/1.0` });
    expect(await read(tab)).toEqual({
      agent: 'declared',
      name: 'Claude-User',
      signals: ['agent_user_agent'],
    });
    await tab.context().close();
  });

  it("that calls a journey's tool is declared from that event on, and a run's end says why", async () => {
    const tab = await open();
    const stamps = await tab.evaluate(() => {
      const { recognizer } = window as never as { recognizer: Recognizer };
      return [
        recognizer.stamp({ type: 'tool_call', channel: 'url' }),
        recognizer.stamp({ type: 'tool_call', channel: 'webmcp' }),
        recognizer.stamp({ type: 'run_ended' }),
      ];
    });
    expect(stamps).toEqual([
      { agent: 'human' },
      { agent: 'declared' },
      { agent: 'declared', agentSignals: ['webmcp_call'] },
    ]);
    await tab.context().close();
  });

  it('that dispatches events from script is told by them', async () => {
    const tab = await open();
    await tab.evaluate(() => {
      const zip = document.querySelector<HTMLInputElement>('#zip')!;
      zip.value = '94103';
      zip.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const { agent, signals } = await read(tab);
    expect(signals).toEqual(['untrusted_events', 'instant_fill']);
    expect(agent).toBe('likely_agent');
    await tab.context().close();
  });
});
