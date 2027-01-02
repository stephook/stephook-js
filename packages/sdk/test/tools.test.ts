import { describe, expect, it, vi } from 'vitest';
import type { SentEvent } from '../src/events';
import { createTool } from '../src/adapters/tool';
import type { CallResult } from '../src/perform/result';
import type { PerformRequest } from '../src/seams';
import { createStephook } from '../src/shell';
import { fakes, file, killed, omit, quote, settle } from './fakes';

const claim = {
  ...omit(quote, 'expose'),
  id: 'file-claim',
  title: 'File a claim',
  tool: { name: 'file_claim', description: 'File a claim' },
};

/** A shell whose journeys answer with `answer`, and the events and calls it made. */
function setup(answer: CallResult = { status: 'completed' }, ...saved: Parameters<typeof fakes>) {
  const all = fakes(...saved);
  const calls: { request: PerformRequest; input: unknown }[] = [];
  const stephook = createStephook({
    ...all.parts,
    createTool: async () => createTool,
    performer: async () => ({
      async perform(request, input) {
        calls.push({ request, input });
        return answer;
      },
    }),
  });
  const events: SentEvent[] = [];
  stephook.on('event', (event) => events.push(event as never));
  return { ...all, stephook, events, calls };
}
const names = async (stephook: ReturnType<typeof setup>['stephook']) =>
  (await stephook.tools()).map(({ name }) => name);

describe('tools', () => {
  it('lists each tool with what a model needs, whether or not WebMCP offers it', async () => {
    const { stephook } = setup();
    stephook.init({ journeys: [quote, claim] });
    const tools = await stephook.tools();
    expect(tools).toMatchObject([
      {
        name: 'get_quote',
        description: 'Get a quote',
        inputSchema: {
          type: 'object',
          properties: { zip: { type: 'string', description: 'ZIP code' } },
          required: ['zip'],
          additionalProperties: false,
        },
      },
      { name: 'file_claim', title: 'File a claim' },
    ]);
  });

  it('is an empty list before init, and on a site with no tools', async () => {
    const { stephook } = setup();
    expect(await stephook.tools()).toEqual([]);
    stephook.init();
    expect(await stephook.tools()).toEqual([]);
  });

  it('waits for the bundle, so the first message has its tools', async () => {
    const all = fakes();
    let arrive!: () => void;
    const client = all.parts.createBundle({});
    const stephook = createStephook({
      ...all.parts,
      createTool: async () => createTool,
      createBundle: () => ({
        ...client,
        get: () => client.get(),
        refresh: () => new Promise((resolve) => (arrive = resolve)),
      }),
    });
    stephook.init({ siteKey: 'sk_test' });
    const listed = names(stephook);
    all.publish(file({}, { journeys: [claim] }));
    arrive();
    expect(await listed).toEqual(['file_claim']);
  });

  it("uses the product team's words, and leaves out what they turned off", async () => {
    const { stephook, publish } = setup(undefined, file());
    stephook.init({ siteKey: 'sk_test', journeys: [quote, claim] });
    publish(
      file({
        'get-quote': { tool: { name: 'price_cover', description: 'Price the cover' } },
        'file-claim': { enabled: false },
      }),
    );
    expect(await stephook.tools()).toMatchObject([
      { name: 'price_cover', description: 'Price the cover' },
    ]);
    publish(file({}, killed));
    expect(await stephook.tools()).toEqual([]);
  });

  it('leaves out a journey with no name or description, and says nothing of it', async () => {
    const { stephook, events } = setup();
    stephook.init({ journeys: [omit(claim, 'tool')] });
    expect(await stephook.tools()).toEqual([]);
    expect(events.filter(({ type }) => type === 'sdk_error')).toEqual([]);
  });

  it('never lets a tool of the page take the name of one that WebMCP offers', async () => {
    const { stephook, driven } = setup();
    stephook.init({ journeys: [{ ...claim, tool: quote.tool! }, quote] });
    expect(await names(stephook)).toEqual(['get_quote']);
    expect([...driven.keys()]).toEqual(['get-quote']);
  });

  it('answers a call as a bot, returns at a confirmation, and keeps the run id to itself', async () => {
    const { stephook, calls, events } = setup({
      status: 'waiting_for_confirmation',
      message: 'Tell the user.',
      runId: 'r1',
    });
    stephook.init({ journeys: [quote] });
    expect(await stephook.callTool('get_quote', { zip: '94103' })).toEqual({
      status: 'waiting_for_confirmation',
      message: 'Tell the user.',
    });
    expect(calls[0]!.input).toEqual({ zip: '94103' });
    expect(calls[0]!.request).toMatchObject({ atConfirm: 'return', name: 'get_quote' });
    expect(events.find(({ type }) => type === 'tool_call')).toMatchObject({
      channel: 'bot',
      toolName: 'get_quote',
      runId: 'r1',
      status: 'waiting_for_confirmation',
    });
  });

  it('answers "turned off" on a tool the bot still holds', async () => {
    const { stephook, publish } = setup(undefined, file());
    stephook.init({ siteKey: 'sk_test', journeys: [quote] });
    publish(file({}, killed));
    expect(await stephook.callTool('get_quote', { zip: '94103' })).toMatchObject({
      status: 'not_run',
      error: { kind: 'turned_off' },
    });
  });

  it('answers a name the page does not have, and never rejects', async () => {
    const { stephook, calls } = setup();
    const missing = { status: 'not_run', error: { kind: 'not_registered' } };
    expect(await stephook.callTool('get_quote')).toMatchObject(missing);
    stephook.init({ journeys: [quote] });
    expect(await stephook.callTool('get_quotes')).toMatchObject(missing);
    expect(await stephook.callTool('constructor')).toMatchObject(missing);
    expect(calls).toEqual([]);
  });

  it('gives a list that is plain data, so a chat can send it to its server', async () => {
    const { stephook } = setup();
    stephook.init({ journeys: [quote] });
    const tools = await stephook.tools();
    expect(JSON.parse(JSON.stringify(tools))).toEqual(tools);
  });

  it('does one call at a time, and looks a tool up in its turn', async () => {
    const all = fakes();
    const answers: ((result: CallResult) => void)[] = [];
    const stephook = createStephook({
      ...all.parts,
      createTool: async () => createTool,
      performer: async () => ({
        perform: () => new Promise<CallResult>((resolve) => answers.push(resolve)),
      }),
    });
    stephook.init({ siteKey: 'sk_test', journeys: [quote, claim] });
    const stop = new AbortController();
    const first = stephook.callTool('get_quote');
    const second = stephook.callTool('file_claim');
    const stopped = stephook.callTool('file_claim', {}, { signal: stop.signal });
    const last = stephook.callTool('file_claim');
    await settle();
    expect(answers).toHaveLength(1);
    stop.abort();
    answers[0]!({ status: 'completed' });
    expect(await first).toEqual({ status: 'completed' });
    await settle();
    expect(answers).toHaveLength(2);
    answers[1]!({ status: 'declined' });
    expect(await second).toEqual({ status: 'declined' });
    expect(await stopped).toMatchObject({ status: 'not_run', error: { kind: 'cancelled' } });
    all.publish(file({ 'file-claim': { enabled: false } }));
    expect(await last).toMatchObject({ status: 'not_run' });
  });

  it('gives an empty list and reports it when its code does not load', async () => {
    const all = fakes();
    const stephook = createStephook({
      ...all.parts,
      createTool: () => Promise.reject(new Error('offline')),
    });
    const heard = vi.fn();
    stephook.on('sdk_error', heard);
    stephook.init({ journeys: [quote] });
    expect(await stephook.tools()).toEqual([]);
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ during: 'tools' }));
  });
});

