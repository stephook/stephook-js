// @vitest-environment jsdom
/** The WebMCP connection against the official polyfill, which follows the same draft as browsers. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentTool } from '../src/adapters/connection';
import { createWebMcpConnection } from '../src/adapters/webmcp/connection';

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations: object;
}
interface Agent {
  getTools(): Promise<Tool[]>;
  executeTool(tool: Tool, input?: object, options?: { signal: AbortSignal }): Promise<string>;
}

const agent = () => (document as unknown as { modelContext: Agent }).modelContext;

const tool: AgentTool = {
  name: 'get_quote',
  title: 'Get a quote',
  description: 'Get a car insurance quote',
  inputSchema: { type: 'object', properties: { zip: { type: 'string' } } },
  outputSchema: { type: 'object' },
  consequential: true,
  readOnly: false,
  untrustedContent: true,
};

const setSecure = (value: boolean) =>
  Object.defineProperty(globalThis, 'isSecureContext', { value, configurable: true });

describe('the WebMCP connection', () => {
  beforeEach(() => setSecure(true));

  it('loads no polyfill, and says why, on a page that is not secure', async () => {
    setSecure(false);
    const polyfill = vi.fn();
    const { signal } = new AbortController();
    const result = await createWebMcpConnection(polyfill).register(tool, vi.fn(), signal);
    expect(result).toEqual({ ok: false, reason: 'insecure_context' });
    expect(polyfill).not.toHaveBeenCalled();
  });

  it('says so when the polyfill does not load', async () => {
    const error = new Error('blocked');
    const connection = createWebMcpConnection(() => Promise.reject(error));
    const result = await connection.register(tool, vi.fn(), new AbortController().signal);
    expect(result).toEqual({ ok: false, reason: 'polyfill_error', error });
  });

  it('offers a tool that agents can find and call, until it is removed', async () => {
    const connection = createWebMcpConnection();
    const registration = new AbortController();
    const handler = vi.fn(async (input: unknown) => ({ status: 'completed', input }));
    expect(await connection.register(tool, handler, registration.signal)).toEqual({
      ok: true,
      binding: 'polyfill',
    });
    const [found] = await agent().getTools();
    expect(found).toMatchObject({
      name: 'get_quote',
      description: 'Get a car insurance quote',
      inputSchema: tool.inputSchema,
      annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: true },
    });
    const answer = await agent().executeTool(found!, { zip: '94103' });
    expect(JSON.parse(answer)).toEqual({ status: 'completed', input: { zip: '94103' } });

    expect(await connection.register(tool, handler, new AbortController().signal)).toMatchObject({
      ok: false,
      reason: 'tool_rejected',
    });
    registration.abort();
    expect(await agent().getTools()).toEqual([]);
  });

  it('tells the handler when the agent cancels', async () => {
    const registration = new AbortController();
    const cancelled = new Promise((resolve) => {
      const handler = (_input: unknown, signal: AbortSignal) =>
        new Promise<object>(() => signal.addEventListener('abort', resolve));
      void createWebMcpConnection().register(tool, handler, registration.signal);
    });
    const [found] = await agent().getTools();
    const caller = new AbortController();
    const call = agent().executeTool(found!, {}, { signal: caller.signal });
    setTimeout(() => caller.abort(), 20);
    await expect(call).rejects.toThrow();
    await cancelled;
    registration.abort();
  });
});
