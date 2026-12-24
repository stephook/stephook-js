// @vitest-environment jsdom
import { BATCH_MAX_BYTES, BATCH_MAX_EVENTS } from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBeacon } from '../src/beacon';
import type { SentEvent } from '../src/events';

const TARGET = 'https://e.stephook.example/v1/events';

const event = (rest: Record<string, unknown> = {}): SentEvent => ({
  type: 'run_started',
  schemaVersion: 1,
  eventId: crypto.randomUUID(),
  at: 1,
  source: 'stephook',
  sdkVersion: '0.0.0',
  install: 'npm',
  ...rest,
});

let send: ReturnType<typeof vi.fn<(url: string, init: { body: string }) => Promise<Response>>>;
const batches = () =>
  send.mock.calls.map(([, { body }]) => (JSON.parse(body) as { events: SentEvent[] }).events);
const leave = () => window.dispatchEvent(new Event('pagehide'));

beforeEach(() => {
  send = vi.fn<(url: string, init: { body: string }) => Promise<Response>>(() =>
    Promise.resolve(new Response(null, { status: 204 })),
  );
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the beacon', () => {
  it('sends what waits when the page is left, or is hidden, and each event once', () => {
    const beacon = createBeacon(() => TARGET);
    beacon.add(event());
    beacon.add(event());
    expect(send).not.toHaveBeenCalled();
    leave();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toBe(TARGET);
    expect(batches()[0]).toHaveLength(2);

    leave();
    expect(send).toHaveBeenCalledTimes(1);

    beacon.add(event());
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(send).toHaveBeenCalledTimes(2);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('sends as a run ends, without waiting for the page to be left', async () => {
    vi.useFakeTimers();
    try {
      const beacon = createBeacon(() => TARGET);
      beacon.add(event());
      beacon.add(event({ type: 'run_ended' }));
      beacon.add(event({ type: 'link_performed' }));
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(batches().map((each) => each.length)).toEqual([3]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends what waits within five seconds, in one batch, and then rests', async () => {
    vi.useFakeTimers();
    try {
      const beacon = createBeacon(() => TARGET);
      beacon.add(event());
      await vi.advanceTimersByTimeAsync(4_000);
      beacon.add(event());
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(batches().map((each) => each.length)).toEqual([2]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(send).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it(`sends a batch as soon as it holds ${BATCH_MAX_EVENTS} events`, () => {
    const beacon = createBeacon(() => TARGET);
    for (let index = 0; index < BATCH_MAX_EVENTS - 1; index++) beacon.add(event());
    expect(send).not.toHaveBeenCalled();
    beacon.add(event());
    expect(batches().map((each) => each.length)).toEqual([BATCH_MAX_EVENTS]);
  });

  it('never sends more bytes than a batch may hold', () => {
    const beacon = createBeacon(() => TARGET);
    // Ten events of about 5 KB each: more than one batch takes.
    for (let index = 0; index < 10; index++) beacon.add(event({ during: 'x'.repeat(5000) }));
    leave();
    expect(send.mock.calls.length).toBeGreaterThan(1);
    for (const [, { body }] of send.mock.calls) {
      expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(BATCH_MAX_BYTES);
    }
    expect(batches().flat()).toHaveLength(10);
  });

  it('drops an event too big to send alone, and sends the rest', () => {
    const beacon = createBeacon(() => TARGET);
    beacon.add(event({ during: 'x'.repeat(BATCH_MAX_BYTES) }));
    beacon.add(event());
    leave();
    expect(batches()).toEqual([[expect.objectContaining({ type: 'run_started' })]]);
  });

  it('waits while there is no address, and sends nowhere that is not https', () => {
    let target: string | undefined;
    const beacon = createBeacon(() => target);
    beacon.add(event());
    leave();
    target = 'http://e.stephook.example/v1/events';
    leave();
    expect(send).not.toHaveBeenCalled();
    target = TARGET;
    leave();
    expect(batches()).toEqual([[expect.objectContaining({ type: 'run_started' })]]);
  });

  it('sends over plain HTTP to this machine only', () => {
    const local = 'http://127.0.0.1:3031/v1/events';
    const beacon = createBeacon(() => local);
    beacon.add(event());
    leave();
    expect(send.mock.calls.map(([url]) => url)).toEqual([local]);
  });

  it('never sends what was thrown, only its name', () => {
    const beacon = createBeacon(() => TARGET);
    const error = new TypeError('The value 94110 is wrong');
    beacon.add(event({ type: 'sdk_error', during: 'on', thrown: 'TypeError', error }));
    leave();
    expect(batches()[0]).toEqual([expect.objectContaining({ thrown: 'TypeError' })]);
    expect(send.mock.calls[0]![1].body).not.toContain('94110');
    expect(batches()[0]![0]).not.toHaveProperty('error');
  });

  it('throws nothing into the page when the browser refuses', () => {
    send.mockImplementation(() => {
      throw new Error('no');
    });
    const beacon = createBeacon(() => TARGET);
    beacon.add(event());
    expect(leave).not.toThrow();
  });

  it('leaves no rejection for the page to hear when the request fails', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      send.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
      const beacon = createBeacon(() => TARGET);
      beacon.add(event());
      leave();
      await new Promise((done) => setTimeout(done, 10));
      expect(send).toHaveBeenCalledTimes(1);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('sends with no cookies, in a request that outlives the page', () => {
    const beacon = createBeacon(() => TARGET);
    beacon.add(event());
    leave();
    // No mode and no headers: a CORS request that needs no preflight.
    expect(send.mock.calls[0]![1]).toEqual({
      method: 'POST',
      body: expect.any(String) as string,
      keepalive: true,
      credentials: 'omit',
    });
  });

  it('uses sendBeacon where a request cannot outlive the page', () => {
    const sendBeacon = vi.fn<(url: string, body: string) => boolean>(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });
    vi.stubGlobal('Request', class {});
    const beacon = createBeacon(() => TARGET);
    beacon.add(event());
    leave();
    expect(send).not.toHaveBeenCalled();
    expect(sendBeacon).toHaveBeenCalledExactlyOnceWith(TARGET, expect.stringContaining('"events"'));
  });
});
