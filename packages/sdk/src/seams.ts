/**
 * The seams between the shell and the modules that plug into it. Internal: none of this is public
 * API. The shell owns the order things happen in and catches what a module throws.
 */
import type {
  Adapter,
  Install,
  JourneyData,
  OfTrace,
  PerformChannel,
  RunChannel,
  SiteBundle,
} from '@stephook/protocol';
import type { AgentTool } from './adapters/connection';
import type { Recognizer } from './agent';
import type { ApiOptions } from './api/options';
import type { Beacon } from './beacon';
import type { JourneyEngine, Run, RunSnapshot, RunView } from './engine';
import type { EventBus, EventInput } from './events';
import type { CallResult, ToolResult } from './perform/result';
import type { Resolved } from './resolver';
import type { BundleClient, BundleOptions } from './bundle';

/** What the observer and the adapters both get for one journey. */
export interface JourneyContext {
  /**
   * Whether the person must confirm at a `confirm` step: settings, then the journey's own. During
   * a run, as it was when the run started.
   */
  confirmRequired(stepId: string): Resolved<boolean>;
  emit(event: EventInput): void;
  /** Called when settings change or a run starts, until the journey is detached. */
  subscribe(listener: () => void): () => void;
  /** The journey's latest run, read-only: only the observer changes a run. */
  run(): RunView | undefined;
  /** What the journey's run keeps. It is saved with the run. */
  keep(): RunKeep;
}

/**
 * What a run keeps from its start to its end, on every page it crosses: what drives it, and the
 * settings it started on, so a change of settings never reaches a run half-way.
 */
export interface RunKeep {
  channel: RunChannel;
  /** The version of the settings the run started on. `null` with none. */
  settings: number | null;
  /** Whether each step's confirmation was required when the run started, by step id. */
  confirm: Record<string, Resolved<boolean>>;
  /** The run's id, as in its events. The observer sets it. */
  id?: string;
  /**
   * A call returned while the run goes on. Until the caller has been told how it ended, it is owed
   * the result, also once the run is over and on a later page.
   */
  owed?: true;
  /**
   * Where the user was when the caller was told how the run ended: it can ask again until they
   * leave. Empty when the call that did the steps said so itself, and there is nothing to ask.
   */
  told?: string;
  /** The steps whose field the user changed after a call joined the run. Never to what. */
  changed?: string[];
}

export interface ObserverContext extends JourneyContext {
  /**
   * Starts a run, and stops the journey's previous one. `undefined` if it could not start. With a
   * snapshot and what the run kept, it goes on with a run from the page before.
   */
  startRun(snapshot?: RunSnapshot, keep?: RunKeep): Run | undefined;
  /**
   * The channel whose action the page is handling right now, on any journey. Only right inside a
   * DOM event listener: read it there, and put it on the step event.
   */
  actor(): PerformChannel | undefined;
  /** The channel with a call in progress on this journey, which gets the `read` values. */
  caller(): PerformChannel | undefined;
  /** What drives the journey's run: the first call that joined it, or `page` when none has. */
  channel(): RunChannel;
  /** Reports an error of the observer's own, such as one in a DOM listener. */
  report(error: unknown): void;
}

/** What the code that performs a journey gets for one call. */
export interface PerformContext extends JourneyContext {
  /** Runs one synchronous action on the page, such as a click, so the observer knows who acted. */
  act(action: () => void): void;
  /**
   * Asks the page's own function for a variable, now. The value goes into a field and nowhere else.
   * `undefined` when the function failed: then nothing is known, not even that there is no value.
   */
  variable(name: string): Promise<{ value?: unknown } | undefined>;
  /** Ends the run in progress as `abandoned`: the user it was for is gone. */
  abandon(): void;
  /** Says a caller is waiting for the journey's results. Returns a function that ends the call. */
  startCall(): () => void;
}

export interface PerformRequest {
  journey: JourneyData;
  context: PerformContext;
  signal: AbortSignal;
  /** `wait` until the user has answered, or `return` and say the run is waiting for them. */
  atConfirm: 'wait' | 'return';
  /** How the caller names the journey: an adapter's tool name. */
  name?: string | undefined;
  /** Only say how the run is going: nothing on the page changes, and no run starts. */
  isCheck?: boolean;
}

/** Does a journey's steps on the page, for any channel. One call per journey at a time. */
export interface Performer {
  perform(request: PerformRequest, input: unknown): Promise<CallResult>;
}

