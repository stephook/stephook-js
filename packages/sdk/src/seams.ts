/**
 * The seams between the shell and the modules that plug into it. Internal: none of this is public
 * API. The shell owns the order things happen in and catches what a module throws.
 */
import type { Adapter, Install, JourneyData, PerformChannel, RunChannel } from '@stephook/protocol';
import type { AgentTool } from './adapters/connection';
import type { Recognizer } from './agent';
import type { Beacon } from './beacon';
import type { JourneyEngine, Run, RunSnapshot, RunView } from './engine';
import type { EventInput } from './events';
import type { LinkLeft } from './perform/args';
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
  /**
   * The values of a link that a later page still has to fill. Never one for a password, payment
   * or one-time-code field. Gone once the link is done, and with the run.
   */
  link?: Record<string, unknown>;
  /** The run's id, as in its events. The observer sets it. */
  id?: string;
  /**
   * A call left the run waiting for the user, and was told to come back. Until one has, the caller
   * is owed the result, also once the run is over and on a later page.
   */
  owed?: true;
}

/** A link as read from the address bar: what follows `sh.` after the `#`. */
export interface Link {
  /** The journey's id. */
  journey: string;
  /** By argument name. */
  args: Record<string, unknown>;
  /** What the agent that wrote the link calls itself. Nothing checks it. */
  via?: string | undefined;
  /** The link was opened on a page before this one, and its run goes on here. */
  resumed?: true;
}

/**
 * Calls `listener` with the link the page was opened with, and with each one the address bar gets
 * later. `framed` when the page sits in another site's frame, where no link is read.
 */
export type LinkSource = (listener: (link: Link | 'framed') => void) => void;

/**
 * A call that comes from a link. It fills every value that is right and leaves the rest to the
 * user, waits at a field they have to fill, never fills a field that takes a secret, and stops at
 * every confirmation.
 */
export interface LinkCall {
  /**
   * What the link's values could not be used for. Called once the page the journey starts on is
   * there, and again for a field that turns out later to take a secret.
   */
  left(report: LinkLeft, runId?: string): void;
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
  /** A variable the page has set, or `undefined`. It goes into a field and nowhere else. */
  variable(name: string): unknown;
  /** Says a caller is waiting for the journey's results. Returns a function that ends the call. */
  startCall(): () => void;
  /** Sets the values of a link that are still to fill, for the run to keep. `undefined` drops them. */
  rest(args: Record<string, unknown> | undefined): void;
}

export interface PerformRequest {
  journey: JourneyData;
  context: PerformContext;
  signal: AbortSignal;
  /** `wait` until the user has answered, or `return` and say the run is waiting for them. */
  atConfirm: 'wait' | 'return';
  /** How the caller names the journey: an adapter's tool name. */
  name?: string | undefined;
  link?: LinkCall | undefined;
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
  /**
   * Performs the journey for one call of its tool. It returns at a confirmation, which only the
   * user answers, and never rejects.
   */
  perform(input: unknown, signal: AbortSignal, link?: LinkCall): Promise<CallResult>;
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
  /** For the link adapter: performs an attached journey with a link's values. */
  open?(journeyId: string, link: Link): void;
}

/** The modules a shell runs with. */
export interface Parts {
  engine: JourneyEngine;
  /** Without one, journeys are attached to their adapters only. */
  observer?: Observer;
  /** Each is loaded the first time a journey needs it, as its own chunk. */
  adapters: Partial<Record<Adapter, () => Promise<AgentAdapter>>>;
  /** Where links come from. Without it, none is read. */
  links?: LinkSource;
  /** Loaded the first time a journey is performed, as its own chunk. */
  performer?: () => Promise<Performer>;
  /** Loaded the first time the page asks for its tools, as its own chunk. */
  createTool?: () => Promise<
    (journey: JourneyData, context: AdapterContext, channel: PerformChannel) => JourneyTool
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
}
