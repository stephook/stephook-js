/** `stephook.trace` on a server: what StepHook is told of the calls in one piece of work. */
import type { ToolRanEvent, TraceRanEvent } from '@stephook/protocol';
import { validateEventBatch } from '@stephook/protocol/validate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from '../src/server/create';
import { createTraces } from '../src/server/trace';
import { fakeStephook, serverKey, words } from './server.fakes';

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => void (warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function setup() {
  const on = await fakeStephook();
  await on.serve(words(1, 'published'));
  const server = on.server();
  const tools = server.wrap({
    look: { description: 'in the code', execute: async (ms: number = 0) => void (await wait(ms)) },
    send: { description: 'in the code', execute: async () => 'sent' },
    hang: { description: 'in the code', execute: () => new Promise<never>(() => undefined) },
  });
  await server.init({ serverKey });
  const sent = async () => {
    await server.flush();
    const events = on.sent() as (ToolRanEvent | TraceRanEvent)[];
    if (events.length > 0) expect(validateEventBatch({ events })).toMatchObject({ ok: true });
    return {
      calls: events.filter((event) => event.type === 'tool_ran'),
      ends: events.filter((event) => event.type === 'trace_ran'),
    };
  };
  return { on, server, tools, sent };
}

describe('a trace', () => {
  it('numbers its calls, with the id the company has, and says how it ended', async () => {
    const { server, tools, sent } = await setup();
    const answer = await server.trace('late-invoices', { id: 1042 }, async () => {
      await tools.look.execute();
      return tools.send.execute();
    });
    expect(answer).toBe('sent');
    const { calls, ends } = await sent();
    const of = { workflow: 'late-invoices', traceId: '1042', tracePart: expect.any(String) };
    expect(calls).toMatchObject([
      { ...of, toolName: 'look', traceCall: 1 },
      { ...of, toolName: 'send', traceCall: 2 },
    ]);
    expect(ends).toMatchObject([{ ...of, status: 'completed', calls: 2, server: true }]);
    expect(ends[0]).not.toHaveProperty('open');
  });

  it('keeps apart what runs at the same time, and leaves a call outside without one', async () => {
    const { server, tools, sent } = await setup();
    await Promise.all([
      ...Array.from({ length: 6 }, (_, i) =>
        server.trace('job', { id: `t${i}` }, async () => {
          await tools.look.execute((6 - i) * 2);
          await tools.send.execute();
        }),
      ),
      tools.look.execute(),
    ]);
    const { calls } = await sent();
    const of = (id?: string) => calls.filter(({ traceId }) => traceId === id);
    for (let i = 0; i < 6; i += 1) {
      expect(of(`t${i}`).map((call) => [call.toolName, call.traceCall])).toEqual([
        ['look', 1],
        ['send', 2],
      ]);
    }
    expect(of()).toHaveLength(1);
  });

  it('names a call that never answered', async () => {
    const { server, tools, sent } = await setup();
    await server.trace('job', { id: 'a' }, async () => {
      void tools.hang.execute();
      await tools.send.execute();
    });
    expect((await sent()).ends).toMatchObject([
      { calls: 2, open: [{ call: 1, toolName: 'hang' }] },
    ]);
  });

  it('says so again when calls come after its end, as with a streamed answer', async () => {
    const { server, tools, sent } = await setup();
    let late!: Promise<unknown>;
    server.trace('chat', { id: 'a' }, () => {
      late = wait(5).then(() => tools.look.execute(5));
      return 'a stream';
    });
    expect((await sent()).ends.at(-1)).toMatchObject({ calls: 0 });
    await wait(7);
    expect((await sent()).ends.at(-1)).toMatchObject({
      calls: 1,
      open: [{ call: 1, toolName: 'look' }],
    });
    await late;
    const { ends, calls } = await sent();
    expect(ends.at(-1)).toMatchObject({ calls: 1 });
    expect(ends.at(-1)).not.toHaveProperty('open');
    expect(calls).toMatchObject([{ traceId: 'a', traceCall: 1 }]);
    const times = ends.map(({ at }) => at);
    expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  });

  it('passes on what was thrown, and says that it failed', async () => {
    const { server, sent } = await setup();
    const boom = new Error('boom');
    await expect(server.trace('job', { id: 'a' }, () => Promise.reject(boom))).rejects.toBe(boom);
    expect(() =>
      server.trace('job', { id: 'b' }, () => {
        throw boom;
      }),
    ).toThrow(boom);
    const { ends } = await sent();
    expect(ends.map(({ status }) => status)).toEqual(['failed', 'failed']);
    expect(JSON.stringify(ends)).not.toContain('boom');
  });

  it('covers the calls of a generator, which runs where it is read', async () => {
    const { server, tools, sent } = await setup();
    const parts: string[] = [];
    const answer = server.trace('chat', { id: 'a' }, async function* () {
      await tools.look.execute();
      yield 'one';
      await tools.send.execute();
      yield 'two';
    });
    for await (const part of answer) parts.push(part);
    expect(parts).toEqual(['one', 'two']);
    const { calls, ends } = await sent();
    expect(calls.map((call) => call.traceCall)).toEqual([1, 2]);
    expect(ends).toMatchObject([{ status: 'completed', calls: 2 }]);
  });

  it('keeps its words from its start to its end', async () => {
    const { on, server, tools, sent } = await setup();
    await on.serve(words(2, 'newer', { tools: [{ name: 'look', description: 'newer' }] }));
    await server.trace('job', { id: 'a' }, async () => {
      expect(tools.look.description).toBe('in the code');
      // As when a minute passes in a long job.
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
      expect(tools.look.description).toBe('in the code');
      await server.flush();
      expect(tools.look.description).toBe('in the code');
      await tools.look.execute();
    });
    expect(tools.look.description).toBe('newer');
    const { calls, ends } = await sent();
    expect([...calls, ...ends].map(({ bundleVersion }) => bundleVersion)).toEqual([1, 1]);
  });

  it('never takes an address for an id, and never repeats it', async () => {
    const { server, tools, sent } = await setup();
    await server.trace('job', { id: 'dana@example.com' }, () => tools.send.execute());
    await server.trace('job', {}, () => tools.send.execute());
    const { calls } = await sent();
    expect(calls).toHaveLength(2);
    expect(calls.every(({ traceId }) => /^[\w-]{20,}$/.test(traceId!))).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls)).not.toContain('dana');
  });

  it('runs the work all the same with a name it can’t use, or with no key', async () => {
    const { server, tools, sent } = await setup();
    expect(await server.trace('late invoices', {}, () => tools.send.execute())).toBe('sent');
    expect((await sent()).calls[0]).not.toHaveProperty('traceId');
    expect(createServer().trace('job', {}, () => 'done')).toBe('done');
  });

  it('runs the work all the same on a host that can’t follow it', () => {
    const said: string[] = [];
    const host = { words: () => 0, over: vi.fn(), warn: (text: string) => void said.push(text) };
    const traces = createTraces(host, null as never);
    expect(traces.trace('job', 'a', () => traces.began('look'))).toBeUndefined();
    expect(said).toHaveLength(1);
    expect(host.over).not.toHaveBeenCalled();
  });

  it('sends the longest names in requests that StepHook takes', async () => {
    const { on, server } = await setup();
    const name = 'n'.repeat(128);
    const { [name]: tool } = server.wrap({ [name]: { description: '', execute: async () => 1 } });
    await server.trace('w'.repeat(64), { id: '漢'.repeat(128) }, async () => {
      for (let i = 0; i < 90; i += 1) await tool!.execute();
    });
    await server.flush();
    const batches = on.requests.filter(({ url }) => url.endsWith('/events'));
    expect(on.sent()).toHaveLength(91);
    for (const { body } of batches) {
      expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(32 * 1024);
    }
  });
});
