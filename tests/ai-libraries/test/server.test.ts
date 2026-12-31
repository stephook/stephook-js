/**
 * `stephook.wrap` on a server, in each library the docs name. The library is the real one and runs
 * its own loop. Only the network is a stand-in: the model's provider, and StepHook.
 */
import type { ServerBundle } from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
// From the source, for the place where a tool answers without running, which nothing public names.
import { createServer, type StephookServer } from '../../../packages/sdk/src/server/create';
import { createProviders, type Json } from './providers';

const NAME = 'track_order';
const CODE = 'In the code: finds an order.';
const PUBLISHED = 'Published: finds where an order is.';
const input = z.object({ id: z.string() });

type Work = (...given: unknown[]) => Promise<string>;
type Wrap = StephookServer['wrap'];

interface Library {
  /** Defines the tool, wraps it and builds what the app keeps. Returns one message to the bot. */
  build(work: Work, wrap: Wrap): Promise<() => Promise<unknown>>;
  /** It catches what the function throws, and tells the model itself: we see a call that worked. */
  hidesErrors?: true;
}

const OPENAI = { apiKey: 'none' };
const question = [{ role: 'user' as const, content: 'Where is order A1?' }];

const libraries: Record<string, Library> = {
  'Vercel AI SDK, generateText': {
    async build(work, wrap) {
      const { generateText, stepCountIs, tool } = await import('ai');
      const { createOpenAI } = await import('@ai-sdk/openai');
      const tools = wrap({
        [NAME]: tool({ description: CODE, inputSchema: input, execute: work }),
      });
      const model = createOpenAI(OPENAI)('gpt-6.2-sol');
      return () => generateText({ model, messages: question, tools, stopWhen: stepCountIs(3) });
    },
  },
  'Vercel AI SDK, streamText': {
    async build(work, wrap) {
      const { stepCountIs, streamText, tool } = await import('ai');
      const { createOpenAI } = await import('@ai-sdk/openai');
      const tools = wrap({
        [NAME]: tool({ description: CODE, inputSchema: input, execute: work }),
      });
      const model = createOpenAI(OPENAI)('gpt-6.2-sol');
      return async () =>
        streamText({ model, messages: question, tools, stopWhen: stepCountIs(3) }).text;
    },
  },
  'OpenAI, runTools': {
    async build(work, wrap) {
      const { default: OpenAI } = await import('openai');
      const { zodFunction } = await import('openai/helpers/zod');
      const tools = wrap([
        zodFunction({ name: NAME, description: CODE, parameters: input, function: work }),
      ]);
      const client = new OpenAI(OPENAI);
      return () =>
        client.chat.completions
          .runTools({ model: 'gpt-6.2-sol', messages: question, tools })
          .finalContent();
    },
  },
  'OpenAI Agents': {
    hidesErrors: true,
    async build(work, wrap) {
      const { Agent, OpenAIProvider, Runner, tool } = await import('@openai/agents');
      const tools = wrap([
        tool({ name: NAME, description: CODE, parameters: input, execute: work }),
      ]);
      const agent = new Agent({ name: 'bot', model: 'gpt-6.2-sol', tools });
      const runner = new Runner({
        modelProvider: new OpenAIProvider(OPENAI),
        tracingDisabled: true,
      });
      return () => runner.run(agent, 'Where is order A1?');
    },
  },
  'Claude, toolRunner': {
    async build(work, wrap) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      const { betaZodTool } = await import('@anthropic-ai/sdk/helpers/beta/zod');
      const tools = wrap([
        betaZodTool({ name: NAME, description: CODE, inputSchema: input, run: work }),
      ]);
      const client = new Anthropic({ apiKey: 'none' });
      return async () =>
        client.beta.messages.toolRunner({
          model: 'claude-opus-5-6',
          max_tokens: 100,
          messages: question,
          tools,
        });
    },
  },
  LangChain: {
    async build(work, wrap) {
      const { createAgent, tool } = await import('langchain');
      const { ChatOpenAI } = await import('@langchain/openai');
      const tools = wrap([tool(work, { name: NAME, description: CODE, schema: input })]);
      const agent = createAgent({
        model: new ChatOpenAI({ model: 'gpt-6.2-sol', ...OPENAI }),
        tools,
      });
      return () => agent.invoke({ messages: question });
    },
  },
  Mastra: {
    async build(work, wrap) {
      const { Agent } = await import('@mastra/core/agent');
      const { createTool } = await import('@mastra/core/tools');
      const { createOpenAI } = await import('@ai-sdk/openai');
      const tools = wrap({
        [NAME]: createTool({ id: NAME, description: CODE, inputSchema: input, execute: work }),
      });
      const agent = new Agent({
        id: 'bot',
        name: 'bot',
        instructions: 'Help.',
        model: createOpenAI(OPENAI)('gpt-6.2-sol'),
        tools,
      });
      return () => agent.generate('Where is order A1?');
    },
  },
  'a loop of your own': {
    async build(work, wrap) {
      const tools = wrap([
        { name: NAME, description: CODE, parameters: { type: 'object' }, run: work },
      ]);
      return async () => {
        const messages: unknown[] = [...question];
        for (;;) {
          const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            body: JSON.stringify({
              messages,
              tools: tools.map(({ name, description, parameters }) => ({
                type: 'function',
                function: { name, description, parameters },
              })),
            }),
          });
          const { message } = ((await response.json()) as Json).choices[0];
          messages.push(message);
          if (!message.tool_calls) return message.content;
          for (const { id, function: call } of message.tool_calls) {
            const tool = tools.find(({ name }) => name === call.name)!;
            const content = await tool.run(JSON.parse(call.arguments));
            messages.push({ role: 'tool', tool_call_id: id, content });
          }
        }
      };
    },
  },
};

