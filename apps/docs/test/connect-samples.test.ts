/**
 * The samples of "Connect your agent" run as a reader would run them: each one's own SDK, a real page
 * and the page's own tool. Only the model is a stand-in, so no key is needed: it answers in the
 * provider's own format, and what the SDK sent it is checked.
 */
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  dynamicTool,
  isStepCount,
  jsonSchema,
  streamText,
  tool,
  toUIMessageStream,
  type JSONSchema7,
  type UIMessage,
} from 'ai';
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
/** What the model calls: the tool, and its status tool once the user has pressed the button. */
const calls = {
  c1: { name: 'buy_cover', args },
  c2: { name: 'buy_cover_status', args: {} },
};
type CallId = keyof typeof calls;
/** The page's tools from then on. */
const both = [{ name: 'buy_cover' }, { name: 'buy_cover_status' }];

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

const setup = `import { stephook } from '@stephook/sdk/browser';
  stephook.init({ journeys: [${JSON.stringify(journey)}] });
  window.ended = new Promise((resolve) => stephook.on('run_ended', resolve));`;
const sample = (file: string) =>
  JSON.stringify(fileURLToPath(new URL(`../src/samples/connect/${file}`, import.meta.url)));
/** A sample that exports `chat`, for a chat window of your own. */
const plain = (file: string) => `${setup}
  import { chat } from ${sample(file)};
  window.ask = chat;`;
/** A sample that is a React component. */
const react = (file: string) => `${setup}
  import { createElement } from 'react';
  import { createRoot } from 'react-dom/client';
  import { Chat } from ${sample(file)};
  createRoot(document.querySelector('#chat')).render(createElement(Chat));`;
const entries = {
  chat: plain('chat.ts'),
  ownLoop: plain('own-loop.js'),
  vercel: react('vercel-chat.tsx'),
  tanstack: react('tanstack-chat.tsx'),
};

let browser: Browser;
const scripts = {} as Record<keyof typeof entries, string>;
beforeAll(async () => {
  for (const name of Object.keys(entries) as (keyof typeof entries)[]) {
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

/** Answers the SDK's requests in turn, and keeps what it sent. A list of events is streamed. */
function provider(host: string, answers: (Json | Json[])[]): Json[] {
  const sent: Json[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    expect(new URL(request.url).host).toBe(host);
    sent.push((await request.json()) as Json);
    const answer = answers[sent.length - 1];
    if (!Array.isArray(answer)) return Response.json(answer);
    return new Response(
      answer
        .map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
        .join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    );
  });
  return sent;
}

/** Asks, meets the confirmation, presses the site's own button and asks for the result. */
async function converse(post: Post, script = scripts.chat) {
  const page = await open(script, post);
  const ask = (message: string) =>
    page.evaluate((text) => (window as unknown as { ask: Post }).ask(text as never), message);
  expect(await ask('Buy it')).toBe('Please press Pay.');
  expect(await page.inputValue('[data-stephook=zip]')).toBe('94103');
  await page.getByText('Pay', { exact: true }).click();
  await page.evaluate(() => (window as unknown as { ended: Promise<void> }).ended);
  expect(await ask('I pressed it')).toBe('Your policy is P-7.');
  await page.close();
}

/** The same, in a sample that has its own chat window. */
async function converseInReact(script: string, post: Post) {
  const page = await open(script, post);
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
}

const waiting = expect.stringContaining('"status":"waiting_for_confirmation"') as string;
const completed = expect.stringContaining('"policy":"P-7"') as string;

const openaiCall = (call_id: CallId) => ({
  type: 'function_call',
  id: `f-${call_id}`,
  call_id,
  name: calls[call_id].name,
  arguments: JSON.stringify(calls[call_id].args),
});
const openaiSay = (text: string) => ({
  type: 'message',
  id: 'm',
  role: 'assistant',
  content: [{ type: 'output_text', text, annotations: [] }],
});

test('Google Gen AI SDK', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test');
  const call = (id: CallId) => ({
    type: 'function_call',
    id,
    name: calls[id].name,
    arguments: calls[id].args,
  });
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
  const result = (call_id: CallId, text: string) => [
    { type: 'function_result', call_id, name: calls[call_id].name, result: text },
  ];
  expect(sent).toMatchObject([
    { input: 'Buy it', tools },
    { input: result('c1', waiting), previous_interaction_id: 'i1', tools: both },
    { input: 'I pressed it', previous_interaction_id: 'i2', tools: both },
    { input: result('c2', completed), previous_interaction_id: 'i3' },
  ]);
}, 30_000);

/** What a model of the AI SDK streams. */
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
const call = (toolCallId: CallId, { name: toolName, args } = calls[toolCallId]) => {
  return stream('tool-calls', [
    { type: 'tool-call', toolCallId, toolName, input: JSON.stringify(args) },
  ] as never[]);
};
const say = (delta: string) =>
  stream('stop', [
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta },
    { type: 'text-end', id: 't' },
  ] as never[]);

