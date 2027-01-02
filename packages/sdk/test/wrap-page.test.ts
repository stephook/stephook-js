/** `stephook.wrap` on a page: where its words come from, and what StepHook is told. */
import type { SiteBundle } from '@stephook/protocol';
import { validateEventBatch } from '@stephook/protocol/validate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStephook } from '../src/shell';
import { createPageWrap } from '../src/wrap-page';
import { fakes, file, killed } from './fakes';

const words = (...tools: [string, string][]): Partial<SiteBundle> => ({
  tools: tools.map(([name, description]) => ({ name, description })),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function page(saved?: SiteBundle) {
  const { parts, publish, halt } = fakes(saved);
  const stephook = createStephook({ ...parts, createWrap: createPageWrap });
  const events: Record<string, unknown>[] = [];
  stephook.on('event', (event) => events.push({ ...event }));
  return { stephook, events, publish, halt };
}

const track = (run: () => unknown = () => 'shipped') => ({
  name: 'track_order',
  description: 'In the code.',
  run,
});

describe('the words', () => {
  it('are the code’s until the bundle is there, then what is published, then follow it', () => {
    const { stephook, publish } = page();
    // Before `init`, as a module at the top of a page does.
    const tool = stephook.wrap(track());
    expect(tool.description).toBe('In the code.');
    void stephook.init({ siteKey: 'us1_a' });
    expect(tool.description).toBe('In the code.');
    publish(file({}, words(['track_order', 'Published.'])));
    expect(tool.description).toBe('Published.');
    publish(file({}, { version: 2, ...words(['track_order', 'Better.']) }));
    expect(tool.description).toBe('Better.');
    publish(file({}, { version: 3 }));
    expect(tool.description).toBe('In the code.');
  });

  it('go back to the code’s on a site that is stopped, and everywhere when all is', () => {
    const said = words(['track_order', 'Published.']);
    const { stephook, publish, halt } = page(file({}, said));
    void stephook.init({ siteKey: 'us1_a' });
    const tool = stephook.wrap(track());
    expect(tool.description).toBe('Published.');
    publish(file({}, { ...said, ...killed }));
    expect(tool.description).toBe('In the code.');
    publish(file({}, said));
    halt(true);
    expect(tool.description).toBe('In the code.');
    // It is the company's own, so it is never stopped.
    expect(tool.run()).toBe('shipped');
    halt(false);
    expect(tool.description).toBe('Published.');
  });

  it('are the code’s when a bundle from this machine has something else in their place', () => {
    const { stephook } = page(file({}, { tools: 'no' as never }));
    void stephook.init();
    expect(stephook.wrap(track()).description).toBe('In the code.');
  });
});

describe('what StepHook is told', () => {
  const init = { siteKey: 'us1_abc' };
  const valid = (events: unknown[]) =>
    expect(validateEventBatch({ events })).toMatchObject({ ok: true });

  it('is that a tool ran and how it ended, and the release the page had', async () => {
    const { stephook, events } = page(file({}, { version: 7 }));
    void stephook.init(init);
    stephook.wrap(track()).run();
    const fails = stephook.wrap(track(() => Promise.reject(new Error('no order of Ann'))));
    await expect(fails.run()).rejects.toThrow();
    const ran = events.filter(({ type }) => type === 'tool_ran');
    expect(ran).toMatchObject([
      { kind: 'wrapped', toolName: 'track_order', status: 'completed', channel: 'bot' },
      { toolName: 'track_order', status: 'failed', bundleVersion: 7, configHash: '0'.repeat(64) },
    ]);
    expect(JSON.stringify(ran)).not.toMatch(/Ann|shipped/);
    // Only a server says it is one.
    expect(ran[0]).not.toHaveProperty('server');
    valid(ran);
  });

  it('is the conversation a call began in, with its place there', async () => {
    const { stephook, events } = page(file());
    let id = 'c1';
    void stephook.init({ ...init, trace: () => ({ workflow: 'chat', id }) });
    let finish!: (value: unknown) => void;
    const slow = stephook.wrap(track(() => new Promise((resolve) => (finish = resolve)))).run();
    id = 'c2';
    stephook.wrap(track()).run();
    finish('shipped');
    await slow;
    const ran = events.filter(({ type }) => type === 'tool_ran');
    expect(ran).toMatchObject([
      { workflow: 'chat', traceId: 'c2', traceCall: 1 },
      { workflow: 'chat', traceId: 'c1', traceCall: 1 },
    ]);
    valid(ran);
  });

  it('is the names it has no words for, once, in one go', () => {
    const { stephook, events, publish } = page();
    const names = () => events.filter(({ type }) => type === 'tools_wrapped');
    stephook.wrap(track());
    void stephook.init(init);
    vi.advanceTimersByTime(60_000);
    // It can't tell yet which ones it has words for.
    expect(names()).toEqual([]);
    publish(file({}, words(['find_shop', 'Published.'])));
    stephook.wrap({ find_shop: track(), refund: track() });
    vi.advanceTimersByTime(1_000);
    expect(names()).toMatchObject([{ tools: ['track_order', 'refund'] }]);
    valid(names());
    // As React does on each render, and as each publish does.
    stephook.wrap(track());
    publish(file({}, { version: 2 }));
    vi.advanceTimersByTime(60_000);
    expect(names()).toHaveLength(1);
    stephook.wrap({ later: track() });
    vi.advanceTimersByTime(1_000);
    expect(names()[1]).toMatchObject({ tools: ['later'] });
  });

  it('fits in events of their own when there are many, up to a limit', () => {
    const { stephook, events } = page(file());
    void stephook.init(init);
    stephook.wrap(
      Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`tool_${i}`, track()])),
    );
    vi.advanceTimersByTime(1_000);
    const told = events.filter(({ type }) => type === 'tools_wrapped');
    expect(told.flatMap(({ tools }) => tools)).toHaveLength(200);
    valid(told);
  });
});

describe('init', () => {
  it('settles once the bundle has loaded, for a library that copies the words', async () => {
    const { parts, publish } = fakes();
    let arrive = () => {};
    const made = parts.createBundle({});
    const stephook = createStephook({
      ...parts,
      createWrap: createPageWrap,
      createBundle: () => ({
        ...made,
        get: () => made.get(),
        refresh: () =>
          new Promise<void>((resolve) => {
            arrive = () => (publish(file({}, words(['track_order', 'Published.']))), resolve());
          }),
      }),
    });
    const ready = stephook.init({ siteKey: 'us1_a' });
    // A second call, as from React's strict mode, waits for the same.
    const again = stephook.init({ siteKey: 'us1_a' });
    arrive();
    await Promise.all([ready, again]);
    expect({ ...stephook.wrap(track()) }.description).toBe('Published.');
  });

  it('settles at once where there is no page', async () => {
    const stephook = createStephook({ ...fakes().parts, hasPage: () => false });
    await expect(stephook.init({ siteKey: 'us1_a' })).resolves.toBeUndefined();
  });
});
