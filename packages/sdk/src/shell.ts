import {
  compileJourney,
  EVENT_SCHEMA_VERSION,
  isJourneyId,
  type Adapter,
  type EventType,
  type JourneyData,
  type JsonSchema,
  type MachineDefinition,
  type PerformChannel,
} from '@stephook/protocol';
import type { Recognizer } from './agent';
import type { Run } from './engine';
import { createEventBus, type EventHandler, type StephookEvent } from './events';
import type { CallResult, PerformErrorKind, PerformResult, ToolResult } from './perform/result';
import { createDraw } from './experiment';
import { createResolver, type Resolver } from './resolver';
import type {
  AdapterContext,
  AgentAdapter,
  JourneyContext,
  Link,
  RunKeep,
  ObserverContext,
  Parts,
  Performer,
  PerformRequest,
} from './seams';
import type { BundleClient } from './bundle';
import { sdkVersion } from './version';
import { DEV, type DevView } from './dev-hook';

export interface InitOptions {
  /**
   * The site's key. The SDK loads the site's bundle from StepHook with it: the journeys, and their
   * settings. Without one the SDK asks only `stephook dev`, on a page that is on localhost, and
   * makes no network request anywhere else.
   */
  siteKey?: string | undefined;
  /** Journeys for tests and local work. A site's own journeys come from StepHook, by its key. */
  journeys?: readonly JourneyData[];
  /**
   * For development: where `stephook dev` serves a bundle from this machine, when it isn't the
   * default `http://127.0.0.1:4319/bundle.json`. It is used, unsigned, only with `debug` on and on
   * a page that is on localhost; anywhere else it is ignored. A localhost page asks the default
   * address first, debug or not, with or without a site key, and says so in the console when it uses that bundle.
   */
  bundleUrl?: string;
  /** For development: checks each journey before it runs, and logs errors and warnings to the console. */
  debug?: boolean;
}

export interface PerformOptions {
  /** Stops the call. The run stays, and a later call goes on from where it is. */
  signal?: AbortSignal;
  /**
   * What the run is recorded as driven by: `bot` for the site's own code, such as its chatbot, or
   * `test`. Defaults to `bot`.
   */
  channel?: 'bot' | 'test';
}

/** A journey by its id, whether or not it is registered yet. */
export interface JourneyHandle {
  readonly id: string;
  /**
   * Does the journey's steps on the page, as the user would: it fills and clicks the real
   * elements, and the same run follows. `args` are the values for the journey's `fill` and
   * `choose` steps, by step id, and are checked before anything on the page is touched.
   *
   * At a `confirm` it waits for the user to answer on the site's own control. It never operates
   * that control, and nothing skips it.
   *
   * It resolves with how the run went and never rejects.
   */
  perform(args?: Record<string, unknown>, options?: PerformOptions): Promise<PerformResult>;
}

