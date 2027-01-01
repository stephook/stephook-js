import type { ServerBundle } from '@stephook/protocol';
import { validateEventBatch } from '@stephook/protocol/validate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundleKeys, signBundle } from '../src/bundle/sign';
import { verifyBundle } from '../src/bundle/verify';
import { createServer, SERVICE } from '../src/server/create';

const site = 'us1_abcdefghij0123456789';
const serverKey = `shk_${site}_${'k'.repeat(43)}`;
const HOUR = 3_600_000;

const words = (version: number, description: string, rest: Partial<ServerBundle> = {}) => ({
  for: 'server' as const,
  site,
  environment: 'production',
  version,
  configHash: String(version).repeat(64),
  publishedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + HOUR).toISOString(),
  tools: [{ name: 'track_order', description }],
  ...rest,
});

const tools = () => ({
  track_order: { description: 'in the code', execute: () => Promise.resolve('shipped') },
});

/** StepHook as a server sees it: each request it got, and what it answers next. */
async function stephook() {
  const { publicKeys, signingKeys } = await createBundleKeys('test');
  const requests: {
    url: string;
    headers: Record<string, string>;
    body: Record<string, unknown>;
  }[] = [];
  let sync: () => Response | Promise<Response> = () => new Response(null, { status: 204 });
  let events: () => Response = () => new Response(null, { status: 204 });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('manual');
    requests.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string),
    });
    return Promise.resolve(url.endsWith('/server/sync') ? sync() : events());
  });
  return {
    requests,
    syncs: () => requests.filter(({ url }) => url.endsWith('/server/sync')),
    sent: () =>
      requests.filter(({ url }) => url.endsWith('/events')).flatMap(({ body }) => body.events),
    serve: async (bundle: unknown, keys = signingKeys) => {
      const file = await signBundle(JSON.stringify(bundle), keys);
      sync = () => Response.json(file);
    },
    answerSync: (answer: typeof sync) => (sync = answer),
    answerEvents: (answer: typeof events) => (events = answer),
    server: () => createServer({ verify: (file) => verifyBundle(file, publicKeys) }),
  };
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('init', () => {
  it('loads the published words with the key, for tools wrapped before or after', async () => {
    const on = await stephook();
    await on.serve(words(1, 'published'));
    const server = on.server();
    const before = server.wrap(tools());
    expect(before.track_order.description).toBe('in the code');
    await server.init({ serverKey });
    expect(before.track_order.description).toBe('published');
    expect(server.wrap(tools()).track_order.description).toBe('published');
    expect(on.requests).toHaveLength(1);
    expect(on.requests[0]).toMatchObject({
      url: `${SERVICE}/server/sync`,
      headers: { 'StepHook-Server-Key': serverKey },
      body: { tools: ['track_order'] },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('asks once, however often it is called within a minute', async () => {
    const on = await stephook();
    await on.serve(words(1, 'published'));
    const server = on.server();
    await Promise.all([server.init({ serverKey }), server.init({ serverKey })]);
    await server.init({ serverKey });
    expect(on.syncs()).toHaveLength(1);
  });

  it('waits for the words in a second request too, while the first is still asking', async () => {
    const on = await stephook();
    await on.serve(words(1, 'published'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    void server.init({ serverKey });
    await server.init({ serverKey });
    expect(track_order.description).toBe('published');
    expect(on.syncs()).toHaveLength(1);
  });

  it('waits a second at most, and takes the words when they come', async () => {
    const on = await stephook();
    let answer!: (response: Response) => void;
    await on.serve(words(1, 'published'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    const file = await (globalThis.fetch as typeof fetch)(`${SERVICE}/server/sync`, {
      redirect: 'manual',
      body: '{}',
    });
    on.answerSync(() => new Promise((resolve) => (answer = resolve)));
    const ready = server.init({ serverKey });
    await vi.advanceTimersByTimeAsync(1_000);
    await ready;
    expect(track_order.description).toBe('in the code');
    answer(file);
    await vi.waitFor(() => expect(track_order.description).toBe('published'));
  });

  it.each([
    ['no key', undefined],
    ['a site key', site],
    ['a site token', `shs_${'k'.repeat(43)}`],
  ])('makes no request with %s, and says so once without the key', async (_, given) => {
    const on = await stephook();
    const server = on.server();
    await server.init({ serverKey: given });
    await server.init({ serverKey: given });
    await server.flush();
    expect(on.requests).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    if (given) expect(String(warn.mock.calls[0])).not.toContain(given);
  });

  it('sends the key over HTTPS alone, except to this machine', async () => {
    const on = await stephook();
    await on.server().init({ serverKey, url: 'http://stephook.example/v1' });
    expect(on.requests).toEqual([]);
    await on.server().init({ serverKey, url: 'http://127.0.0.1:3031/v1/' });
    expect(on.requests[0]!.url).toBe('http://127.0.0.1:3031/v1/server/sync');
  });

  it('refuses to use a secret in a browser', async () => {
    const on = await stephook();
    vi.stubGlobal('document', {});
    await on.server().init({ serverKey });
    expect(on.requests).toEqual([]);
  });

  it('says that the key was refused, and never prints it', async () => {
    const on = await stephook();
    on.answerSync(() => new Response(null, { status: 401 }));
    const server = on.server();
    await server.init({ serverKey });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).toContain('refused the server key');
    expect(String(warn.mock.calls[0])).not.toContain('kkkk');
  });
});

describe('the words', () => {
  it('follow a publish within a minute, and a publish without them', async () => {
    const on = await stephook();
    await on.serve(words(1, 'first'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    await on.serve(words(2, 'second'));
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(track_order.description).toBe('second'));
    expect(on.syncs().at(-1)!.body.version).toBe(1);
    await on.serve(words(3, '', { tools: [] }));
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(track_order.description).toBe('in the code'));
  });

  it('are taken from a file with parts this version does not know', async () => {
    const on = await stephook();
    await on.serve({
      ...words(1, 'published'),
      later: [{ name: 'x' }],
      tools: [{ name: 'track_order', description: 'published', later: true }],
    });
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    expect(track_order.description).toBe('published');
    expect(warn).not.toHaveBeenCalled();
  });

  // Cloudflare Workers drops what runs when the visitor's request ends: its promise never settles.
  it('come again after a request to StepHook that was lost', async () => {
    const on = await stephook();
    await on.serve(words(1, 'first'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    on.answerSync(() => new Promise(() => undefined));
    vi.setSystemTime(Date.now() + 60_000);
    expect(track_order.description).toBe('first');
    expect(on.syncs()).toHaveLength(2);
    await on.serve(words(2, 'second'));
    vi.setSystemTime(Date.now() + 6_000);
    await server.init({ serverKey });
    expect(track_order.description).toBe('second');
  });

  it('stay while StepHook is down', async () => {
    const on = await stephook();
    await on.serve(words(1, 'published'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    for (const answer of [
      () => Promise.reject(new TypeError('offline')),
      () => new Response('{}', { status: 503 }),
      () => new Response('not json'),
    ]) {
      on.answerSync(answer);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(track_order.description).toBe('published');
    }
  });

  it.each([
    ['another site', { site: 'us1_other' }],
    ['a time that is over', { expiresAt: '2020-01-01T00:00:00.000Z' }],
    ['a file for pages', { for: undefined }],
    ['an older release', { version: 1 }],
  ])('are not taken from %s', async (_, rest) => {
    const on = await stephook();
    await on.serve(words(2, 'good'));
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    await on.serve(words(3, 'bad', rest as Partial<ServerBundle>));
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(track_order.description).toBe('good');
  });

  it('are not taken when somebody else signed them', async () => {
    const on = await stephook();
    const { signingKeys } = await createBundleKeys('someone');
    await on.serve(words(1, 'bad'), signingKeys);
    const server = on.server();
    await server.init({ serverKey });
    expect(server.wrap(tools()).track_order.description).toBe('in the code');
    expect(String(warn.mock.calls[0])).toContain('could not be used');
  });
});

describe('what StepHook is told', () => {
  it('the names of tools wrapped after init, a second later and once', async () => {
    const on = await stephook();
    const server = on.server();
    await server.init({ serverKey });
    server.wrap(tools());
    server.wrap([{ name: 'refund', run: () => 1 }]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(on.syncs().map(({ body }) => body.tools)).toEqual([[], ['track_order', 'refund']]);
    server.wrap(tools());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(on.syncs()).toHaveLength(2);
  });

  it('that a tool ran and how it ended, in events StepHook takes, and no value', async () => {
    const on = await stephook();
    await on.serve(words(4, 'published'));
    const server = on.server();
    const { a, b } = server.wrap({
      a: { description: 'x', execute: (_: { email: string }) => Promise.resolve('secret answer') },
      b: { execute: () => Promise.reject(new Error('secret error')) },
    });
    await server.init({ serverKey });
    await a.execute({ email: 'secret@example.com' });
    await b.execute().catch(() => undefined);
    await server.flush();
    const events = on.sent();
    expect(events).toEqual([
      expect.objectContaining({ type: 'tool_ran', toolName: 'a', status: 'completed', site }),
      expect.objectContaining({ toolName: 'b', status: 'failed', bundleVersion: 4, server: true }),
    ]);
    expect(validateEventBatch({ events })).toMatchObject({ ok: true });
    expect(JSON.stringify(on.requests)).not.toMatch(/secret (answer|error)|secret@/);
  });

  it('by itself after five seconds, and in batches that fit', async () => {
    const on = await stephook();
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    await track_order.execute();
    expect(on.sent()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(on.sent()).toHaveLength(1);
    const long = server.wrap({ ['x'.repeat(128)]: tools().track_order });
    await Promise.all(Array.from({ length: 100 }, () => Object.values(long)[0]!.execute()));
    await server.flush();
    expect(on.sent()).toHaveLength(101);
    for (const { body } of on.requests) {
      expect(JSON.stringify(body).length).toBeLessThan(32 * 1024);
    }
  });

  it('of later calls, after a request to StepHook that was lost', async () => {
    const on = await stephook();
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    await track_order.execute();
    void server.flush();
    vi.stubGlobal('fetch', fetch);
    vi.setSystemTime(Date.now() + 6_000);
    await track_order.execute();
    await server.flush();
    expect(on.sent()).toHaveLength(1);
  });

  it('again when StepHook was down, with the same id', async () => {
    const on = await stephook();
    const server = on.server();
    const { track_order } = server.wrap(tools());
    await server.init({ serverKey });
    await track_order.execute();
    on.answerEvents(() => new Response(null, { status: 503 }));
    await server.flush();
    on.answerEvents(() => new Response(null, { status: 204 }));
    await server.flush();
    const ids = (on.sent() as { eventId: string }[]).map(({ eventId }) => eventId);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(1);
  });

  it('nothing without a key', async () => {
    const on = await stephook();
    const server = on.server();
    await server.wrap(tools()).track_order.execute();
    await server.flush();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(on.requests).toEqual([]);
  });
});