export interface AdapterContext extends JourneyContext {
  /** Unique among the attached journeys. If it changes, the journey is detached and attached. */
  readonly toolName: string;
  /** What agents read about the tool: the visit's variant, then settings, then the journey's own. */
  toolDescription(): string;
  /** See `Inside`. The script tag has none. */
  trace?: Inside['trace'] | undefined;
  /**
   * Performs the journey for one call of its tool. It returns at a confirmation, which only the
   * user answers, and never rejects.
   */
  perform(input: unknown, signal: AbortSignal): Promise<CallResult>;
  /** Says how the journey's run is going, and changes nothing. It never rejects. */
  check(signal: AbortSignal): Promise<CallResult>;
}

/** A journey as one tool, for whoever calls it: the page's own code or an adapter. */
export interface JourneyTool {
  /** What an agent reads of it, as settings have it now. */
  describe(): AgentTool;
  /** Whether a call can do something on this page: it starts here, or its run is still going on. */
  isUseful(): boolean;
  /** One call. It returns at a confirmation, and never rejects. */
  call(input: unknown, signal: AbortSignal): Promise<ToolResult>;
}

/** A journey's tool, and the one that says how a call of it is going. */
export interface JourneyTools {
  tool: JourneyTool;
  status: JourneyTool;
}

/** Turns what happens on the page into step events, whoever acts. Attached to every journey. */
export interface Observer {
  attach(journey: JourneyData, context: ObserverContext): void;
  detach(journeyId: string): void;
}

/** An agent's way in, such as WebMCP. Attached to the journeys whose `expose` lists it. */
export interface AgentAdapter {
  readonly name: Adapter;
  attach(journey: JourneyData, context: AdapterContext): void;
  detach(journeyId: string): void;
}

/** What `stephook.wrap` and the API tools need of the SDK on the page. */
export interface Inside {
  bus: Pick<EventBus, 'emit' | 'report'>;
  layers: {
    /** The bundle in use. */
    bundle(): SiteBundle | undefined;
    /** Whether everything is stopped, on this site or on all of them. */
    halted(): boolean | undefined;
  };
  /** Once `init` was called. Its `source` is `defaults` until a bundle is there and checked. */
  client(): Pick<BundleClient, 'source'> | undefined;
  /** Each is called when the bundle loads or changes. */
  watchers: Set<() => void>;
  /**
   * Asks the page which conversation a call belongs to, as the call begins. What it gives back numbers
   * the call, for its event: call it once, and only for a call that gets one.
   */
  trace(): () => OfTrace | undefined;
}

/** The tools that make one call to the company's own service, as the shell sees them. */
export interface ApiTools {
  /** The options of `init` that are for these. */
  options: readonly string[];
  /** Called with what each `init` was given. */
  init(given: ApiOptions): void;
  /** Every such tool of the site, also one that isn't useful now: a call of it says why. */
  tools(): Promise<JourneyTool[]>;
  /** Whether the user is being asked for a yes: no journey starts meanwhile. */
  isAsking(): boolean;
}

/** The modules a shell runs with. */
export interface Parts {
  engine: JourneyEngine;
  /** Without one, journeys are attached to their adapters only. */
  observer?: Observer;
  /** Each is loaded the first time a journey needs it, as its own chunk. */
  adapters: Partial<Record<Adapter, () => Promise<AgentAdapter>>>;
  /** Loaded the first time a journey is performed, as its own chunk. */
  performer?: () => Promise<Performer>;
  /** Loaded the first time the page asks for its tools, as its own chunk. */
  createTool?: () => Promise<
    (journey: JourneyData, context: AdapterContext, channel: PerformChannel) => JourneyTools
  >;
  /** Called only with a site key or a local bundle, so without them nothing is fetched. */
  createBundle: (options: BundleOptions) => BundleClient;
  /** How the SDK got onto the page. Defaults to `npm`. */
  install?: Install;
  /**
   * Sends events to StepHook. Made only with a site key, so without one nothing is sent, and the
   * code that sends is not loaded.
   */
  createBeacon?: (target: () => string | undefined) => Beacon | Promise<Beacon>;
  /** `false` where there is no page, such as on a server: `init` then does nothing. */
  hasPage?: () => boolean;
  /**
   * Tells agents from people, for events and targeting. Made in `init`, and may load as its own
   * chunk. Until it is there, and without it, events say nothing about the visitor. `isActing` says
   * whether the SDK is the one doing something on the page right now.
   */
  recognize?: (isActing: () => boolean) => Recognizer | Promise<Recognizer>;
  /** Makes `stephook.wrap`. The script tag has no room for it. */
  createWrap?: (inside: Inside) => <Tools>(tools: Tools) => Tools;
  /** Makes the API tools. The same goes for those. */
  createApi?: (inside: Inside & Pick<PerformContext, 'variable'>) => ApiTools;
}
