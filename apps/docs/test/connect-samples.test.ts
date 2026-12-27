/**
 * The samples of "Connect your agent" run as a reader would run them: each one's own SDK, a real page
 * and the page's own tool. Only the model is a stand-in, so no key is needed: it answers in the
 * provider's own format, and what the SDK sent it is checked.
 */
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { MockLanguageModelV4 } from 'ai/test';
import { build } from 'rolldown';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';

type Json = Record<string, unknown>;
type Post = (request: Request) => Promise<Response>;

const journey = {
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
const parameters = {
  type: 'object',
  properties: { zip: { type: 'string', description: 'ZIP code' } },
  required: ['zip'],
  additionalProperties: false,
};
const args = { zip: '94103' };

const shop = `<!doctype html><body><div id="chat"></div>
  <form id="shop" data-stephook="form">
    <label>ZIP <input data-stephook="zip"></label>
    <button data-stephook="pay">Pay</button>
  </form>
  <script>
    document.querySelector('#shop').onsubmit = (event) => {
      event.preventDefault();
      event.target.outerHTML = '<p data-stephook="policy">P-7</p>';
    };
  </script>`;

const sample = (file: string) =>
  JSON.stringify(fileURLToPath(new URL(`../src/samples/connect/${file}`, import.meta.url)));
const entries = {
  chat: `import { stephook } from '@stephook/sdk/browser';
    import { chat } from ${sample('google-chat.ts')};
    stephook.init({ journeys: [${JSON.stringify(journey)}] });
    window.ask = chat;
    window.ended = new Promise((resolve) => stephook.on('run_ended', resolve));`,
  react: `import { stephook } from '@stephook/sdk/browser';
    import { createElement } from 'react';
    import { createRoot } from 'react-dom/client';
    import { Chat } from ${sample('vercel-chat.tsx')};
    stephook.init({ journeys: [${JSON.stringify(journey)}] });
    window.ended = new Promise((resolve) => stephook.on('run_ended', resolve));
    createRoot(document.querySelector('#chat')).render(createElement(Chat));`,
};

let browser: Browser;
const scripts = {} as Record<keyof typeof entries, string>;
beforeAll(async () => {
  for (const name of ['chat', 'react'] as const) {
    const id = fileURLToPath(new URL(`./${name}.entry.js`, import.meta.url));
    const { output } = await build({
      input: id,
      plugins: [
        {
          name: 'entry',
          resolveId: (each) => (each === id ? id : null),
          load: (each) => (each === id ? entries[name] : null),
        },
      ],
      platform: 'browser',
      // Astro's TypeScript settings leave JSX as it is.
      tsconfig: false,
      transform: { define: { 'process.env.NODE_ENV': '"production"' } },
      // The libraries' own `use client` lines mean nothing here.
      checks: { moduleLevelDirective: false },
      write: false,
      output: { format: 'iife', codeSplitting: false },
    });
    scripts[name] = output[0].code;
  }
  browser = await chromium.launch();
}, 60_000);
afterAll(() => browser?.close());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete (globalThis as Json).AI_SDK_DEFAULT_PROVIDER;
});

async function open(script: string, post: Post): Promise<Page> {
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  await page.route('https://shop.example/**', async (route) => {
    const request = route.request();
    if (!request.url().endsWith('/api/chat')) {
      return route.fulfill({ contentType: 'text/html', body: shop });
    }
    const answer = await post(
      new Request(request.url(), { method: 'POST', body: request.postData()! }),
    );
    return route.fulfill({
      status: answer.status,
      headers: Object.fromEntries(answer.headers),
      body: await answer.text(),
    });
  });
  await page.goto('https://shop.example/buy');
  await page.addScriptTag({ content: script });
  return page;
}

/** Answers the SDK's requests in turn, and keeps what it sent. */
function provider(host: string, answers: Json[]): Json[] {
  const sent: Json[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    expect(new URL(request.url).host).toBe(host);
    sent.push((await request.json()) as Json);
    return Response.json(answers[sent.length - 1]);
  });
  return sent;
}

