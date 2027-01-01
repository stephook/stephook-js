/**
 * `stephook.wrap` in a browser, in each library the docs name. The library is the real one, in
 * Chromium, and runs its own loop. Only the network is a stand-in: the company's server with its
 * model, and StepHook.
 */
import type { SiteBundle } from '@stephook/protocol';
import { chromium, type Browser, type Page } from 'playwright';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestPage } from '../pages/index';
import type { Json } from './providers';

declare const page: TestPage;

const NAME = 'track_order';
const CODE = 'In the code: finds an order.';
const PUBLISHED = 'Published: finds where an order is.';

interface Library {
  /** It catches what the function throws, and tells the model itself: we see a call that worked. */
  hidesErrors?: true;
  /** It copies the descriptions when the chat starts, so the docs say to await `init` first. */
  readsOnce?: true;
}

const libraries: Record<string, Library> = {
  'own-loop': {},
  copilotkit: {},
  'assistant-ui': { readsOnce: true },
  'tanstack-ai': {},
  'openai-realtime': { readsOnce: true, hidesErrors: true },
};

/** On this machine, where the SDK takes a file that nobody signed. */
const ORIGIN = 'http://localhost:5190';
const bundle: SiteBundle = {
  site: 'us1_abcdefghij0123456789',
  environment: 'production',
  version: 2,
  configHash: 'a'.repeat(64),
  publishedAt: '2027-01-01T00:00:00.000Z',
  ingest: 'http://127.0.0.1:3031/v1/events',
  journeys: [],
  tools: [{ name: NAME, description: PUBLISHED }],
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
};

let browser: Browser;
let files: Map<string, string>;

beforeAll(async () => {
  const [made] = await Promise.all([
    build({
      configFile: false,
      logLevel: 'error',
      root: new URL('..', import.meta.url).pathname,
      define: { 'process.env.NODE_ENV': '"production"' },
      oxc: { jsx: { development: false } },
      build: {
        write: false,
        minify: false,
        rolldownOptions: { input: 'pages/index.ts', output: { entryFileNames: 'index.js' } },
      },
    }),
    chromium.launch().then((launched) => (browser = launched)),
  ]);
  const { output } = made as Rolldown.RolldownOutput;
  files = new Map(
    output.map((each) => [`/${each.fileName}`, 'code' in each ? each.code : String(each.source)]),
  );
}, 120_000);
afterAll(() => browser?.close());

const sse = (events: Json[], end = '') => ({
  contentType: 'text/event-stream',
  headers: { 'x-vercel-ai-ui-message-stream': 'v1' },
  body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + end,
});

const input = { id: 'A1' };
/** The company's server: its model calls the first tool it is offered, then says "ok". */
const servers: Record<string, (body: Json) => Json> = {
  'own-loop': ({ messages, tools }) => ({
    contentType: 'application/json',
    body: JSON.stringify(
      messages.at(-1).role === 'tool' ? { text: 'ok' } : { call: { name: tools[0].name, input } },
    ),
  }),
  'ag-ui': ({ threadId, runId, messages, tools }) => {
    const toolCallId = `c${messages.length}`;
    return sse([
      { type: 'RUN_STARTED', threadId, runId },
      ...(messages.at(-1).role === 'tool'
        ? [
            { type: 'TEXT_MESSAGE_START', messageId: runId, role: 'assistant' },
            { type: 'TEXT_MESSAGE_CONTENT', messageId: runId, delta: 'ok' },
            { type: 'TEXT_MESSAGE_END', messageId: runId },
          ]
        : [
            { type: 'TOOL_CALL_START', toolCallId, toolCallName: tools[0].name },
            { type: 'TOOL_CALL_ARGS', toolCallId, delta: JSON.stringify(input) },
            { type: 'TOOL_CALL_END', toolCallId },
          ]),
      { type: 'RUN_FINISHED', threadId, runId },
    ]);
  },
  'ui-messages': ({ messages, tools }) => {
    const last = messages.at(-1);
    return sse(
      [
        { type: 'start', messageId: last.role === 'assistant' ? last.id : `m${messages.length}` },
        { type: 'start-step' },
        ...(last.role === 'assistant'
          ? [
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: 'ok' },
              { type: 'text-end', id: 't' },
            ]
          : [
              {
                type: 'tool-input-available',
                toolCallId: `c${messages.length}`,
                toolName: Object.keys(tools)[0],
                input,
              },
            ]),
        { type: 'finish-step' },
        { type: 'finish' },
      ],
      'data: [DONE]\n\n',
    );
  },
};

/** OpenAI's voice API, as far as one text message goes. */
function voice(body: Json, send: (event: Json) => void, offered: Json[]) {
  const respond = (item: Json) => {
    send({ type: 'response.created', event_id: 'e', response: { id: 'r', object: 'response' } });
    if (item.type === 'function_call') {
      send({
        type: 'response.output_item.done',
        event_id: 'e',
        response_id: 'r',
        output_index: 0,
        item,
      });
    } else {
      send({
        type: 'response.output_text.done',
        event_id: 'e',
        response_id: 'r',
        item_id: 'm',
        output_index: 0,
        content_index: 0,
        text: 'ok',
      });
    }
    send({
      type: 'response.done',
      event_id: 'e',
      response: { id: 'r', object: 'response', status: 'completed', output: [item] },
    });
  };
  if (body.type === 'session.update') {
    if (body.session.tools) offered.push(body.session.tools);
    send({ type: 'session.updated', event_id: 'e', session: body.session });
  }
  if (body.type === 'response.create') {
    respond(
      offered.at(-1)!.answered
        ? { type: 'message', id: 'm', role: 'assistant', status: 'completed', content: [] }
        : {
            type: 'function_call',
            id: 'f1',
            call_id: 'c1',
            name: NAME,
            arguments: JSON.stringify(input),
            status: 'completed',
          },
    );
  }
  if (body.item?.type === 'function_call_output') offered.at(-1)!.answered = true;
}