const site = 'us1_abcdefghij0123456789';
/** On this machine, where the SDK takes a file that nobody signed. */
const stephookUrl = 'http://127.0.0.1:3031/v1';

const published = (version: number, description: string | undefined): ServerBundle => ({
  for: 'server',
  site,
  environment: 'production',
  version,
  configHash: 'a'.repeat(64),
  publishedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  tools: description === undefined ? [] : [{ name: NAME, description }],
});

let providers: ReturnType<typeof createProviders>;
let bundle: ServerBundle;
let events: Record<string, unknown>[];

beforeEach(() => {
  providers = createProviders();
  bundle = published(1, undefined);
  events = [];
  vi.stubGlobal('fetch', async (from: string | URL | Request, init?: RequestInit) => {
    const url = from instanceof Request ? from.url : String(from);
    const text = init?.body ?? (from instanceof Request ? await from.clone().text() : '{}');
    const body = JSON.parse(text as string);
    if (url === `${stephookUrl}/server/sync`) {
      const payload = Buffer.from(JSON.stringify(bundle)).toString('base64url');
      return Response.json({ payload, signatures: [] });
    }
    if (url === `${stephookUrl}/events`) {
      events.push(...body.events);
      return new Response(null, { status: 204 });
    }
    if (/^https:\/\/api\.(openai|anthropic)\.com\//.test(url)) return providers.answer(url, body);
    throw new Error(`Nothing may ask ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());

const start = async (server: StephookServer) =>
  server.init({ serverKey: `shk_${site}_${'k'.repeat(43)}`, url: stephookUrl });

/** A new key makes `init` ask again at once: the same as a minute going by. */
const nextPublish = (server: StephookServer) =>
  server.init({ serverKey: `shk_${site}_${'n'.repeat(43)}`, url: stephookUrl });

describe.each(Object.entries(libraries))('%s', (_, { build, hidesErrors }) => {
  it('tells the model the published words, runs your function and counts it', async () => {
    const given: unknown[] = [];
    const work: Work = async (...all) => (given.push(all[0]), 'shipped');
    const server = createServer();
    const ask = await build(work, server.wrap);
    await start(server);
    await ask();
    expect(providers.offered[0]).toEqual([{ name: NAME, description: CODE }]);

    bundle = published(2, PUBLISHED);
    await nextPublish(server);
    providers.offered.length = 0;
    providers.bodies.length = 0;
    await ask();
    expect(providers.offered[0]).toEqual([{ name: NAME, description: PUBLISHED }]);
    // The answer of the function got back to the model.
    expect(providers.bodies.at(-1)).toContain('shipped');
    expect(given).toEqual([
      expect.objectContaining({ id: 'A1' }),
      expect.objectContaining({ id: 'A1' }),
    ]);

    await server.flush();
    expect(events).toEqual([
      expect.objectContaining({ toolName: NAME, status: 'completed', bundleVersion: 1 }),
      expect.objectContaining({ toolName: NAME, status: 'completed', bundleVersion: 2 }),
    ]);
  });

  it('counts a function that fails', async () => {
    const server = createServer();
    await start(server);
    const ask = await build(() => Promise.reject(new Error('no such order')), server.wrap);
    await ask().catch(() => undefined);
    await server.flush();
    const status = hidesErrors ? 'completed' : 'failed';
    expect(events).toEqual([expect.objectContaining({ toolName: NAME, status })]);
  });

  it('goes on when a tool answers without running', async () => {
    const work = vi.fn<Work>();
    const server = createServer({ answer: () => ({ value: 'Nothing was done.' }) });
    const ask = await build(work, server.wrap);
    await ask();
    expect(work).not.toHaveBeenCalled();
    expect(providers.bodies.at(-1)).toContain('Nothing was done.');
  });
});

describe('a hosted MCP server, with mcp-handler', () => {
  it('gives an agent the published words when it lists the tools, and counts the call', async () => {
    const { createMcpHandler } = await import('mcp-handler');
    const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client');
    const stephook = createServer();
    await start(stephook);
    const tools = stephook.wrap([
      {
        name: NAME,
        description: CODE,
        inputSchema: input,
        handler: async ({ id }: { id: string }) => ({
          content: [{ type: 'text' as const, text: `shipped ${id}` }],
        }),
      },
    ]);
    const handler = createMcpHandler((server) => {
      for (const { name, description, inputSchema, handler } of tools) {
        server.registerTool(name, { description, inputSchema }, handler);
      }
    });
    const connect = async () => {
      const client = new Client({ name: 'an agent', version: '1' });
      await client.connect(
        new StreamableHTTPClientTransport(new URL('https://shop.example/api/mcp'), {
          fetch: (url, init) => handler(new Request(url, init as RequestInit)),
        }),
      );
      return client;
    };
    const wordsOf = async () => (await (await connect()).listTools()).tools[0]!.description;
    expect(await wordsOf()).toBe(CODE);
    bundle = published(2, PUBLISHED);
    await nextPublish(stephook);
    expect(await wordsOf()).toBe(PUBLISHED);
    const answer = await (await connect()).callTool({ name: NAME, arguments: { id: 'A1' } });
    expect(JSON.stringify(answer)).toContain('shipped A1');
    await stephook.flush();
    expect(events).toEqual([expect.objectContaining({ toolName: NAME, status: 'completed' })]);
  });
});
