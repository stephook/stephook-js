import {
  compileJourney,
  EVENT_SCHEMA_VERSION,
  type Adapter,
  type EventType,
  type JourneyData,
  type JsonSchema,
  type MachineDefinition,
  type PerformChannel,
  workflowNamePattern,
} from '@stephook/protocol';
import type { Recognizer } from './agent';
import type { ApiOptions } from './api/options';
import type { Run } from './engine';
import { createEventBus, type EventHandler, type StephookEvent } from './events';
import type { CallResult, PerformErrorKind, PerformResult, ToolResult } from './perform/result';
import { createDraw } from './experiment';
import { createResolver, type Resolver } from './resolver';
import type {
  AdapterContext,
  AgentAdapter,
  Inside,
  JourneyContext,
  RunKeep,
  ObserverContext,
  Parts,
  Performer,
  PerformRequest,
} from './seams';
import type { BundleClient } from './bundle';
import { sdkVersion } from './version';
import { newId } from './id';
import { isScript, loadValidate } from './loaders';
import { DEV, PERFORM, REGISTER, type DevView, type PerformById, type Register } from './dev-hook';

/**
 * Gives what the page knows now, or nothing. It is asked again for each field, so it has to look
 * at who is signed in at that moment, never at a copy.
 */
export type Variable = () =>
  string | number | null | undefined | Promise<string | number | null | undefined>;

/** One piece of work that calls tools, such as a conversation. */
export interface Trace {
  /** What kind of work it is, such as `support-chat`: letters, digits, `_`, `-` and `.`, at most 64. */
  workflow: string;
  /**
   * The id you already have for it, such as the conversation's: text or a number, at most 128
   * characters, and never a person's. One with an `@` is left out. Give `stephook.trace` on your server
   * the same one, and StepHook shows the calls on both sides together.
   */
  id: string | number | null | undefined;
}

/** The ids your own analytics uses. */
export interface AnalyticsIds {
  /** The visit. Text or a number, at most 128 characters. */
  sessionId?: string | number | null | undefined;
  /** The person. The same, and never a name or an email address: one with an `@` is left out. */
  personId?: string | number | null | undefined;
}