async function open(late?: Promise<unknown>) {
  const context = await browser.newContext();
  const tab: Page = await context.newPage();
  const events: Json[] = [];
  /** The tools each request offered the model. */
  const offered: Json[] = [];
  const bodies: string[] = [];
  const errors: string[] = [];
  tab.on('pageerror', (error) => errors.push(String(error)));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*' };
    if (url.port === '4319') {
      await late;
      return route.fulfill({ json: bundle, headers });
    }
    if (url.port === '3031') {
      events.push(...(JSON.parse(route.request().postData()!) as Json).events);
      return route.fulfill({ status: 204, headers });
    }
    if (url.origin !== ORIGIN) return route.abort();
    const api = /^\/api\/(.*)$/.exec(url.pathname)?.[1];
    if (api) {
      const body = JSON.parse(route.request().postData()!) as Json;
      bodies.push(JSON.stringify(body));
      offered.push(
        Array.isArray(body.tools)
          ? body.tools.map(({ name, description }: Json) => ({ name, description }))
          : Object.entries(body.tools as Json).map(([name, { description }]) => ({
              name,
              description,
            })),
      );
      return route.fulfill(servers[api]!(body));
    }
    if (url.pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><body><script type="module" src="/index.js"></script></body>',
      });
    }
    const code = files.get(url.pathname);
    return code === undefined
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: 'text/javascript', body: code });
  });
  await context.routeWebSocket(/api\.openai\.com/, (socket) => {
    const sessions: Json[] = [];
    socket.onMessage((text) => {
      bodies.push(String(text));
      voice(
        JSON.parse(String(text)) as Json,
        (event) => socket.send(JSON.stringify(event)),
        sessions,
      );
      offered.length = 0;
      offered.push(
        ...sessions.map((tools) =>
          tools.map(({ name, description }: Json) => ({ name, description })),
        ),
      );
    });
    socket.send(JSON.stringify({ type: 'session.created', event_id: 'e', session: {} }));
  });
  await tab.goto(ORIGIN);
  await tab.waitForFunction(() => 'page' in window);
  return {
    tab,
    offered,
    bodies,
    errors,
    /** What StepHook got. The page sends what waits when it is put away. */
    async counts() {
      await tab.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect.poll(() => events.length).toBeGreaterThan(0);
      await context.close();
      return events.filter(({ type }) => type === 'tool_ran');
    },
  };
}

describe.each(Object.entries(libraries))(
  '%s',
  (library, { hidesErrors, readsOnce }) => {
    it('tells the model the published words, runs your function and counts it', async () => {
      const { tab, offered, bodies, errors, counts } = await open();
      await tab.evaluate((name) => page.start(name), library);
      await tab.evaluate(() => page.ask!());
      expect(offered.at(-1)).toEqual([{ name: NAME, description: PUBLISHED }]);
      expect(bodies.join()).not.toContain(CODE);
      expect(bodies.some((body) => body.includes('shipped'))).toBe(true);
      expect(await tab.evaluate(() => page.given)).toEqual([expect.objectContaining(input)]);
      expect(errors).toEqual([]);
      expect(await counts()).toEqual([
        expect.objectContaining({
          toolName: NAME,
          status: 'completed',
          channel: 'bot',
          bundleVersion: 2,
        }),
      ]);
    });

    it('counts a function that fails', async () => {
      const { tab, counts } = await open();
      await tab.evaluate((name) => page.start(name, { fails: true }), library);
      await tab.evaluate(() => void page.ask!().catch(() => undefined));
      await tab.waitForFunction(() => page.given.length > 0);
      const status = hidesErrors ? 'completed' : 'failed';
      expect(await counts()).toEqual([expect.objectContaining({ toolName: NAME, status })]);
    });

    it('goes on when a tool answers without running', async () => {
      const { tab, bodies } = await open();
      await tab.evaluate((name) => page.start(name, { noop: true }), library);
      await tab.evaluate(() => page.ask!());
      expect(await tab.evaluate(() => page.given)).toEqual([]);
      expect(bodies.some((body) => body.includes('Nothing was done.'))).toBe(true);
      await tab.context().close();
    });

    it(`${readsOnce ? 'keeps your own words' : 'takes the published words'} when they load after the chat has started`, async () => {
      let load = () => {};
      const { tab, offered } = await open(new Promise<void>((resolve) => (load = resolve)));
      await tab.evaluate((name) => page.start(name, { wait: false }), library);
      load();
      await tab.evaluate(() => page.ready);
      await tab.evaluate(() => page.ask!());
      const description = readsOnce ? CODE : PUBLISHED;
      expect(offered.at(-1)).toEqual([{ name: NAME, description }]);
      await tab.context().close();
    });
  },
  20_000,
);
