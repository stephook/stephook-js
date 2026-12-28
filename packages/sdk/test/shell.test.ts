import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SentEvent } from '../src/events';
import { createBundleClient } from '../src/bundle';
import { createBundleKeys, signBundle } from '../src/bundle/sign';
import { createStephook } from '../src/shell';
import { DEV, PERFORM, type DevView, type Performs } from '../src/dev-hook';
import type { Parts } from '../src/seams';
import type { Recognition, Recognizer } from '../src/agent';
import { fakes, file, killed, omit, quote, settle, register } from './fakes';

const claim = {
  ...quote,
  id: 'file-claim',
  tool: { name: 'file_claim', description: 'File a claim' },
};
const observedOnly = { ...quote, id: 'observed-only', expose: [] };
const siteKey = 'sk_test';

/** A shell with every part faked, and the events it emitted. */
function setup(...[saved]: Parameters<typeof fakes>) {
  const all = fakes(saved);
  const stephook = createStephook(all.parts);
  const events: SentEvent[] = [];
  stephook.on('event', (event) => events.push(event as never));
  return { ...all, stephook, events };
}

afterEach(() => void vi.restoreAllMocks());

describe('variables', () => {
  const names = (stephook: object) => (stephook as Record<symbol, () => DevView>)[DEV]!().variables;

  const phone = () => '+1';

  it('are known by name, and never asked for it', () => {
    const { stephook } = setup();
    const ask = vi.fn();
    stephook.init({ variables: { phone: ask, visits: () => 0 } });
    expect(names(stephook)).toEqual(['phone', 'visits']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('must be functions: a value would be the one of whoever was there at the start', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { stephook } = setup();
    stephook.init({ variables: { phone, email: 'maya@example.com' as never } });
    expect(names(stephook)).toEqual(['phone']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('"email" is not a function');
    expect(warn.mock.calls[0]![0]).not.toContain('maya');
  });

  it('come from the latest init that gives them, all of them, and nothing else does', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { stephook, observed } = setup();
    stephook.init({ debug: true, variables: { phone, name: phone } });
    stephook.init({ variables: { phone } });
    stephook.init({ identify: () => ({}) });
    expect(names(stephook)).toEqual(['phone']);
    expect(warn).not.toHaveBeenCalled();
    stephook.init({ journeys: [quote] });
    expect(observed.size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('are not kept on a server, which has many users', () => {
    const { parts } = setup();
    const stephook = createStephook({ ...parts, hasPage: () => false });
    stephook.init({ variables: { phone } });
    expect(names(stephook)).toEqual([]);
  });
});

describe('identify', () => {
  /** An event of the page, and what was reported. */
  const emit = ({ observed, events }: ReturnType<typeof setup>) => {
    events.length = 0;
    observed.get('get-quote')!.emit({ type: 'run_started' });
    return events;
  };

  it('is asked for each event, so nobody gets the ids of the user before', () => {
    const all = setup();
    let personId: string | undefined = 'maya';
    all.stephook.init({ journeys: [quote], identify: () => ({ sessionId: 1735325, personId }) });
    expect(emit(all)).toMatchObject([{ sessionId: '1735325', personId: 'maya' }]);
    personId = 'sam';
    expect(emit(all)).toMatchObject([{ personId: 'sam' }]);
    personId = undefined;
    expect(emit(all)[0]).not.toHaveProperty('personId');
  });

  it.each([
    ['an email address', 'maya@example.com'],
    ['more than 128 characters', 'x'.repeat(129)],
    ['nothing', ''],
    ['no text or number', {}],
  ])('leaves out an id that is %s', (_, personId) => {
    const all = setup();
    all.stephook.init({
      journeys: [quote],
      identify: () => ({ sessionId: 's1', personId: personId as string }),
    });
    const [event] = emit(all);
    expect(event).toMatchObject({ sessionId: 's1' });
    expect(event).not.toHaveProperty('personId');
  });

  it.each([
    [
      'throws',
      () => {
        throw new Error('not loaded');
      },
    ],
    ['returns a promise', () => Promise.resolve({ personId: 'maya' })],
    ['returns a promise that fails', () => Promise.reject(new Error('offline'))],
  ])('sends the event without ids when it %s, and reports it once', (_, identify) => {
    const all = setup();
    const heard = vi.fn();
    all.stephook.on('sdk_error', heard);
    all.stephook.init({ journeys: [quote], identify: identify as never });
    emit(all);
    const [event] = emit(all);
    expect(event).toMatchObject({ type: 'run_started' });
    expect(event).not.toHaveProperty('personId');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ during: 'identify' }));
  });

  it('gives nothing when there is nothing, and that is no error', () => {
    const all = setup();
    all.stephook.init({ journeys: [quote], identify: () => undefined });
    expect(emit(all)).toHaveLength(1);
  });
});

describe('init and register', () => {
  it('attaches each journey to the observer and to the adapters it exposes', async () => {
    const { stephook, observed, driven } = setup();
    stephook.init({ journeys: [quote, claim, observedOnly] });
    await settle();
    expect([...observed.keys()]).toEqual(['get-quote', 'file-claim', 'observed-only']);
    expect([...driven.keys()]).toEqual(['get-quote', 'file-claim']);
  });

  it('registers and removes a journey after init, adapters first', async () => {
    const { stephook, log } = setup();
    stephook.init();
    const remove = register(stephook, quote);
    await settle();
    remove();
    remove();
    expect(log).toEqual([
      'observer+get-quote',
      'webmcp+get-quote',
      'webmcp-get-quote',
      'observer-get-quote',
    ]);
  });

  it('holds a journey registered before init until init', async () => {
    const { stephook, observed } = setup();
    register(stephook, quote);
    register(stephook, claim)();
    expect(observed.size).toBe(0);
    stephook.init();
    expect([...observed.keys()]).toEqual(['get-quote']);
  });

  it('ignores a second init, with a warning in debug mode', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { stephook, observed } = setup();
    stephook.init({ debug: true });
    stephook.init({ journeys: [quote] });
    expect(observed.size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('keeps the first of two journeys with one id, and reports the second', () => {
    const { stephook, observed, events } = setup();
    stephook.init({ journeys: [quote] });
    const removeSecond = register(stephook, quote);
    expect(events).toMatchObject([{ type: 'sdk_error', during: 'register' }]);
    removeSecond();
    expect(observed.has('get-quote')).toBe(true);
  });

  it('does not attach an adapter that loads after the journey was removed', async () => {
    const { stephook, driven } = setup();
    stephook.init();
    register(stephook, quote)();
    const again = register(stephook, claim);
    await settle();
    expect([...driven.keys()]).toEqual(['file-claim']);
    again();
  });

  it('loads an adapter once, and only when a journey exposes it', async () => {
    const { parts, adapter } = fakes();
    const webmcp = vi.fn(() => Promise.resolve(adapter));
    const stephook = createStephook({ ...parts, adapters: { webmcp } });
    stephook.init({ journeys: [observedOnly] });
    await settle();
    expect(webmcp).not.toHaveBeenCalled();
    register(stephook, quote);
    register(stephook, claim);
    await settle();
    expect(webmcp).toHaveBeenCalledTimes(1);
  });

  it('warns when the site key is a placeholder, and not when it is a key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setup().stephook.init({ siteKey: 'YOUR_SITE_KEY' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"YOUR_SITE_KEY" is not a site key'));
    warn.mockClear();
    setup().stephook.init({ siteKey: 'us1_abc123' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns of an option it does not have', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { stephook } = setup();
    stephook.init({ config: { siteKey: 'us1_abc123' } } as never);
    expect(warn.mock.calls).toEqual([
      ['[stephook] init has no option "config", so it is ignored.'],
    ]);
    warn.mockClear();
    setup().stephook.init({
      ...{ siteKey: 'us1_abc123', bundleUrl: undefined as never, journeys: [], debug: false },
      ...{ variables: {}, identify: () => ({}) },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('does nothing where there is no page', () => {
    const { parts, observed } = fakes();
    createStephook({ ...parts, hasPage: () => false }).init({ journeys: [quote] });
    expect(observed.size).toBe(0);
  });
});

describe('debug mode', () => {
  it('skips a journey that is not valid, and says why', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { stephook, observed, events } = setup();
    const bad = { ...quote, id: 'bad', intent: 'nonsense' as never };
    stephook.init({ debug: true, journeys: [bad, quote] });
    await vi.waitFor(() => expect(observed.has('get-quote')).toBe(true));
    expect([...observed.keys()]).toEqual(['get-quote']);
    expect(events).toMatchObject([{ type: 'sdk_error', during: 'validate', journeyId: 'bad' }]);
    expect(String(events[0]!.error)).toContain('$.intent');
    // What is stored is the name of what was thrown. Its message stays on the page.
    expect(events[0]!.thrown).toBe('Error');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('observes a journey with neither expose nor tool, and offers it to no adapter', async () => {
    const plain = omit(claim, 'tool', 'expose');
    const { stephook, observed, driven, events } = setup();
    stephook.init({ debug: true, journeys: [quote, plain] });
    await vi.waitFor(() => expect(observed.size).toBe(2));
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
    expect(events).toEqual([]);
  });
});

describe('settings', () => {
  const stopped = file({ 'get-quote': { enabled: false } });

  it('detaches a journey that settings stop, and attaches it again', async () => {
    const { stephook, observed, driven, publish } = setup();
    stephook.init({ siteKey, journeys: [quote, claim] });
    await settle();
    publish(stopped);
    expect([...observed.keys()]).toEqual(['file-claim']);
    expect([...driven.keys()]).toEqual(['file-claim']);
    publish(file({}, killed));
    expect(observed.size + driven.size).toBe(0);
    publish(file());
    await settle();
    expect(observed.size).toBe(2);
    expect(driven.size).toBe(2);
  });

  it('stops every journey while the client says everything is stopped', async () => {
    const { stephook, observed, driven, halt } = setup(file());
    stephook.init({ siteKey, journeys: [quote, claim] });
    await settle();
    halt(true);
    expect(observed.size + driven.size).toBe(0);
    await expect((stephook as never as Performs)[PERFORM]!('get-quote', {})).resolves.toMatchObject(
      {
        status: 'not_run',
        error: { kind: 'turned_off' },
      },
    );
    halt(false);
    await settle();
    expect([...observed.keys()]).toEqual(['get-quote', 'file-claim']);
    expect(driven.size).toBe(2);
  });

  it('never attaches a journey the saved copy stops', async () => {
    const { stephook, log } = setup(stopped);
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    expect(log).toEqual([]);
  });

  it('uses the saved copy, then a fresh file, then the tool description in code', async () => {
    const text = (description: string) => file({ 'get-quote': { tool: { description } } });
    const { stephook, driven, publish } = setup(text('Saved'));
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    const adapter = driven.get('get-quote')!;
    const changed = vi.fn();
    adapter.subscribe(changed);

    expect(adapter.toolDescription()).toBe('Saved');
    publish(text('Fresh'));
    expect(adapter.toolDescription()).toBe('Fresh');
    expect(changed).toHaveBeenCalledTimes(1);
    publish(undefined);
    expect(adapter.toolDescription()).toBe('Get a quote');
  });

  it('tells the development overlay when the bundle changes', async () => {
    const { stephook, publish } = setup();
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    const view = (stephook as unknown as Record<symbol, () => DevView>)[DEV]!();
    const watcher = vi.fn();
    const unwatch = view.watch(watcher);
    publish(file({ 'get-quote': { tool: { description: 'Fresh' } } }));
    expect(watcher).toHaveBeenCalledTimes(1);
    unwatch();
    publish(undefined);
    expect(watcher).toHaveBeenCalledTimes(1);
  });

  it('offers a journey that settings expose, and takes it away again', async () => {
    const observed = omit(quote, 'expose');
    const { stephook, driven, publish } = setup();
    stephook.init({ siteKey, journeys: [observed] });
    await settle();
    expect(driven.size).toBe(0);
    publish(file({ 'get-quote': { expose: ['webmcp'] } }));
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
    publish(file({ 'get-quote': { expose: [] } }));
    expect(driven.size).toBe(0);
  });

  it('does not offer an exposed journey without a tool name or description, and says so', async () => {
    const nameless = omit(quote, 'tool');
    const { stephook, observed, driven, events, publish } = setup(
      file({ 'get-quote': { tool: { name: 'get_quote' } } }),
    );
    stephook.init({ siteKey, journeys: [nameless] });
    await settle();
    expect(observed.size).toBe(1);
    expect(driven.size).toBe(0);
    expect(events).toMatchObject([{ type: 'sdk_error', during: 'tool', journeyId: 'get-quote' }]);
    expect(String(events[0]!.error)).toContain('no tool description');
    // Settings can fill the gap without a release.
    publish(file({ 'get-quote': { tool: { name: 'get_quote', description: 'Get a quote' } } }));
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
    expect(events).toHaveLength(1);
  });

  it('gives the client its options, and a local bundle address only with debug on', () => {
    const { parts } = fakes();
    const createBundle = vi.fn(parts.createBundle);
    const bundleUrl = 'http://localhost:4747/bundle.json';
    createStephook({ ...parts, createBundle }).init({ journeys: [quote] });
    // A local bundle is for development: without `debug` it is as if it were not given.
    createStephook({ ...parts, createBundle }).init({ bundleUrl });
    createStephook({ ...parts, createBundle }).init({ bundleUrl, debug: true });
    createStephook({ ...parts, createBundle }).init({ siteKey, bundleUrl });
    expect(createBundle.mock.calls).toMatchObject([
      [{ siteKey: undefined, localUrl: undefined }],
      [{ siteKey: undefined, localUrl: undefined }],
      [{ siteKey: undefined, localUrl: bundleUrl }],
      [{ siteKey, localUrl: undefined }],
    ]);
  });
});

describe('the journeys of the bundle', () => {
  const data = (journey: object) => JSON.parse(JSON.stringify(journey)) as never;
  const published = (journeys: object[], rest: Parameters<typeof file>[1] = {}) =>
    file({}, { journeys: journeys.map(data), ...rest });

  it('are registered when the bundle arrives, with no journey in the page', async () => {
    const { stephook, observed, driven, publish, log } = setup();
    stephook.init({ siteKey });
    expect(observed.size).toBe(0);
    publish(published([quote, claim]));
    await settle();
    expect([...observed.keys()]).toEqual(['get-quote', 'file-claim']);
    expect([...driven.keys()]).toEqual(['get-quote', 'file-claim']);
    // The same bundle again changes nothing.
    log.length = 0;
    publish(published([quote, claim]));
    await settle();
    expect(log).toEqual([]);
  });

  it('are there at once from a copy that is already checked', () => {
    const { stephook, observed } = setup(published([quote]));
    stephook.init({ siteKey });
    expect([...observed.keys()]).toEqual(['get-quote']);
  });

  it('go when a later bundle no longer has them, and change when it changes them', async () => {
    const { stephook, observed, publish, log, names } = setup();
    stephook.init({ siteKey });
    publish(published([quote, claim]));
    await settle();
    log.length = 0;
    const renamed = { ...quote, tool: { name: 'price', description: 'Get a price' } };
    publish(published([renamed]));
    await settle();
    expect([...observed.keys()]).toEqual(['get-quote']);
    expect(log).toEqual([
      'webmcp-get-quote',
      'observer-get-quote',
      'webmcp-file-claim',
      'observer-file-claim',
      'observer+get-quote',
      'webmcp+get-quote',
    ]);
    expect(names.at(-1)).toBe('price');
    publish(undefined);
    expect(observed.size).toBe(0);
  });

  it('are not registered while the bundle stops them', async () => {
    const { stephook, observed, publish } = setup();
    stephook.init({ siteKey });
    publish(published([quote, claim], { killed: { site: false, journeys: ['get-quote'] } }));
    await settle();
    expect([...observed.keys()]).toEqual(['file-claim']);
    expect(await (stephook as never as Performs)[PERFORM]!('get-quote')).toMatchObject({
      status: 'not_run',
      error: { kind: 'turned_off' },
    });
    publish(published([quote, claim], killed));
    expect(observed.size).toBe(0);
  });

  it('take the settings that came with them', async () => {
    const { stephook, driven, publish } = setup();
    stephook.init({ siteKey });
    const bundle = published([quote]);
    bundle.settings.journeys['get-quote'] = { tool: { description: 'Price your car' } };
    publish(bundle);
    await settle();
    expect(driven.get('get-quote')!.toolDescription()).toBe('Price your car');
  });

  it("win over a journey the page's own code registered, and say so", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { stephook, observed, publish, events } = setup();
    stephook.init({ siteKey, journeys: [quote] });
    publish(published([{ ...quote, title: 'Published' }, claim]));
    await settle();
    expect([...observed.keys()]).toEqual(['get-quote', 'file-claim']);
    const view = (stephook as unknown as Record<symbol, () => DevView>)[DEV]!();
    expect(view.journeys.map(({ journey }) => journey.title)).toContain('Published');
    expect(events).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"get-quote" gives way'));
    warn.mockRestore();
  });
});

describe('the real bundle client', () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** Starts a shell on a file that `fetch` returns, signed by the keys of `signer`. */
  async function start(signer: 'ours' | 'other') {
    const keys = { ours: await createBundleKeys('a'), other: await createBundleKeys('a') };
    const text = JSON.stringify(file({ 'get-quote': { enabled: false } }));
    const signed = JSON.stringify(await signBundle(text, keys[signer].signingKeys));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(signed)),
    );
    // One of the hosts the bundle lists.
    vi.stubGlobal('location', { hostname: 'shop.example' });
    const { parts, observed } = fakes();
    const stephook = createStephook({
      ...parts,
      createBundle: (options) =>
        createBundleClient({ ...options, publicKeys: keys.ours.publicKeys }),
    });
    const events: SentEvent[] = [];
    stephook.on('event', (event) => events.push(event as never));
    stephook.init({ siteKey, journeys: [quote] });
    expect(observed.has('get-quote')).toBe(true);
    return { observed, events };
  }

  it('stops a journey when a fetched bundle says so', async () => {
    const { observed, events } = await start('ours');
    await vi.waitFor(() => expect(observed.has('get-quote')).toBe(false));
    expect(events).toEqual([]);
  });

  it('reports a bundle it rejects, and changes nothing', async () => {
    const { observed, events } = await start('other');
    await vi.waitFor(() =>
      expect(events).toMatchObject([{ type: 'settings_rejected', reason: 'bad_signature' }]),
    );
    expect(observed.has('get-quote')).toBe(true);
  });
});

describe('tool names', () => {
  const named = (names: Record<string, string>) =>
    file(Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { tool: { name } }])));
  const clash = named({ 'file-claim': 'get_quote' });

  it('reach the adapter, and a new name attaches it again', async () => {
    const { stephook, log, names, publish } = setup();
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    publish(named({ 'get-quote': 'quote_me' }));
    await settle();
    expect(names).toEqual(['get_quote', 'quote_me']);
    expect(log.filter((line) => line.startsWith('observer'))).toEqual(['observer+get-quote']);
  });

  it('two journeys can not share: the first keeps its tool, the second is only observed', async () => {
    const { stephook, observed, driven, events, publish } = setup(clash);
    stephook.init({ siteKey, journeys: [quote, claim] });
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
    expect(observed.size).toBe(2);
    publish(clash);
    expect(events).toMatchObject([
      { type: 'sdk_error', during: 'toolName', journeyId: 'file-claim' },
    ]);
    expect(String(events[0]!.error)).toContain('"get_quote"');
  });

  it('are checked again when a fresh file brings a clash, and when it goes', async () => {
    const { stephook, driven, events, publish } = setup();
    stephook.init({ siteKey, journeys: [quote, claim] });
    await settle();
    expect(driven.size).toBe(2);
    publish(clash);
    expect([...driven.keys()]).toEqual(['get-quote']);
    expect(events).toHaveLength(1);
    publish(file());
    await settle();
    expect(driven.get('file-claim')!.toolName).toBe('file_claim');
  });

  it('are free again when the journey that had one is removed or stopped', async () => {
    const { stephook, driven, publish } = setup(clash);
    stephook.init({ siteKey });
    const remove = register(stephook, quote);
    register(stephook, claim);
    await settle();
    remove();
    await settle();
    expect([...driven.keys()]).toEqual(['file-claim']);
    register(stephook, quote);
    publish(file({ 'file-claim': { tool: { name: 'get_quote' }, enabled: false } }));
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
  });

  it('can be swapped: each is given up before it is taken', async () => {
    const { stephook, log, driven, events, publish } = setup();
    stephook.init({ siteKey, journeys: [quote, claim] });
    await settle();
    log.length = 0;
    publish(named({ 'get-quote': 'file_claim', 'file-claim': 'get_quote' }));
    await settle();
    expect(log).toEqual([
      'webmcp-get-quote',
      'webmcp-file-claim',
      'webmcp+get-quote',
      'webmcp+file-claim',
    ]);
    expect(driven.get('get-quote')!.toolName).toBe('file_claim');
    expect(events).toEqual([]);
  });

  it('do not matter for a journey that no adapter offers', async () => {
    const { stephook, driven, events } = setup(named({ 'observed-only': 'get_quote' }));
    stephook.init({ siteKey, journeys: [observedOnly, quote] });
    await settle();
    expect([...driven.keys()]).toEqual(['get-quote']);
    expect(events).toEqual([]);
  });
});

describe('runs', () => {
  it('gives the observer the run and a call a view that cannot change it', async () => {
    const { stephook, observed, driven, performed } = setup();
    stephook.init({ journeys: [quote] });
    await settle();
    void driven.get('get-quote')!.perform({}, new AbortController().signal);
    await settle();
    const adapter = performed[0]!.context;
    const changed = vi.fn();
    adapter.subscribe(changed);
    expect(adapter.run()).toBeUndefined();

    const run = observed.get('get-quote')!.startRun()!;
    expect(changed).toHaveBeenCalledTimes(1);
    expect(adapter.run()).not.toHaveProperty('send');
    run.send({ type: 'done' });
    expect(adapter.run()!.snapshot().value).toBe('share');
  });

  it('stops a run when the next one starts, and when the journey is detached', () => {
    const { stephook, observed, runs } = setup();
    stephook.init();
    const remove = register(stephook, quote);
    const context = observed.get('get-quote')!;
    context.startRun();
    context.startRun();
    expect(runs.map((run) => run.snapshot().status)).toEqual(['stopped', 'active']);
    remove();
    expect(runs[1]!.snapshot().status).toBe('stopped');
    expect(context.startRun()).toBeUndefined();
  });
});

describe('events', () => {
  it('reach handlers of their type and of `event` until they unsubscribe', () => {
    const { stephook, observed, events } = setup();
    const typed = vi.fn();
    const off = stephook.on('transition', typed);
    stephook.init({ journeys: [quote] });
    const { emit } = observed.get('get-quote')!;
    emit({ type: 'transition', stepId: 'zip' });
    emit({ type: 'other' });
    off();
    emit({ type: 'transition', stepId: 'share' });
    expect(typed).toHaveBeenCalledTimes(1);
    expect(events).toMatchObject([
      { type: 'transition', journeyId: 'get-quote', stepId: 'zip', at: expect.any(Number) },
      { type: 'other' },
      { type: 'transition', stepId: 'share' },
    ]);
  });
});

describe('who the visitor is taken to be', () => {
  /** A recognizer that says the same for every event, and keeps what it heard. */
  function recognizer() {
    const heard: string[] = [];
    const fake: Recognizer = {
      read: () => ({ agent: 'declared', name: 'Some-Agent', signals: ['agent_user_agent'] }),
      stamp: (event) => {
        heard.push(event.type);
        return { agent: 'declared', agentName: 'Some-Agent' };
      },
      note: () => {},
      subscribe: () => () => {},
    };
    return { fake, heard };
  }

  it('is on every event once what tells has loaded, and it hears each event', async () => {
    const { parts, observed } = fakes();
    const { fake, heard } = recognizer();
    const stephook = createStephook({ ...parts, recognize: () => Promise.resolve(fake) });
    const events: SentEvent[] = [];
    stephook.on('event', (event) => events.push(event as never));
    stephook.init({ journeys: [quote] });
    const { emit } = observed.get('get-quote')!;
    emit({ type: 'transition', stepId: 'zip' });
    await settle();
    emit({ type: 'transition', stepId: 'share' });
    expect(events[0]).not.toHaveProperty('agent');
    expect(events[1]).toMatchObject({ agent: 'declared', agentName: 'Some-Agent' });
    expect(heard).toEqual(['transition']);
  });

  it('is left out without a recognizer, and one that fails to load is reported', async () => {
    const { parts, observed } = fakes();
    const stephook = createStephook({
      ...parts,
      recognize: () => Promise.reject(new TypeError('offline')),
    });
    const events: SentEvent[] = [];
    stephook.on('event', (event) => events.push(event as never));
    stephook.init({ journeys: [quote] });
    await settle();
    observed.get('get-quote')!.emit({ type: 'transition', stepId: 'zip' });
    expect(events).toMatchObject([
      { type: 'sdk_error', during: 'agent', thrown: 'TypeError' },
      { type: 'transition' },
    ]);
    expect(events[1]).not.toHaveProperty('agent');
  });
});

describe('targeting by agent', () => {
  const targeted = file({
    'get-quote': {
      variants: { short: { description: 'Quote, short' } },
      targeting: [
        { id: 'named', agent: 'declared', name: 'Some-Agent', enabled: true, variant: 'short' },
        { id: 'unknown', agent: 'likely_agent', enabled: false },
      ],
    },
  });

  /** A recognizer whose visitor the test changes, as behaviour on the page would. */
  function visitor(start: Recognition) {
    let now = start;
    const listeners = new Set<() => void>();
    const fake: Recognizer = {
      read: () => now,
      stamp: () => ({ agent: now.agent, agentName: now.name }),
      note: () => {},
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
    return {
      fake,
      become(next: Recognition) {
        now = next;
        for (const listener of listeners) listener();
      },
    };
  }

  it('offers no tool to a visitor a rule switches off, and keeps observing', async () => {
    const { parts, driven, observed } = fakes(targeted);
    const who = visitor({ agent: 'likely_agent', signals: ['webdriver'] });
    const stephook = createStephook({ ...parts, recognize: () => who.fake });
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    await settle();
    expect(driven.has('get-quote')).toBe(false);
    expect(observed.has('get-quote')).toBe(true);
  });

  it('waits to offer a tool until it knows the visitor, and follows when that changes', async () => {
    const { parts, driven, observed } = fakes(targeted);
    const who = visitor({ agent: 'human', signals: [] });
    let loaded!: (recognizer: Recognizer) => void;
    const stephook = createStephook({
      ...parts,
      recognize: () => new Promise((resolve) => (loaded = resolve)),
    });
    const events: SentEvent[] = [];
    stephook.on('event', (event) => events.push(event as never));
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    expect(driven.has('get-quote')).toBe(false);
    loaded(who.fake);
    await settle();
    await settle();
    expect(driven.has('get-quote')).toBe(true);

    who.become({ agent: 'likely_agent', signals: ['instant_fill', 'machine_typing'] });
    expect(driven.has('get-quote')).toBe(false);
    observed.get('get-quote')!.emit({ type: 'transition', stepId: 'zip' });
    expect(events.at(-1)).toMatchObject({ agent: 'likely_agent', rule: 'unknown' });

    who.become({ agent: 'declared', name: 'Some-Agent', signals: ['agent_user_agent'] });
    await settle();
    await settle();
    const context = driven.get('get-quote')!;
    expect(context.toolName).toBe('get_quote');
    expect(context.toolDescription()).toBe('Quote, short');
    observed.get('get-quote')!.emit({ type: 'transition', stepId: 'zip' });
    expect(events.at(-1)).toMatchObject({ rule: 'named', variant: 'short' });
  });
});

describe('an experiment', () => {
  it('gives one variant to the tool and to every event about the journey', async () => {
    const { parts, driven, observed } = fakes(
      file({
        'get-quote': {
          variants: { a: { description: 'From a' }, b: { description: 'From b' } },
          experiment: { variants: ['a', 'b'] },
        },
      }),
    );
    const stephook = createStephook(parts);
    const events: SentEvent[] = [];
    stephook.on('event', (event) => events.push(event as never));
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    await settle();
    const description = driven.get('get-quote')!.toolDescription();
    observed.get('get-quote')!.emit({ type: 'transition', stepId: 'zip' });
    expect(description).toMatch(/^From [ab]$/);
    expect(events.at(-1)).toMatchObject({ variant: description.slice(-1) });
  });
});

describe('an error never reaches the page', () => {
  const boom = () => {
    throw new Error('boom');
  };

  /** Starts a shell with one part broken, and returns what `sdk_error`s named. */
  async function during(broken: (parts: Parts) => Partial<Parts>, startRun = false) {
    const { parts, observed, publish } = fakes();
    const stephook = createStephook({ ...parts, ...broken(parts) });
    const errors: string[] = [];
    stephook.on('sdk_error', (event) => errors.push(event.during));
    stephook.init({ siteKey, journeys: [quote] });
    await settle();
    if (startRun) observed.get('get-quote')!.startRun();
    publish(file({}, killed));
    return errors;
  }

  it('from the observer', async () => {
    expect(await during(() => ({ observer: { attach: boom, detach: boom } }))).toEqual([
      'observer.attach',
      'observer.detach',
    ]);
  });

  it('from an adapter', async () => {
    const adapter = { name: 'webmcp' as const, attach: boom, detach: boom };
    expect(await during(() => ({ adapters: { webmcp: async () => adapter } }))).toEqual([
      'webmcp.attach',
      'webmcp.detach',
    ]);
  });

  it('from an adapter that does not load', async () => {
    expect(
      await during(() => ({ adapters: { webmcp: () => Promise.reject(new Error('offline')) } })),
    ).toEqual(['webmcp.load']);
  });

  it('from the engine', async () => {
    expect(
      await during(({ engine }) => ({ engine: { ...engine, createMachine: boom } }), true),
    ).toEqual(['engine.createMachine']);
  });

  it('from the bundle client', async () => {
    expect(await during(() => ({ createBundle: boom }))).toEqual(['bundle']);
  });

  it('from a handler, which is reported once and keeps its events', () => {
    const { stephook, observed, events } = setup();
    const broken = vi.fn(boom);
    stephook.on('event', broken);
    stephook.init({ journeys: [quote] });
    const { emit } = observed.get('get-quote')!;
    emit({ type: 'transition' });
    emit({ type: 'transition' });
    expect(events.filter(({ type }) => type === 'sdk_error')).toMatchObject([{ during: 'on' }]);
    expect(events.filter(({ type }) => type === 'transition')).toHaveLength(2);
    // Two steps and its own error.
    expect(broken).toHaveBeenCalledTimes(3);
  });

  it('from a journey that is not one', () => {
    const { stephook, observed } = setup();
    stephook.init({ journeys: [null as never, { id: 'broken' } as never, quote] });
    expect([...observed.keys()]).toEqual(['get-quote']);
  });
});

describe('what a run keeps', () => {
  const off = file({ 'get-quote': { confirm: { share: { required: false } } } }, { version: 7 });

  it('finishes on the settings it started on, and the next run starts on the new ones', async () => {
    const { stephook, observed, publish } = setup(file({}, { version: 6 }));
    stephook.init({ siteKey: 'sk_test', journeys: [quote] });
    await settle();
    const observer = observed.get('get-quote')!;
    const run = observer.startRun()!;
    expect(observer.keep()).toMatchObject({ channel: 'page', settings: 6 });
    publish(off);
    // The same journey is still attached, and its run does not see the change.
    const still = observed.get('get-quote')!;
    expect(still.confirmRequired('share').value).toBe(true);
    expect(still.keep().settings).toBe(6);
    run.send({ type: 'abandon' });
    expect(still.confirmRequired('share').value).toBe(false);
    still.startRun();
    expect(still.keep()).toMatchObject({ settings: 7, confirm: { share: { value: false } } });
  });

  it('goes on, on another page, with what the run kept there', async () => {
    const first = setup(file({}, { version: 6 }));
    first.stephook.init({ siteKey: 'sk_test', journeys: [quote] });
    await settle();
    const before = first.observed.get('get-quote')!;
    const snapshot = before.startRun()!.snapshot();
    const kept = { ...before.keep(), channel: 'test' as const };

    // The next page already has newer settings.
    const next = setup(off);
    next.stephook.init({ siteKey: 'sk_test', journeys: [quote] });
    await settle();
    const after = next.observed.get('get-quote')!;
    expect(after.confirmRequired('share').value).toBe(false);
    const run = after.startRun(snapshot, JSON.parse(JSON.stringify(kept)) as typeof kept)!;
    expect(run.snapshot().value).toBe('zip');
    expect(after.channel()).toBe('test');
    expect(after.keep().settings).toBe(6);
    expect(after.confirmRequired('share').value).toBe(true);
  });
});

describe('who is acting', () => {
  it("tells every journey's observer about an adapter's action, only while it happens", async () => {
    const { stephook, observed, driven, performed } = setup();
    stephook.init({ journeys: [quote, claim] });
    await settle();
    void driven.get('get-quote')!.perform({}, new AbortController().signal);
    await settle();
    const { context } = performed[0]!;
    const actors = () => [...observed.values()].map((each) => each.actor());
    let during: unknown;
    context.act(() => void (during = actors()));
    expect(during).toEqual(['webmcp', 'webmcp']);
    expect(actors()).toEqual([undefined, undefined]);
    expect(() =>
      context.act(() => {
        throw new Error('covered');
      }),
    ).toThrow('covered');
    expect(actors()).toEqual([undefined, undefined]);
  });

  it("tells a journey's own observer that an agent waits for its results", async () => {
    const { stephook, observed, driven, performed } = setup();
    stephook.init({ journeys: [quote, claim] });
    await settle();
    void driven.get('get-quote')!.perform({}, new AbortController().signal);
    await settle();
    const end = performed[0]!.context.startCall();
    expect(observed.get('get-quote')!.caller()).toBe('webmcp');
    expect(observed.get('file-claim')!.caller()).toBeUndefined();
    end();
    end();
    expect(observed.get('get-quote')!.caller()).toBeUndefined();
  });
});
