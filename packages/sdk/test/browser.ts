/** Runs the SDK in a real browser (Chromium unless STEPHOOK_BROWSER says otherwise): what the observer reads (events, layout, names) needs a browser. */
import { type Journey, type JourneyData } from '@stephook/protocol';
import type { Browser, Page } from 'playwright';
import { afterEach } from 'vitest';
import { build } from 'rolldown';
import type { SentEvent } from '../src/events';
import { browserType } from './engine.browser';
import { expectValid } from './valid';

const ORIGIN = 'https://shop.example';
const source = (path: string) =>
  JSON.stringify(new URL(`../src/${path}`, import.meta.url).pathname);

/** The SDK as `src/browser.ts` puts it together, with an adapter the test plays. */
const entry = `
  import { engine } from ${source('engine/index.ts')};
  import { createObserver } from ${source('observer/index.ts')};
  import { createStephook } from ${source('shell.ts')};
  window.events = [];
  window.sent = [];
  window.start = (journey) => {
    // The test is the code that performs: it gets what a call gets, and never answers.
    const adapter = {
      name: 'webmcp',
      attach: (_, context) => void context.perform({}, new AbortController().signal),
      detach() {},
    };
    const performer = {
      perform: ({ context }) => new Promise(() => (window.adapter = context)),
    };
    const stephook = createStephook({
      engine,
      observer: createObserver(),
      adapters: { webmcp: async () => adapter },
      performer: async () => performer,
      createBundle: () => ({ get() {}, halted: () => false, subscribe() {}, refresh: async () => {} }),
    });
    // As they are, to check each against the event format.
    stephook.on('event', ({ error, ...event }) => window.sent.push(event));
    stephook.on('event', ({ at, journeyId, journeyVersion, runId, schemaVersion, eventId, pageVisitId, source, sdkVersion, install, intent, ...event }) =>
      window.events.push({ ...event, ...(event.error && { error: String(event.error) }) }));
    stephook.init();
    window.stop = stephook[Symbol.for('stephook.register')](journey);
  };
`;

let browser: Browser | undefined;
let script: string | undefined;

export async function launch() {
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) => (id === 'page' ? entry : null),
      },
    ],
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
  // The first page in an engine is the slow one. Pay for it here, not in the first test.
  await (await browser.newPage()).close();
}

// Every test opens its own page. Closed only with the browser, 44 of them made Firefox on a CI
// runner take over 30 seconds to quit, and the file's `afterAll(close)` hook timed out. A page is
// closed once its test is over instead, so quitting has nothing left to wait for.
const pages = new Set<Page>();
afterEach(async () => {
  const open = [...pages];
  pages.clear();
  await Promise.all(open.map((page) => page.close().catch(() => undefined)));
});

export const close = () => browser?.close();

export type Recorded = Omit<SentEvent, 'at'>;

/** A page with this body, the journey attached. */
export async function open(body: string, journey: JourneyData, { clock = false } = {}) {
  const page: Page = await browser!.newPage({ viewport: { width: 800, height: 600 } });
  pages.add(page);
  if (clock) await page.clock.install();
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: `<!doctype html><body>${body}</body>` }),
  );
  await page.goto(`${ORIGIN}/`);
  await page.addScriptTag({ content: script! });
  await page.evaluate((each) => (window as unknown as Shop).start(each), journey as never);

  const events = async () => {
    expectValid(await page.evaluate(() => (window as unknown as Shop).sent));
    return page.evaluate(() => (window as unknown as Shop).events);
  };
  const until = async (type: string) => {
    await page.waitForFunction(
      (wanted) => (window as unknown as Shop).events.some((event) => event.type === wanted),
      type,
      { timeout: 5000 },
    );
    return events();
  };
  return {
    page,
    events,
    until,
    /** Each step as `step cause`, then the run's path and goal. */
    async story() {
      return (await events()).flatMap((event) => {
        if (event.type === 'transition') return [`${event.stepId} ${event.cause}`];
        if (event.type === 'step_error' && event.errorKind === 'rejected')
          return [`${event.stepId} rejected`];
        if (event.type === 'run_ended') return [`= ${event.path} ${event.goal}`];
        return event.type === 'sdk_error' ? [`! ${event.error}`] : [];
      });
    },
    /** The run's current state, as an adapter sees it. */
    run: () =>
      page.evaluate(() => (window as unknown as Shop).adapter.run()?.snapshot()) as Promise<
        { value: string; context: Record<string, unknown> } | undefined
      >,
    /** Runs script on the page as the adapter, tagged. */
    act: (body: string) =>
      page.evaluate((code) => {
        (window as unknown as Shop).adapter.act(() => void new Function(code)());
      }, body),
  };
}

interface Shop {
  start(journey: Journey): void;
  stop(): void;
  events: Recorded[];
  sent: unknown[];
  adapter: {
    run(): { snapshot(): unknown } | undefined;
    act(action: () => void): void;
    startCall(): () => void;
  };
}
