import {
  defineJourney,
  type JourneyData,
  type JourneySettings,
  type SiteBundle,
} from '@stephook/protocol';
import { createMachine, type JourneyEngine, type Run } from '../src/engine';
import type {
  AgentAdapter,
  AdapterContext,
  Observer,
  ObserverContext,
  Parts,
  PerformRequest,
} from '../src/seams';
import type { BundleClient } from '../src/bundle';
import { REGISTER, type Register } from '../src/dev-hook';

/** A site bundle with these settings for its journeys, and no journey of its own. */
export const file = (
  journeys: Record<string, JourneySettings> = {},
  rest: Partial<SiteBundle> = {},
): SiteBundle => ({
  site: 'sk_test',
  environment: 'production',
  version: 1,
  configHash: '0'.repeat(64),
  publishedAt: '2026-12-15T00:00:00Z',
  expiresAt: '2999-01-01T00:00:00Z',
  // The host that the browser tests serve their pages from.
  allowedHosts: ['shop.example'],
  journeys: [],
  settings: { journeys },
  killed: { site: false, journeys: [] },
  ...rest,
});

/** What stops every journey of a site. */
export const killed = { killed: { site: true, journeys: [] } };

export const quote = defineJourney({
  id: 'get-quote',
  intent: 'check.quote',
  tool: { name: 'get_quote', description: 'Get a quote' },
  expose: ['webmcp'],
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [
    { fill: 'zip', schema: { type: 'string', description: 'ZIP code' } },
    { confirm: 'share' },
    { confirm: 'remind', required: false },
  ],
});

/** Adds a journey the way the testing helper does. */
export const register = (stephook: object, journey: JourneyData) =>
  (stephook as Record<symbol, Register>)[REGISTER]!(journey);

/** Lets pending promises settle: an adapter loads in a few microtasks. */
export const settle = () => new Promise((resolve) => setTimeout(resolve));

/** The real engine, keeping each run it starts. */
export function recordedEngine() {
  const runs: Run[] = [];
  const engine: JourneyEngine = {
    createMachine(definition, options) {
      const run = createMachine(definition, options);
      runs.push(run);
      return run;
    },
  };
  return { engine, runs };
}

/** Records what is attached, with each journey's context. */
export function fakeObserver(log: string[] = []) {
  const attached = new Map<string, ObserverContext>();
  const observer: Observer = {
    attach(journey: JourneyData, context) {
      log.push(`observer+${journey.id}`);
      attached.set(journey.id, context);
    },
    detach(id) {
      log.push(`observer-${id}`);
      attached.delete(id);
    },
  };
  return { observer, attached };
}

export function fakeDriver(log: string[] = [], names: string[] = []) {
  const attached = new Map<string, AdapterContext>();
  const adapter: AgentAdapter = {
    name: 'webmcp',
    attach(journey, context) {
      log.push(`webmcp+${journey.id}`);
      names.push(context.toolName);
      attached.set(journey.id, context);
    },
    detach(id) {
      log.push(`webmcp-${id}`);
      attached.delete(id);
    },
  };
  return { adapter, attached };
}

/** A bundle client whose bundle the test sets: `saved` is there at once, as a checked copy is. */
export function fakeBundle(saved?: SiteBundle) {
  let current = saved;
  let stopAll = false;
  const listeners = new Set<() => void>();
  const client: BundleClient = {
    get: () => current,
    halted: () => stopAll,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get source() {
      return current ? 'saved' : 'defaults';
    },
    get version() {
      return current?.version;
    },
    get configHash() {
      return current?.configHash;
    },
    get ingest() {
      return stopAll ? undefined : current?.ingest;
    },
    refresh: async () => {},
  };
  return {
    client,
    /** Everything is stopped, as by the global flag or a host the bundle doesn't list, or not. */
    halt(on: boolean) {
      stopAll = on;
      for (const listener of listeners) listener();
    },
    /** A fresh bundle arrives, or with `undefined` it is gone. */
    publish(next: SiteBundle | undefined) {
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

/** Every part faked, with `log` holding the order things were attached and detached in. */
export function fakes(saved?: SiteBundle) {
  const log: string[] = [];
  const names: string[] = [];
  const { engine, runs } = recordedEngine();
  const { observer, attached: observed } = fakeObserver(log);
  const { adapter, attached: driven } = fakeDriver(log, names);
  const { client, publish, halt } = fakeBundle(saved);
  /** Each call that reached the code that performs, which here does nothing and never answers. */
  const performed: PerformRequest[] = [];
  const parts: Parts = {
    engine,
    observer,
    adapters: { webmcp: () => Promise.resolve(adapter) },
    performer: async () => ({
      perform: (request) => {
        performed.push(request);
        return new Promise(() => {});
      },
    }),
    createBundle: () => client,
  };
  return { performed, parts, log, names, runs, observed, driven, adapter, observer, publish, halt };
}

/** A copy of `value` without the given fields. */
export function omit<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...value };
  for (const key of keys) delete copy[key];
  return copy;
}