describe('the conversation a call belongs to', () => {
  const of = (events: SentEvent[]) =>
    events
      .filter(({ type }) => type === 'tool_call')
      .map(({ workflow, traceId, traceCall }) => [workflow, traceId, traceCall]);

  it('is asked at each call, and the calls in each are numbered', async () => {
    const { stephook, events } = setup();
    let id: unknown = 'c1';
    stephook.init({
      journeys: [quote, claim],
      trace: () => ({ workflow: 'support-chat', id: id as string }),
    });
    await stephook.callTool('get_quote');
    await stephook.callTool('file_claim');
    id = 7;
    await stephook.callTool('get_quote');
    expect(of(events)).toEqual([
      ['support-chat', 'c1', 1],
      ['support-chat', 'c1', 2],
      ['support-chat', '7', 1],
    ]);
    const calls = events.filter(({ type }) => type === 'tool_call');
    expect(new Set(calls.map(({ tracePart }) => tracePart))).toEqual(
      new Set([calls[0]!.pageVisitId]),
    );
    // Only a call that was made gets a number, and no other event says which conversation it is.
    await stephook.callTool('no_such_tool');
    await stephook.callTool('get_quote');
    expect(of(events).at(-1)).toEqual(['support-chat', '7', 2]);
  });

  it.each([
    ['there is none', () => null],
    ['it has no id yet', () => ({ workflow: 'chat', id: undefined })],
    ['its id is an address', () => ({ workflow: 'chat', id: 'dana@example.com' })],
    ['its name can’t be one', () => ({ workflow: 'my chat', id: 'a' })],
    ['it is a promise', () => Promise.resolve({ workflow: 'chat', id: 'a' })],
    [
      'the page’s function throws',
      () => {
        throw new Error('no');
      },
    ],
  ])('is not said when %s', async (_, trace) => {
    const { stephook, events } = setup();
    stephook.init({ journeys: [quote], trace: trace as never });
    expect(await stephook.callTool('get_quote')).toMatchObject({ status: 'completed' });
    expect(of(events)).toEqual([[undefined, undefined, undefined]]);
  });

  it('can be given later, and is never said of an agent from outside', async () => {
    const { stephook, events, driven } = setup();
    stephook.init({ journeys: [quote] });
    stephook.init({ trace: () => ({ workflow: 'chat', id: 'a' }) });
    await stephook.callTool('get_quote');
    await settle();
    const tool = createTool(quote, driven.get('get-quote')!, 'webmcp').tool;
    await tool.call({}, new AbortController().signal);
    expect(of(events)).toEqual([
      ['chat', 'a', 1],
      [undefined, undefined, undefined],
    ]);
  });
});