export interface InitOptions extends ApiOptions {
  /**
   * The site's key. The SDK loads the site's bundle from StepHook with it: the journeys, and their
   * settings. Without one the SDK asks only `stephook dev`, on a page that is on localhost, and
   * makes no network request anywhere else.
   */
  siteKey?: string | undefined;
  /**
   * What your page knows about its customer, for the journeys with a field that takes it: a function
   * for each, such as `phone: async () => (await getCurrentUser())?.phone`. StepHook asks it each
   * time it is about to fill a field, and keeps no copy, so there is nothing to clear when the
   * customer signs out: the function then returns nothing.
   *
   * Read the live session or ask your server. Never return a value kept in `localStorage`, in
   * `sessionStorage` or in a variable of your own: it can be the last customer's.
   *
   * A name has 1 to 64 letters and digits and starts with a lowercase letter. Write it out here:
   * `stephook register` finds it by a text search. The value is text or a number, at most 1,024
   * characters. A function that takes over 3 seconds counts as having nothing.
   */
  variables?: Record<string, Variable>;
  /**
   * Gives the ids your own analytics uses for this visit and person, so that results can be joined
   * with it. It is asked for each event as it happens, so it can't be asynchronous.
   */
  identify?: () => AnalyticsIds | null | undefined;
  /**
   * Gives the conversation your chatbot is in now, so that StepHook can show which tools were called in
   * it and in which order. It is asked at each call, so it can't be asynchronous, and StepHook never
   * gets what was said. Only in the npm package: the script tag has no room for it.
   */
  trace?: () => Trace | null | undefined;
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

/** A tool your product team built from the page, for your own chatbot or any other code on it. */
export interface PageTool {
  /** The name a model calls it by. */
  name: string;
  /** A short name for people. */
  title?: string;
  /** What it does and when to use it, for the model. */
  description: string;
  /** The arguments `callTool` takes, as JSON Schema. */
  inputSchema: {
    type: 'object';
    properties: Record<string, JsonSchema>;
    required: string[];
    additionalProperties: false;
  };
}

export interface Stephook {
  /**
   * Starts the SDK. Only the first call does. A later one can give `variables`, `identify`, `trace`,
   * `apis`, `user` or `confirm` again, which take the place of the ones before, and everything else in it is
   * ignored.
   *
   * Nothing has to wait for it. It settles once what your product team published has loaded, or after
   * a few seconds when that can't be reached, and never rejects. Await it before you start a chat whose
   * library copies the descriptions of your own tools once (see `wrap`).
   */
  init(options?: InitOptions): Promise<void>;
  /**
   * The tools that can do something on the page the user is on, for your own chatbot. It needs no
   * WebMCP: a tool is plain data, with a name, a description and a JSON Schema. Ask again before each
   * message to the model, since the list follows the page and what your product team publishes.
   *
   * It waits until the site's tools have loaded, and gives an empty list if there are none.
   */
  tools(): Promise<PageTool[]>;
  /**
   * Does the steps of the tool with this name on the page, as the user would, and says how it went.
   * It never rejects, so hand the answer to the model as it is.
   *
   * Where the user has to answer on the page it doesn't wait: it answers
   * `waiting_for_confirmation` straight away. From then on `tools()` has one more tool, with the same
   * name and `_status` at its end, that says how it went. It takes nothing and changes nothing.
   *
   * Calls take turns: a model can ask for several at once, and the page can do one at a time.
   */
  callTool(name: string, args?: unknown, options?: { signal?: AbortSignal }): Promise<ToolResult>;
  /**
   * Gives back tools of your own, each as its library made it, with the description your product
   * team published. It takes one tool, a list, or an object of tools by name. The functions run as
   * before, and StepHook counts that they ran and whether they threw: never what went in or came
   * out. Never pass it what `tools()` gives: those have their words already.
   *
   * Wrap at any time, also before `init`: a tool reads its description each time it is asked for, and
   * keeps the one in your code until the site's words have loaded. Anyone who opens the page can
   * read a published description, as they can the one in your code.
   *
   * Only in the npm package: the script tag has no `wrap`.
   */
  wrap<Tools>(tools: Tools): Tools;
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
}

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

/**
 * An analytics id as an event carries it: text of at most 128 characters, or nothing. Some analytics
 * use an email address as the person's id, and StepHook never gets one.
 */
const idOf = (id: unknown) => {
  const text = Number.isFinite(id) ? String(id) : id;
  return typeof text === 'string' && /^[^@]{1,128}$/.test(text) ? text : undefined;
};

/** The options a later `init` can give again. */
const AGAIN = ['variables', 'identify'];
if (!isScript) AGAIN.push('trace');
const OPTIONS = [...AGAIN, 'siteKey', 'journeys', 'bundleUrl', 'debug'];

export function createStephook(parts: Parts): Stephook {
  const registry = new Map<string, Registered>();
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
    ...idsNow(),
    ...ofJourney(event.journeyId),
  }));
  const { guard, report } = bus;
  /** The page's own functions, asked each time. What they answer is never kept. */
  let variables: Record<string, Variable> = {};
  let identify: InitOptions['identify'];
  let hasIdsFailed = false;
  /** Whose event it is, asked as it happens: an answer that came later could be the next user's. */
  function idsNow() {
    try {
      const given: unknown = identify?.();
      if (typeof (given as PromiseLike<unknown> | undefined)?.then === 'function') {
        void Promise.resolve(given).catch(() => undefined);
        throw new TypeError('identify returned a promise. It has to return the ids themselves.');
      }
      const { sessionId, personId } = (given ?? {}) as AnalyticsIds;
      return { sessionId: idOf(sessionId), personId: idOf(personId) };
    } catch (error) {
      // Once: the report is an event too, and asks again.
      if (!hasIdsFailed) {
        hasIdsFailed = true;
        report('identify', error);
      }
      return {};
    }
  }
  /** What an event about a journey says: its intent, the visitor's rule, and the variant they read. */
  function ofJourney(id: string | undefined) {
    const entry = id === undefined ? undefined : registry.get(id);
    if (!entry) return {};
    const { journey, resolver } = entry;
    return { intent: journey.intent, rule: resolver.rule()?.id, variant: resolver.variant() };
  }
  /** Settles once the visitor's class is known, or could not be. */
  let recognized: Promise<unknown> = Promise.resolve();
  const loading = new Map<Adapter, Promise<AgentAdapter | undefined>>();
  let options: InitOptions | undefined;
  /** Settles once the site's bundle has loaded, or could not. */
  let loaded: Promise<void> | undefined;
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
          };
          // Once the run is over, the journey follows the settings of the day again.
          run.subscribe(({ status }) => {
            if (status === 'active' || attachment.run !== run) return;
            attachment.keep.confirm = {};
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
  const broken = {
    status: 'failed',
    error: { kind: 'unexpected', message: 'This task broke on the page.' },
  } as const;
  const turnedOff = (id: string) => notRun('turned_off', `The journey "${id}" is turned off.`);

  const variable = async (name: string, id?: string) => {
    try {
      return { value: Object.hasOwn(variables, name) ? await variables[name]!() : undefined };
    } catch (error) {
      report('variables', error, id);
      return undefined;
    }
  };

  let given: InitOptions['trace'];
  /** How many calls each conversation has had on this page. */
  const counts: Record<string, number> = {};
  const trace: Inside['trace'] | undefined = isScript
    ? undefined
    : () => {
        const { workflow, id } = guard('trace', () => given?.()) ?? {};
        const traceId = idOf(id);
        return () =>
          traceId && workflowNamePattern.test(workflow!)
            ? {
                traceId,
                workflow: workflow!,
                tracePart: pageVisitId,
                traceCall: (counts[traceId] = (counts[traceId] ?? 0) + 1),
              }
            : undefined;
      };

  const inside = { bus, layers, client: () => bundle, watchers, variable, trace: trace! };
  const api = isScript ? undefined : parts.createApi?.(inside);

  /** Performs a journey for one call, on any channel. Never rejects. */
  const perform = async (
    entry: Registered,
    attachment: Attachment,
    input: unknown,
    channel: PerformChannel,
    request: Pick<PerformRequest, 'atConfirm' | 'name' | 'isCheck'> & {
      signal?: AbortSignal | undefined;
    },
  ): Promise<CallResult> => {
    const { journey } = entry;
    const { ended } = attachment;
    try {
      const loading = (performer ??= Promise.resolve().then(() => {
        if (!parts.performer) throw new Error('No performer.');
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
            variable: (name) => variable(name, journey.id),
            abandon: () => attachment.run?.send({ type: 'abandon' }),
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
      return broken;
    }
  };

  const performById: PerformById = async (id, input, { channel, signal } = {}) => {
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

  const toolContext = (
    entry: Registered,
    attachment: Attachment,
    name: string,
    channel: PerformChannel,
  ): AdapterContext => ({
    ...attachment.context,
    toolName: name,
    ...(!isScript && { trace }),
    toolDescription: () => entry.resolver.tool('description').value ?? '',
    perform: async (input, signal) =>
      // A question on the page is for one thing at a time. A run that goes on already may.
      api?.isAsking() && attachment.run?.snapshot().status !== 'active'
        ? notRun('busy', 'The user still has to answer another question. Call again after that.')
        : perform(entry, attachment, input, channel, { atConfirm: 'return', name, signal }),
    check: (signal) =>
      perform(entry, attachment, {}, channel, { atConfirm: 'return', name, signal, isCheck: true }),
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
            `The journey "${id}" is offered ${expose.map((each) => `through ${each}`).join(' and ')} but has no tool ` +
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
  };

  /** Every tool the page's own code may call, once the site's journeys have loaded. */
  const botTools = async () => {
    await loaded;
    await recognized;
    await Promise.all([...registry.values()].map(({ checked }) => checked));
    const createTool = options && (await parts.createTool?.());
    if (!createTool) return [];
    const tools = [...nameTools([...registry.values()].filter(isRunning), true)].flatMap(
      ([entry, name]) => {
        const { attachment, journey } = entry;
        if (!attachment) return [];
        const tools = createTool(journey, toolContext(entry, attachment, name, 'bot'), 'bot');
        return [tools.tool, tools.status];
      },
    );
    // A journey keeps its name where both have it.
    return api ? [...tools, ...(await api.tools())] : tools;
  };

  /** The tools of this page for its own code. Never rejects. */
  const pageTools = async (): Promise<PageTool[]> => {
    try {
      const names = new Set<string>();
      return (await botTools()).flatMap((tool) => {
        if (!tool.isUseful()) return [];
        const { name, title, description, inputSchema } = tool.describe();
        // A site's own tool can have the name of a status tool.
        if (names.has(name)) return [];
        names.add(name);
        return {
          name,
          ...(title !== undefined && { title }),
          description,
          inputSchema: inputSchema as PageTool['inputSchema'],
        };
      });
    } catch (error) {
      report('tools', error);
      return [];
    }
  };

  /** The call before, over or not. Two at once would act on one page together. */
  let turn: Promise<unknown> = Promise.resolve();
  const callTool: Stephook['callTool'] = (name, args, { signal } = {}) => {
    const answer = turn.then(() =>
      callNow(name, args ?? {}, signal ?? new AbortController().signal),
    );
    turn = answer;
    return answer;
  };

  const callNow = async (name: string, args: unknown, signal: AbortSignal): Promise<ToolResult> => {
    try {
      if (signal.aborted) return notRun('cancelled', 'The call was stopped.');
      // Looked up in its turn: the call before may have led to another page.
      const found = (await botTools()).find((tool) => tool.describe().name === name);
      if (found) return await found.call(args, signal);
      // A chat may still hold a tool that the product team has turned off since.
      const off = [...registry.values()].find(
        ({ resolver }) => resolver.tool('name').value === name,
      );
      if (options && off) return turnedOff(off.journey.id);
      return notRun('not_registered', `This page has no tool "${name}". Get the list again.`);
    } catch (error) {
      report('callTool', error);
      return broken;
    }
  };

  /** Checks a journey in debug mode. The validator is its own chunk and never loads otherwise. */
  const check = async (entry: Registered) => {
    const { id } = entry.journey;
    try {
      const { validateJourney } = await loadValidate();
      // The script tag has no validator: the line above has already said so.
      if (isScript) return;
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
        // Code that isn't type-checked gets no other word of a site key in the wrong place.
        for (const name of Object.keys(input)) {
          if (OPTIONS.includes(name) || api?.options.includes(name)) continue;
          console.warn(`[stephook] init has no option "${name}", so it is ignored.`);
        }
        for (const [name, given] of Object.entries({
          ...input.variables,
          identify: input.identify,
          trace: isScript ? undefined : input.trace,
          user: input.user,
          confirm: input.confirm,
        })) {
          if (given === undefined || typeof given === 'function') continue;
          // A value would be the one of whoever was signed in at this moment.
          console.warn(`[stephook] "${name}" is not a function, so it is ignored.`);
        }
        if (input.variables) {
          variables = Object.fromEntries(
            Object.entries(input.variables).filter(([, given]) => typeof given === 'function'),
          );
        }
        if (typeof input.identify === 'function') ({ identify } = input);
        if (!isScript && typeof input.trace === 'function') given = input.trace;
        api?.init(input);
        if (options !== undefined) {
          const isMore = Object.keys(input).some(
            (key) => !AGAIN.includes(key) && !api?.options.includes(key),
          );
          if (options.debug && isMore) {
            console.warn('[stephook] init was already called: only its functions are used.');
          }
          changed();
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
        // Last, so the page starts on the saved copy and a fetched bundle changes it.
        loaded = bundle?.refresh();
      });
      return Promise.resolve(loaded);
    },
    tools: pageTools,
    callTool,
    wrap: isScript ? undefined : parts.createWrap?.(inside),
    on: (type: string, handler: (event: never) => void) =>
      bus.on(type, handler as (event: unknown) => void),
    [PERFORM]: performById,
    [REGISTER]: add satisfies Register,
    [DEV]: (): DevView => ({
      bundle: bundle?.get(),
      source: bundle?.source,
      refused: bundle?.refused,
      watch: (watcher) => {
        watchers.add(watcher);
        return () => void watchers.delete(watcher);
      },
      variables: Object.keys(variables),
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