test('Vercel AI SDK', async () => {
  const model = new MockLanguageModelV4({
    doStream: [call('c1'), say('Please press Pay.'), call('c2'), say('Your policy is P-7.')],
  });
  // What the AI SDK asks for a model that is given as text.
  vi.stubGlobal('AI_SDK_DEFAULT_PROVIDER', { languageModel: () => model });

  await converseInReact(scripts.vercel, (await import('../src/samples/connect/vercel-route')).POST);

  expect(model.doStreamCalls).toHaveLength(4);
  expect(model.doStreamCalls[0]!.tools).toMatchObject([
    { type: 'function', name: 'buy_cover', description: 'Buy the cover', inputSchema: parameters },
  ]);
  expect(model.doStreamCalls[1]!.tools).toMatchObject(both);
  expect(model.doStreamCalls[2]!.tools).toMatchObject(both);
  const results = model.doStreamCalls[3]!.prompt.flatMap(({ role, content }) =>
    role === 'tool' ? content : [],
  );
  expect(results).toMatchObject([
    { toolCallId: 'c1', output: { type: 'json', value: { status: 'waiting_for_confirmation' } } },
    { toolCallId: 'c2', output: { type: 'json', value: { results: { policy: 'P-7' } } } },
  ]);
}, 30_000);

test('Vercel AI SDK, with a tool that the server runs', async () => {
  const model = new MockLanguageModelV4({
    doStream: [
      call('own' as CallId, { name: 'find_customer', args: {} as never }),
      call('c1'),
      say('Please press Pay.'),
      call('c2'),
      say('Your policy is P-7.'),
    ],
  });
  let ran = 0;
  const post: Post = async (request) => {
    const { messages, tools } = (await request.json()) as {
      messages: UIMessage[];
      tools: { name: string; description: string; inputSchema: JSONSchema7 }[];
    };
    const result = streamText({
      model,
      messages: await convertToModelMessages(messages),
      stopWhen: isStepCount(5),
      tools: {
        ...Object.fromEntries(
          tools.map(({ name, description, inputSchema }) => [
            name,
            dynamicTool({ description, inputSchema: jsonSchema(inputSchema) }),
          ]),
        ),
        find_customer: tool({
          description: 'Finds the customer',
          inputSchema: jsonSchema({ type: 'object', properties: {} }),
          execute: () => ({ zip: '94103', times: (ran += 1) }),
        }),
      },
    });
    return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
  };
  await converseInReact(scripts.vercel, post);
  expect(ran).toBe(1);
  // One answer for each call, and the server's own is the server's.
  const results = model.doStreamCalls
    .at(-1)!
    .prompt.flatMap(({ role, content }) => (role === 'tool' ? content : []));
  expect(results).toMatchObject([
    { toolCallId: 'own', output: { value: { zip: '94103', times: 1 } } },
    { toolCallId: 'c1', output: { value: { status: 'waiting_for_confirmation' } } },
    { toolCallId: 'c2', output: { value: { results: { policy: 'P-7' } } } },
  ]);
}, 30_000);

test('OpenAI SDK', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test');
  const answer = (id: string, item: Json) => ({
    id,
    object: 'response',
    status: 'completed',
    output: [item],
  });
  const sent = provider('api.openai.com', [
    answer('r1', openaiCall('c1')),
    answer('r2', openaiSay('Please press Pay.')),
    answer('r3', openaiCall('c2')),
    answer('r4', openaiSay('Your policy is P-7.')),
  ]);
  await converse((await import('../src/samples/connect/openai-route')).POST);

  const tools = [{ type: 'function', name: 'buy_cover', description: 'Buy the cover', parameters }];
  const result = (call_id: string, output: string) => [
    { type: 'function_call_output', call_id, output },
  ];
  expect(sent).toMatchObject([
    { input: 'Buy it', tools },
    { input: result('c1', waiting), previous_response_id: 'r1', tools: both },
    { input: 'I pressed it', previous_response_id: 'r2', tools: both },
    { input: result('c2', completed), previous_response_id: 'r3' },
  ]);
}, 30_000);

test('Claude SDK', async () => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test');
  const thinking = { type: 'thinking', thinking: '', signature: 's' };
  const answer = (stop_reason: string, block: Json) => ({
    type: 'message',
    role: 'assistant',
    stop_reason,
    content: [thinking, block],
  });
  const call = (id: CallId) =>
    answer('tool_use', { type: 'tool_use', id, name: calls[id].name, input: calls[id].args });
  const say = (text: string) => answer('end_turn', { type: 'text', text });
  const sent = provider('api.anthropic.com', [
    call('c1'),
    say('Please press Pay.'),
    call('c2'),
    say('Your policy is P-7.'),
  ]);
  await converse((await import('../src/samples/connect/claude-route')).POST);

  expect(sent[0]).toMatchObject({
    messages: [{ role: 'user', content: 'Buy it' }],
    tools: [{ name: 'buy_cover', description: 'Buy the cover', input_schema: parameters }],
  });
  expect(sent[2]!.tools).toMatchObject(both);
  const result = (tool_use_id: string, content: string) => ({
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id, content }],
  });
  const said = (answered: { content: Json[] }) => ({
    role: 'assistant',
    content: answered.content,
  });
  expect(sent[3]!.messages).toMatchObject([
    { role: 'user', content: 'Buy it' },
    said(call('c1')),
    result('c1', waiting),
    said(say('Please press Pay.')),
    { role: 'user', content: 'I pressed it' },
    said(call('c2')),
    result('c2', completed),
  ]);
}, 30_000);