/** Asks, meets the confirmation, presses the site's own button and asks for the result. */
async function converse(post: Post) {
  const page = await open(scripts.chat, post);
  const ask = (message: string) =>
    page.evaluate((text) => (window as unknown as { ask: Post }).ask(text as never), message);
  expect(await ask('Buy it')).toBe('Please press Pay.');
  expect(await page.inputValue('[data-stephook=zip]')).toBe('94103');
  await page.getByText('Pay', { exact: true }).click();
  await page.evaluate(() => (window as unknown as { ended: Promise<void> }).ended);
  expect(await ask('I pressed it')).toBe('Your policy is P-7.');
  await page.close();
}

const waiting = expect.stringContaining('"status":"waiting_for_confirmation"') as string;
const completed = expect.stringContaining('"policy":"P-7"') as string;

test('Google Gen AI SDK', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test');
  const call = (id: string) => ({ type: 'function_call', id, name: 'buy_cover', arguments: args });
  const say = (text: string) => ({ type: 'model_output', content: [{ type: 'text', text }] });
  const answer = (id: string, step: Json) => ({ id, status: 'completed', steps: [step] });
  const sent = provider('generativelanguage.googleapis.com', [
    answer('i1', call('c1')),
    answer('i2', say('Please press Pay.')),
    answer('i3', call('c2')),
    answer('i4', say('Your policy is P-7.')),
  ]);
  await converse((await import('../src/samples/connect/google-route')).POST);

  const tools = [{ type: 'function', name: 'buy_cover', description: 'Buy the cover', parameters }];
  const result = (call_id: string, text: string) => [
    { type: 'function_result', call_id, name: 'buy_cover', result: text },
  ];
  expect(sent).toMatchObject([
    { input: 'Buy it', tools },
    { input: result('c1', waiting), previous_interaction_id: 'i1', tools },
    { input: 'I pressed it', previous_interaction_id: 'i2', tools },
    { input: result('c2', completed), previous_interaction_id: 'i3' },
  ]);
}, 30_000);

test('Vercel AI SDK', async () => {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const stream = (unified: 'stop' | 'tool-calls', parts: never[]) => ({
    stream: new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'stream-start', warnings: [] } as never);
        for (const part of parts) controller.enqueue(part);
        controller.enqueue({
          type: 'finish',
          finishReason: { unified, raw: undefined },
          usage,
        } as never);
        controller.close();
      },
    }),
  });
  const call = (toolCallId: string) =>
    stream('tool-calls', [
      { type: 'tool-call', toolCallId, toolName: 'buy_cover', input: JSON.stringify(args) },
    ] as never[]);
  const say = (delta: string) =>
    stream('stop', [
      { type: 'text-start', id: 't' },
      { type: 'text-delta', id: 't', delta },
      { type: 'text-end', id: 't' },
    ] as never[]);
  const model = new MockLanguageModelV4({
    doStream: [call('c1'), say('Please press Pay.'), call('c2'), say('Your policy is P-7.')],
  });
  // What the AI SDK asks for a model that is given as text.
  vi.stubGlobal('AI_SDK_DEFAULT_PROVIDER', { languageModel: () => model });

  const page = await open(
    scripts.react,
    (await import('../src/samples/connect/vercel-route')).POST,
  );
  const ask = async (message: string) => {
    await page.getByLabel('Message').fill(message);
    await page.getByRole('button', { name: 'Send' }).click();
  };
  await ask('Buy it');
  await page.getByText('Please press Pay.').waitFor();
  expect(await page.inputValue('[data-stephook=zip]')).toBe('94103');
  await page.locator('[data-stephook=pay]').click();
  await page.evaluate(() => (window as unknown as { ended: Promise<void> }).ended);
  await ask('I pressed it');
  await page.getByText('Your policy is P-7.').waitFor();
  await page.close();

  expect(model.doStreamCalls).toHaveLength(4);
  expect(model.doStreamCalls[0]!.tools).toMatchObject([
    { type: 'function', name: 'buy_cover', description: 'Buy the cover', inputSchema: parameters },
  ]);
  const results = model.doStreamCalls[3]!.prompt.flatMap(({ role, content }) =>
    role === 'tool' ? content : [],
  );
  expect(results).toMatchObject([
    { toolCallId: 'c1', output: { type: 'json', value: { status: 'waiting_for_confirmation' } } },
    { toolCallId: 'c2', output: { type: 'json', value: { results: { policy: 'P-7' } } } },
  ]);
}, 30_000);