/** A tool your product team built from the page, for your own chatbot or any other code on it. */
export interface PageTool {
  /** The name a model calls it by. */
  name: string;
  /** A short name for people. */
  title?: string;
  /** What it does and when to use it, for the model. */
  description: string;
  /** What `call` takes, as JSON Schema. */
  inputSchema: {
    type: 'object';
    properties: Record<string, JsonSchema>;
    required: string[];
    additionalProperties: false;
  };
  /**
   * Does the tool's steps on the page, as the user would, and says how it went. It never rejects,
   * so hand the answer to the model as it is.
   *
   * Where the user has to answer on the page it doesn't wait: it answers
   * `waiting_for_confirmation` straight away. Once the user has answered, call it again with the
   * same arguments to get the result.
   */
  call(args?: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<ToolResult>;
}

export interface Stephook {
  /** Starts the SDK. Only the first call counts. */
  init(options?: InitOptions): void;
  /** Adds a journey, before or after `init`. Returns a function that removes it. */
  register(journey: JourneyData): () => void;
  /** The journey with this id, to perform it. */
  journey(id: string): JourneyHandle;
  /**
   * The tools that can do something on the page the user is on, for your own chatbot. It needs no
   * WebMCP: a tool is a name, a description, a JSON Schema and a function to call. Ask again before
   * each message to the model, since the list follows the page and what your product team publishes.
   *
   * It waits until the site's tools have loaded, and gives an empty list if there are none.
   */
  tools(): Promise<PageTool[]>;
  /**
   * Gives the ids your own analytics uses for this visit and person, so that results can be joined
   * with it. Every event from then on carries them. Give an id you already send to your analytics,
   * never a name or an email address.
   */
  identify(ids: { sessionId?: string; personId?: string }): void;
  /**
   * Gives a value the page knows, such as the signed-in customer's phone number, for the journeys
   * with a field that takes it: `stephook.setVariable('phone', user.phone)`. Call it whenever the
   * value is known or changes, before or after `init`. `null`, `undefined` or an empty text removes
   * it.
   *
   * Write the name out in full, one call for each: `stephook register` finds it by a text search.
   * It has 1 to 64 letters and digits and starts with a lowercase letter. The value is text or a
   * number, at most 1,024 characters. It stays in this page's memory: it is never stored, never
   * sent, and can't be read back.
   */
  setVariable(name: string, value: string | number | null | undefined): void;
  /**
   * Removes every variable. Call it when the user signs out or changes account without a page load,
   * or the next user's form could get the last one's details.
   */
  clearVariables(): void;
  /**
   * Calls `handler` for each event of a type, or for every event with `event`. Returns a function
   * that unsubscribes. Subscribe before `init` to hear what goes wrong in it. A handler only
   * listens: what it returns is ignored, and what it throws is reported as an `sdk_error`.
   */
  on<Type extends EventType>(type: Type, handler: EventHandler<Type>): () => void;
  on(type: 'event', handler: (event: StephookEvent) => void): () => void;
}

/** A journey while it is attached. */
interface Attachment {
  context: JourneyContext;
  listeners: Set<() => void>;
  run?: Run;
  tool?: Tool | undefined;
  /** The channel of each call in progress. */
  calls: Set<{ channel: PerformChannel }>;
  /** What the run keeps: what drives it, and the settings it started on. */
  keep: RunKeep;
  /** Aborts when the journey is detached, and its calls with it. */
  ended: AbortController;
  /** The values of a link in progress that are still to fill. A run that starts keeps them. */
  link?: Record<string, unknown> | undefined;
}

/** How long a link waits for its journey to be registered and ready. */
const LINK_WAIT = 10_000;

/** A journey's place with its adapters. A new one is made each time, so a late adapter can tell. */
interface Tool {
  name: string;
  adapters: Set<AgentAdapter>;
}

interface Registered {
  journey: JourneyData;
  resolver: Resolver;
  /** `false` while debug mode is still checking it. */
  ready: boolean;
  /** Settles when debug mode has checked it. */
  checked?: Promise<void>;
  machine?: MachineDefinition;
  attachment?: Attachment | undefined;
}

/** An analytics id as an event carries it: a string of at most 128 characters, or nothing. */
const idOf = (id: unknown) =>
  typeof id === 'string' && id !== '' && id.length <= 128 ? id : undefined;

/**
 * One per event, so that an event received twice is counted once. `randomUUID` is only there on a
 * secure page. Elsewhere the time and a random number tell two events apart well enough.
 */
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${String(Math.random()).slice(2)}`;

export function createStephook(parts: Parts): Stephook {
  const registry = new Map<string, Registered>();
  let ids: { sessionId?: string | undefined; personId?: string | undefined } = {};
  // One per load of the page, kept nowhere: it ties the events of one visit to a page together.
  const pageVisitId = newId();
  let recognizer: Recognizer | undefined;
  // The bus leaves out what is not there.
  const bus = createEventBus((event) => ({
    ...recognizer?.stamp(event),
    schemaVersion: EVENT_SCHEMA_VERSION,
    eventId: newId(),
    site: options?.siteKey,
    configHash: bundle?.configHash,
    bundleVersion: bundle?.version,
    source: bundle?.source ?? 'defaults',
    sdkVersion,
    install: parts.install ?? 'npm',
    pageVisitId,
    ...ids,
    ...ofJourney(event.journeyId),
  }));
  const { guard, report } = bus;
  /** What an event about a journey says: its intent, the visitor's rule, and the variant they read. */
  function ofJourney(id: string | undefined) {
    const entry = id === undefined ? undefined : registry.get(id);
    if (!entry) return {};
    const { journey, resolver } = entry;
    return { intent: journey.intent, rule: resolver.rule()?.id, variant: resolver.variant() };
  }
  /** Settles once the visitor's class is known, or could not be. */
  let recognized: Promise<unknown> = Promise.resolve();
  /** What the page gave with `setVariable`. In memory only, and read only to fill in a field. */
  const variables = new Map<string, unknown>();
  const loading = new Map<Adapter, Promise<AgentAdapter | undefined>>();
  let options: InitOptions | undefined;
  /** Settles once the site's bundle has loaded, or could not. */
  let loaded: Promise<unknown> | undefined;
  let bundle: BundleClient | undefined;
  /** The journeys of the bundle in use: each one's text, and what removes it. */
  const published = new Map<string, { text: string; remove: () => void }>();
  /** The tool problems already reported: name clashes, and missing names or descriptions. */
  const clashes = new Set<string>();
  /** The channel acting on the page at this moment. */
  let actor: PerformChannel | undefined;
  let performer: Promise<Performer> | undefined;
  let applying = false;
  let stale = false;
  /** The link that waits for its journey. */
  let link: Link | undefined;
  /** The development overlay's listeners: told when the journeys or the bundle change. */
  const watchers = new Set<() => void>();

  const changed = () => {
    for (const watcher of [...watchers]) guard('dev', watcher);
  };

  const layers = {
    draw: createDraw(),
    bundle: () => guard('bundle.get', () => bundle?.get()),
    halted: () => guard('bundle.halted', () => bundle?.halted()),
    visitor: () => recognizer?.read(),
  };

  /** Loads an adapter once, however many journeys need it. */
  const load = (name: Adapter) => {
    let adapter = loading.get(name);
    if (adapter === undefined) {
      // No agent is offered a journey before the rules know who the visitor is.
      adapter = recognized
        .then(() => parts.adapters[name]?.())
        .catch((error: unknown) => {
          report(`${name}.load`, error);
          return undefined;
        });
      loading.set(name, adapter);
    }
    return adapter;
  };

  const notify = (entry: Registered) => {
    for (const listener of [...(entry.attachment?.listeners ?? [])]) {
      guard('subscribe', listener, entry.journey.id);
    }
  };

  const attach = (entry: Registered) => {
    const { journey, resolver } = entry;
    const { id } = journey;
    const listeners = new Set<() => void>();
    const context: JourneyContext = {
      confirmRequired: (step) => attachment.keep.confirm[step] ?? resolver.confirmRequired(step),
      emit: (event) => bus.emit({ ...event, journeyId: id }),
      subscribe(listener) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      run: () => attachment.run?.view,
      keep: () => attachment.keep,
    };
    const attachment: Attachment = {
      context,
      listeners,
      calls: new Set(),
      keep: { channel: 'page', settings: null, confirm: {} },
      ended: new AbortController(),
    };
    entry.attachment = attachment;

    const startRun = (snapshot?: ReturnType<Run['snapshot']>, kept?: RunKeep) =>
      guard(
        'engine.createMachine',
        () => {
          if (entry.attachment !== attachment) return undefined;
          entry.machine ??= compileJourney(journey);
          const run = parts.engine.createMachine(entry.machine, {
            report: (error) => report('engine', error, id),
            ...(snapshot && { snapshot }),
          });
          const previous = attachment.run;
          attachment.run = run;
          const confirm: RunKeep['confirm'] = {};
          for (const step of Object.keys(entry.machine.states)) {
            confirm[step] = resolver.confirmRequired(step);
          }
          attachment.keep = kept ?? {
            channel: [...attachment.calls][0]?.channel ?? 'page',
            settings: bundle?.version ?? null,
            confirm,
            ...(attachment.link && { link: attachment.link }),
          };
          // Once the run is over, the journey follows the settings of the day again.
          run.subscribe(({ status }) => {
            if (status === 'active' || attachment.run !== run) return;
            attachment.keep.confirm = {};
            delete attachment.keep.link;
          });
          if (previous) guard('engine.stop', () => previous.stop(), id);
          notify(entry);
          return run;
        },
        id,
      );
    const observed: ObserverContext = {
      ...context,
      startRun,
      actor: () => actor,
      caller: () => {
        const { calls, keep } = attachment;
        const [call] = calls;
        // One that was told to come back still waits, also on the page after.
        return call?.channel ?? (keep.owed && keep.channel !== 'page' ? keep.channel : undefined);
      },
      channel: () => attachment.keep.channel,
      report: (error) => report('observer', error, id),
    };
    guard('observer.attach', () => parts.observer?.attach(journey, observed), id);
  };

  const notRun = (kind: PerformErrorKind, message: string): PerformResult => ({
    status: 'not_run',
    error: { kind, message },
  });
  const turnedOff = (id: string) => notRun('turned_off', `The journey "${id}" is turned off.`);

  /** Performs a journey for one call, on any channel. Never rejects. */
  const perform = async (
    entry: Registered,
    attachment: Attachment,
    input: unknown,
    channel: PerformChannel,
    request: Pick<PerformRequest, 'atConfirm' | 'name' | 'link'> & {
      signal?: AbortSignal | undefined;
    },
  ): Promise<CallResult> => {
    const { journey } = entry;
    const { ended } = attachment;
    try {
      const loading = (performer ??= Promise.resolve().then(() => {
        if (!parts.performer) throw new Error('This build can not perform a journey.');
        return parts.performer();
      }));
      // A chunk that did not load is asked for again by the next call.
      loading.catch(() => (performer = undefined));
      const { perform } = await loading;
      if (ended.signal.aborted) return turnedOff(journey.id);
      const result = await perform(
        {
          ...request,
          journey,
          signal: request.signal ? AbortSignal.any([request.signal, ended.signal]) : ended.signal,
          context: {
            ...attachment.context,
            act(action) {
              const before = actor;
              actor = channel;
              try {
                action();
              } finally {
                actor = before;
              }
            },
            variable: (name) => variables.get(name),
            startCall() {
              const call = { channel };
              attachment.calls.add(call);
              // A run that started by itself, or that the user started, is this channel's from here.
              const { keep, run } = attachment;
              if (keep.channel === 'page' && run?.snapshot().status === 'active') {
                keep.channel = channel;
              }
              return () => void attachment.calls.delete(call);
            },
            rest(args) {
              attachment.link = args;
              if (args) attachment.keep.link = args;
              else delete attachment.keep.link;
            },
          },
        },
        input,
      );
      // Stopped because the journey went, not because the caller asked.
      return ended.signal.aborted && result.error?.kind === 'cancelled'
        ? turnedOff(journey.id)
        : result;
    } catch (error) {
      report(`${channel}.perform`, error, journey.id);
      return {
        status: 'failed',
        error: { kind: 'unexpected', message: 'This task broke on the page.' },
      };
    }
  };

  const performById = async (
    id: string,
    input: unknown,
    { channel, signal }: PerformOptions = {},
  ): Promise<PerformResult> => {
    const entry = registry.get(id);
    await entry?.checked;
    if (options === undefined || entry === undefined || registry.get(id) !== entry) {
      return notRun(
        'not_registered',
        `No journey "${id}" is registered${options === undefined ? ': call init first' : ''}.`,
      );
    }
    const { attachment } = entry;
    if (attachment === undefined) return turnedOff(id);
    const result = await perform(entry, attachment, input, channel === 'test' ? 'test' : 'bot', {
      atConfirm: 'wait',
      signal,
    });
    return result as PerformResult;
  };

  /** A link that does nothing is otherwise silent: in debug mode, say why on the console. */
  const linkLost = (journey: string, why: string) => {
    if (options?.debug) console.warn(`[stephook] The link to "${journey}" did nothing: ${why}.`);
  };

  const ignoreLink = (reason: string, journeyId?: string) => {
    link = undefined;
    linkLost(journeyId ?? 'a journey', reason);
    bus.emit({ type: 'link_ignored', reason, journeyId });
  };

  /** Hands the waiting link to the link adapter, once its journey is attached there. */
  const openLink = () => {
    const entry = link && registry.get(link.journey);
    if (link === undefined || options === undefined || !entry?.ready) return;
    const { id } = entry.journey;
    if (!entry.resolver.offered()) return ignoreLink('turned_off', id);
    if (!entry.resolver.expose().value.includes('url')) return ignoreLink('not_exposed', id);
    const adapter = [...(entry.attachment?.tool?.adapters ?? [])].find(({ open }) => open);
    if (adapter === undefined) return;
    const opened = link;
    link = undefined;
    guard('url.open', () => adapter.open?.(id, opened), id);
  };

  const takeLink = (taken: Link | 'framed') => {
    if (taken === 'framed') return ignoreLink('framed');
    link = taken;
    openLink();
    setTimeout(() => {
      if (link !== taken) return;
      if (registry.has(taken.journey)) return ignoreLink('not_ready', taken.journey);
      link = undefined;
      linkLost(taken.journey, 'no journey with that id loaded; check the site bundle');
      // The name goes on only if it could be a journey's: a link can say anything.
      bus.emit({
        type: 'unknown_journey',
        name: isJourneyId(taken.journey) ? taken.journey : 'invalid',
      });
    }, LINK_WAIT);
  };

  const toolContext = (
    entry: Registered,
    attachment: Attachment,
    name: string,
    channel: PerformChannel,
  ): AdapterContext => ({
    ...attachment.context,
    toolName: name,
    toolDescription: () => entry.resolver.tool('description').value ?? '',
    perform: (input, signal, link) =>
      perform(entry, attachment, input, channel, { atConfirm: 'return', name, signal, link }),
  });

  const attachDrivers = (entry: Registered, attachment: Attachment, name: string) => {
    const { journey } = entry;
    const tool: Tool = { name, adapters: new Set() };
    attachment.tool = tool;
    for (const driverName of entry.resolver.expose().value) {
      void load(driverName).then((adapter) => {
        // The journey may have been stopped, removed or renamed while the adapter loaded.
        if (adapter === undefined || entry.attachment?.tool !== tool) return;
        tool.adapters.add(adapter);
        guard(
          `${driverName}.attach`,
          () => adapter.attach(journey, toolContext(entry, attachment, name, driverName)),
          journey.id,
        );
        if (!adapter.open) return;
        // A link from the page before, whose run goes on here.
        const rest = attachment.keep.link;
        if (rest && attachment.run?.snapshot().status === 'active') {
          guard(
            'url.open',
            () => adapter.open?.(journey.id, { journey: journey.id, args: rest, resumed: true }),
            journey.id,
          );
        }
        openLink();
      });
    }
  };

  const detachDrivers = ({ attachment, journey }: Registered) => {
    const tool = attachment?.tool;
    if (attachment === undefined || tool === undefined) return;
    attachment.tool = undefined;
    for (const adapter of tool.adapters) {
      guard(`${adapter.name}.detach`, () => adapter.detach(journey.id), journey.id);
    }
  };

  const detach = (entry: Registered) => {
    const { attachment, journey } = entry;
    if (attachment === undefined) return;
    attachment.listeners.clear();
    attachment.ended.abort();
    // Adapters first, so no agent can act on a journey that nothing observes.
    detachDrivers(entry);
    entry.attachment = undefined;
    guard('observer.detach', () => parts.observer?.detach(journey.id), journey.id);
    guard('engine.stop', () => attachment.run?.stop(), journey.id);
  };

  const isRunning = ({ ready, resolver }: Registered) => ready && !resolver.stopped();
  const isExposed = ({ resolver }: Registered) => resolver.expose().value.length > 0;

  /**
   * The tool name of each journey that agents are offered, and with `all`, of the rest too: the page's
   * own code gets every tool. A name goes to the first journey that has it, offered ones first.
   */
  const nameTools = (running: Registered[], all?: boolean) => {
    const owners = new Map<string, Registered>();
    const names = new Map<Registered, string>();
    const rest = all ? running.filter((each) => !isExposed(each)) : [];
    for (const entry of [...running.filter(isExposed), ...rest]) {
      const { resolver } = entry;
      const expose = resolver.expose().value;
      if (!resolver.offered()) continue;
      const { id } = entry.journey;
      const name = resolver.tool('name').value;
      const missing = [
        name === undefined && 'name',
        resolver.tool('description').value === undefined && 'description',
      ].filter(Boolean);
      if (name === undefined || missing.length > 0) {
        // Offered to nobody and named by nobody: it is only observed.
        if (expose.length === 0) continue;
        const unnamed = `missing ${id} ${missing.join(' ')}`;
        if (clashes.has(unnamed)) continue;
        clashes.add(unnamed);
        report(
          'tool',
          new Error(
            `The journey "${id}" is offered ${expose.map((each) => (each === 'url' ? 'by link' : `through ${each}`)).join(' and ')} but has no tool ` +
              `${missing.join(' or ')}, so agents are not offered it.`,
          ),
          id,
        );
        continue;
      }
      const owner = owners.get(name)?.journey.id;
      if (owner === undefined) {
        owners.set(name, entry);
        names.set(entry, name);
        continue;
      }
      const clash = `${owner} ${id} ${name}`;
      if (clashes.has(clash)) continue;
      clashes.add(clash);
      report(
        'toolName',
        new Error(
          `The journeys "${owner}" and "${id}" share the tool name "${name}", so agents ` +
            `are not offered "${id}".`,
        ),
        id,
      );
    }
    return names;
  };

  /** Attaches and detaches journeys to match what is registered and what settings say. */
  const apply = () => {
    if (options === undefined) return;
    // A handler or a module may register a journey meanwhile: finish, then go again.
    stale = true;
    if (applying) return;
    applying = true;
    try {
      while (stale) {
        stale = false;
        const entries = [...registry.values()].filter(({ ready }) => ready);
        const running = entries.filter(isRunning);
        const names = nameTools(running);
        // Every name is given up before any is taken, so two journeys can swap theirs.
        for (const entry of entries) {
          if (!running.includes(entry)) detach(entry);
          else if (entry.attachment?.tool?.name !== names.get(entry)) detachDrivers(entry);
        }
        for (const entry of running) {
          if (registry.get(entry.journey.id) !== entry) continue;
          if (entry.attachment === undefined) attach(entry);
          const name = names.get(entry);
          if (name !== undefined && entry.attachment && entry.attachment.tool === undefined) {
            attachDrivers(entry, entry.attachment, name);
          }
        }
      }
    } finally {
      applying = false;
    }
    openLink();
  };

  /** The tools of this page for its own code. Never rejects. */
  const pageTools = async (): Promise<PageTool[]> => {
    try {
      await loaded;
      await recognized;
      await Promise.all([...registry.values()].map(({ checked }) => checked));
      const createTool = options && (await parts.createTool?.());
      if (!createTool) return [];
      return [...nameTools([...registry.values()].filter(isRunning), true)].flatMap(
        ([entry, name]) => {
          const { attachment, journey } = entry;
          if (!attachment) return [];
          const tool = createTool(journey, toolContext(entry, attachment, name, 'bot'), 'bot');
          if (!tool.isUseful()) return [];
          const { title, description, inputSchema } = tool.describe();
          return {
            name,
            ...(title !== undefined && { title }),
            description,
            inputSchema: inputSchema as PageTool['inputSchema'],
            call: (args = {}, { signal } = {}) =>
              tool.call(args, signal ?? new AbortController().signal),
          };
        },
      );
    } catch (error) {
      report('tools', error);
      return [];
    }
  };

  /** Checks a journey in debug mode. The validator is its own chunk and never loads otherwise. */
  const check = async (entry: Registered) => {
    const { id } = entry.journey;
    try {
      const { validateJourney } = await import('@stephook/protocol/validate');
      const result = validateJourney(entry.journey);
      if (!result.ok) {
        const why = result.errors.map(({ path, message }) => `${path}: ${message}`).join('\n');
        throw new Error(`The journey "${id}" is not valid, so it does not run.\n${why}`);
      }
      for (const { message } of result.warnings) {
        console.warn(`[stephook] The journey "${id}": ${message}`);
      }
    } catch (error) {
      report('validate', error, id);
      if (registry.get(id) === entry) registry.delete(id);
      return;
    }
    if (registry.get(id) !== entry) return;
    entry.ready = true;
    apply();
  };

  const start = (entry: Registered) => {
    if (options === undefined) return;
    if (options.debug) {
      entry.checked = check(entry);
      return;
    }
    entry.ready = true;
    apply();
  };

  const add = (journey: JourneyData): (() => void) => {
    const entry = guard('register', () => {
      if (registry.has(journey.id)) {
        throw new Error(`The journey "${journey.id}" is already registered.`);
      }
      const added: Registered = {
        journey,
        resolver: createResolver(journey, layers),
        ready: false,
      };
      registry.set(journey.id, added);
      start(added);
      return added;
    });
    return () => {
      if (entry === undefined || registry.get(entry.journey.id) !== entry) return;
      registry.delete(entry.journey.id);
      detach(entry);
      // Its tool name is free again.
      apply();
    };
  };

  /** Registers the journeys of the bundle in use, and removes those it no longer has. */
  const publish = () => {
    const journeys = guard('bundle.get', () => bundle?.get()?.journeys) ?? [];
    const texts = new Map(journeys.map((journey) => [journey.id, JSON.stringify(journey)]));
    for (const [id, { text, remove }] of [...published]) {
      // A journey that changed is a new one: a run never goes on on another version.
      if (texts.get(id) === text) continue;
      published.delete(id);
      remove();
    }
    for (const journey of journeys) {
      if (published.has(journey.id)) continue;
      const text = texts.get(journey.id)!;
      // StepHook's wins over one in the page's own code, so what a product team publishes is used.
      const own = registry.get(journey.id);
      if (own) {
        console.warn(`[stephook] The page's own journey "${journey.id}" gives way to StepHook's.`);
        registry.delete(journey.id);
        detach(own);
      }
      published.set(journey.id, { text, remove: add(journey) });
    }
    changed();
  };

  const made = {
    init(input = {}) {
      guard('init', () => {
        if (parts.hasPage?.() === false) return;
        if (options !== undefined) {
          if (options.debug) console.warn('[stephook] init was already called.');
          return;
        }
        options = { ...input };
        const { siteKey, bundleUrl, journeys = [], debug } = options;
        // A placeholder left from a sample is the usual reason nothing loads, and nothing else says so.
        if (siteKey !== undefined && !/^[a-z0-9]+_[a-z0-9]+$/.test(siteKey)) {
          console.warn(`[stephook] "${siteKey}" is not a site key: copy yours from the dashboard.`);
        }
        if (parts.recognize) {
          const { recognize } = parts;
          recognized = Promise.resolve()
            .then(() => recognize(() => actor !== undefined))
            .then((made) => {
              recognizer = made;
              // A visitor taken for someone else is offered what the rules give them now.
              made.subscribe(() => {
                apply();
                for (const entry of [...registry.values()]) notify(entry);
              });
              apply();
            })
            .catch((error: unknown) => report('agent', error));
        }
        if (debug) {
          bus.on('sdk_error', ({ during, error }) => console.error(`[stephook] ${during}:`, error));
        }
        if (siteKey !== undefined && parts.createBeacon) {
          // The code that sends is loaded apart. Each event goes to it once it is there, in order.
          const { createBeacon } = parts;
          const made = Promise.resolve().then(() => createBeacon(() => bundle?.ingest));
          made.catch((error: unknown) => report('beacon', error));
          bus.on(
            'event',
            (event) =>
              void made.then(
                (beacon) => beacon.add(event),
                () => undefined,
              ),
          );
        }
        // With no site key the client asks this machine alone, and only on a page that is on it.
        guard('bundle', () => {
          bundle = parts.createBundle({
            siteKey,
            localUrl: debug ? bundleUrl : undefined,
            onRejected: (reason) => bus.emit({ type: 'settings_rejected', reason }),
            report: (error) => report('bundle', error),
          });
          bundle.subscribe(() => {
            publish();
            apply();
            for (const entry of [...registry.values()]) notify(entry);
          });
        });
        for (const entry of [...registry.values()]) start(entry);
        for (const journey of journeys) add(journey);
        publish();
        parts.links?.(takeLink);
        // Last, so the page starts on the saved copy and a fetched bundle changes it.
        loaded = bundle?.refresh();
      });
    },
    register: add,
    journey: (id) => ({ id, perform: (args, given) => performById(id, args, given) }),
    tools: pageTools,
    identify(given) {
      ids = { sessionId: idOf(given?.sessionId), personId: idOf(given?.personId) };
    },
    setVariable(name, value) {
      // A server has many users and one memory: nothing of theirs is kept there.
      if (parts.hasPage?.() === false) return;
      if (value === null || value === undefined || value === '') variables.delete(name);
      else variables.set(name, value);
      changed();
    },
    clearVariables() {
      variables.clear();
      changed();
    },
    on: (type: string, handler: (event: never) => void) =>
      bus.on(type, handler as (event: unknown) => void),
    [DEV]: (): DevView => ({
      bundle: bundle?.get(),
      source: bundle?.source,
      watch: (watcher) => {
        watchers.add(watcher);
        return () => void watchers.delete(watcher);
      },
      variables: [...variables.keys()],
      journeys: [...registry.values()].map(({ journey, resolver, attachment }) => ({
        journey,
        resolver,
        attached: !!attachment,
      })),
    }),
  } as Stephook;
  // Where `@stephook/sdk/testing` finds an SDK the page imported from npm, as it finds the script
  // tag's on `window.stephook`: under a registry symbol, and on `window.stephook` when its helpers
  // opened the page. Not part of the API: application code never performs a journey.
  const held = globalThis as Record<PropertyKey, unknown>;
  held[Symbol.for('stephook')] ??= made;
  if (held.__stephookTest !== undefined) held.stephook ??= made;
  return made;
}