test('LangChain', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test');
  const answer = (message: Json) => ({
    id: 'x',
    object: 'chat.completion',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', ...message } }],
  });
  const call = (id: CallId) => {
    const { name, args } = calls[id];
    return answer({
      content: null,
      tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
    });
  };
  const sent = provider('api.openai.com', [
    call('c1'),
    answer({ content: 'Please press Pay.' }),
    call('c2'),
    answer({ content: 'Your policy is P-7.' }),
  ]);
  await converse((await import('../src/samples/connect/langchain-route')).POST);

  expect(sent[0]!.tools).toMatchObject([
    { type: 'function', function: { name: 'buy_cover', description: 'Buy the cover', parameters } },
  ]);
  expect(sent[2]!.tools).toMatchObject(both.map((each) => ({ function: each })));
  expect(sent[3]!.messages).toMatchObject([
    { role: 'developer' },
    { role: 'user', content: 'Buy it' },
    { role: 'assistant', tool_calls: [{ id: 'c1' }] },
    { role: 'tool', tool_call_id: 'c1', content: waiting },
    { role: 'assistant', content: 'Please press Pay.' },
    { role: 'user', content: 'I pressed it' },
    { role: 'assistant', tool_calls: [{ id: 'c2' }] },
    { role: 'tool', tool_call_id: 'c2', content: completed },
  ]);
}, 30_000);

test('TanStack AI', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test');
  const stream = (id: string, item: Json, events: Json[]) => {
    const response = { id, object: 'response', model: 'gpt-6.2-sol', output: [] };
    return [
      { type: 'response.created', response: { ...response, status: 'in_progress' } },
      { type: 'response.output_item.added', output_index: 0, item },
      ...events,
      { type: 'response.output_item.done', output_index: 0, item },
      {
        type: 'response.completed',
        response: { ...response, status: 'completed', output: [item] },
      },
    ];
  };
  const call = (id: CallId) => {
    const item = openaiCall(id);
    return stream(`r-${id}`, item, [
      {
        type: 'response.function_call_arguments.done',
        item_id: item.id,
        output_index: 0,
        arguments: item.arguments,
      },
    ]);
  };
  const say = (text: string) =>
    stream('r-text', openaiSay(text), [
      { type: 'response.output_text.delta', item_id: 'm', output_index: 0, delta: text },
    ]);
  const sent = provider('api.openai.com', [
    call('c1'),
    say('Please press Pay.'),
    call('c2'),
    say('Your policy is P-7.'),
  ]);
  await converseInReact(
    scripts.tanstack,
    (await import('../src/samples/connect/tanstack-route')).POST,
  );

  expect(sent).toHaveLength(4);
  expect(sent[0]!.tools).toMatchObject([{ name: 'buy_cover', description: 'Buy the cover' }]);
  expect(sent[1]!.tools).toMatchObject(both);
  expect(sent[2]!.tools).toMatchObject(both);
  const results = (sent[3]!.input as Json[]).filter(({ type }) => type === 'function_call_output');
  expect(results).toMatchObject([
    { call_id: 'c1', output: waiting },
    { call_id: 'c2', output: completed },
  ]);
}, 30_000);

test('Your own loop', async () => {
  const call = (id: CallId) => ({ text: '', calls: [{ id, ...calls[id] }] });
  const say = (text: string) => ({ text, calls: [] });
  const answers = [call('c1'), say('Please press Pay.'), call('c2'), say('Your policy is P-7.')];
  const sent: Json[] = [];
  await converse(async (request) => {
    sent.push((await request.json()) as Json);
    return Response.json(answers[sent.length - 1]);
  }, scripts.ownLoop);

  expect(sent[0]!.tools).toEqual([
    { name: 'buy_cover', description: 'Buy the cover', inputSchema: parameters },
  ]);
  expect(sent[2]!.tools).toMatchObject(both);
  expect(sent[3]!.messages).toMatchObject([
    { role: 'user', text: 'Buy it' },
    { role: 'assistant', ...call('c1') },
    { role: 'tool', id: 'c1', name: 'buy_cover', result: { status: 'waiting_for_confirmation' } },
    { role: 'assistant', text: 'Please press Pay.' },
    { role: 'user', text: 'I pressed it' },
    { role: 'assistant', ...call('c2') },
    { role: 'tool', id: 'c2', result: { results: { policy: 'P-7' } } },
  ]);
}, 30_000);
