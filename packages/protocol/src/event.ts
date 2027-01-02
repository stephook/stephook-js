import type { Intent } from './intent';
import type { ConfirmLevel, StepKind } from './journey';
import type { RunChannel, RunGoal, RunPath, StepErrorKind } from './machine';

/**
 * The version of the event format. It goes up when a field's meaning changes or a field goes, and
 * whoever stores events refuses a version it does not know.
 */
export const EVENT_SCHEMA_VERSION = 1;

/**
 * Where the site bundle in use came from when the event happened: StepHook on this page, the copy
 * saved on an earlier page, a local file in development, or none.
 */
export const bundleSources = ['stephook', 'saved', 'local', 'defaults'] as const;

export type BundleSource = (typeof bundleSources)[number];

/** How the SDK got onto the page: bundled from npm, or the script tag. */
export const installs = ['npm', 'script'] as const;

export type Install = (typeof installs)[number];

/**
 * Who the SDK takes the visitor to be, from cooperative signals on the page. Always an estimate,
 * except where an agent called a journey's tool, which the run's `channel` says exactly.
 *
 * - `signed`: the agent proved who it is with a signature. Only a server sees one, never the page.
 * - `declared`: the agent says it is one, in its user agent or by calling a tool.
 * - `likely_agent`: an automation flag, or two kinds of machine-like behaviour.
 * - `human`: none of those.
 *
 * Stored: never rename or remove one.
 */
export const agentClasses = ['signed', 'declared', 'likely_agent', 'human'] as const;

export type AgentClass = (typeof agentClasses)[number];

/**
 * The signals the SDK uses to tell an agent from a person. Each is cooperative: it is read, never
 * provoked. Stored: never rename or remove one.
 */
export const agentSignals = [
  'webmcp_call',
  'agent_user_agent',
  'webdriver',
  'automation_globals',
  'headless_user_agent',
  'untrusted_events',
  'no_pointer_movement',
  'instant_fill',
  'machine_typing',
] as const;

export type AgentSignal = (typeof agentSignals)[number];

/**
 * Augment this with your site's journeys and their step ids, and events complete and type-check:
 *
 * ```ts
 * declare module '@stephook/protocol' {
 *   interface JourneySteps {
 *     'get-quote': 'zip' | 'plan' | 'send';
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface JourneySteps {}

/** The id of a journey of the site, or any string until `JourneySteps` is augmented. */
export type EventJourneyId = [keyof JourneySteps] extends [never]
  ? string
  : keyof JourneySteps & string;

/** An event about a journey: its id, with these fields. */
type OfJourney<Fields> = [keyof JourneySteps] extends [never]
  ? Fields & { journeyId: string }
  : { [Id in keyof JourneySteps & string]: Fields & { journeyId: Id } }[keyof JourneySteps &
      string];

/** An event about a step: the ids of its journey and of the step, which go together. */
type OfStep<Fields> = [keyof JourneySteps] extends [never]
  ? Fields & { journeyId: string; stepId: string }
  : {
      [Id in keyof JourneySteps & string]: Fields & {
        journeyId: Id;
        stepId: JourneySteps[Id] & string;
      };
    }[keyof JourneySteps & string];

/** The same, where the step may be unknown. */
type OfOptionalStep<Fields> = [keyof JourneySteps] extends [never]
  ? Fields & { journeyId: string; stepId?: string }
  : {
      [Id in keyof JourneySteps & string]: Fields & {
        journeyId: Id;
        stepId?: JourneySteps[Id] & string;
      };
    }[keyof JourneySteps & string];

/**
 * What every event carries, whatever its type. No field holds a value a person typed or the page
 * showed. When and where an event was received is added by whoever stores it, never by the page.
 */
export interface EventEnvelope {
  schemaVersion: number;
  /** Random, one per event, so that an event sent twice is counted once. */
  eventId: string;
  type: string;
  /** When it happened by the page's clock, in ms since the epoch. For order within a run only. */
  at: number;
  /** The site key, when the page has one. */
  site?: string;
  /** The hash of the bundle's content, and the number of its release, when one is in use. */
  configHash?: string;
  bundleVersion?: number;
  source: BundleSource;
  sdkVersion: string;
  install: Install;
  /**
   * Random, made by the SDK once for each load of a page and the same on every event from that
   * load. It says which events came from one visit to a page, and nothing about the person: it is
   * never stored in the browser, so the next page load has another.
   */
  pageVisitId?: string;
  /** The page's own analytics ids, when its code gives them, to join results with its analytics. */
  sessionId?: string;
  personId?: string;
  /** On an event about a journey. */
  journeyId?: string;
  intent?: Intent;
  /** On an event of a run: the run, the journey as it was compiled, and what drove the run. */
  runId?: string;
  journeyVersion?: string;
  channel?: RunChannel;
  /** The variant of an experiment the visit is in, when there is one. */
  variant?: string;
  /** On an event about a journey: the id of the targeting rule that matched the visitor. */
  rule?: string;
  /** Who the SDK takes the visitor to be, when the page tells. An estimate: see `AgentClass`. */
  agent?: AgentClass;
  /** The agent's own name for itself, from its user agent, when it gives one. */
  agentName?: string;
}

/** What a run carries on each of its events. */
interface OfRun {
  runId: string;
  journeyVersion: string;
  channel: RunChannel;
}

/** A run started: the first step of a journey was done, or a call began it. */
export type RunStartedEvent = EventEnvelope & OfJourney<OfRun & { type: 'run_started' }>;

/** Why a run moved. Stored: never rename one. */
export const transitionCauses = ['done', 'skipped', 'approved', 'declined'] as const;

export type TransitionCause = (typeof transitionCauses)[number];

/** A step was done, and the run moved from one state to another. */
export type TransitionEvent = EventEnvelope &
  OfStep<
    OfRun & {
      type: 'transition';
      stepKind?: StepKind;
      /** The state the run was in, and the one it is in now: step ids, `goal` or a path. */
      from: string;
      to: string;
      cause: TransitionCause;
      /** Whether the browser says a person's own input did it. Absent where nothing was pressed. */
      isTrusted?: boolean;
      /** The run was not at this step, so nothing moved. */
      offPath?: true;
    }
  >;

/** What is wrong with a step's marker on the page. Stored: never rename one. */
export const markerProblems = ['missing', 'wrong_kind', 'repeated'] as const;

export type MarkerProblem = (typeof markerProblems)[number];

/**
 * A step went wrong. `rejected` is the site refusing an input, and never carries the site's
 * message. The others end the run, or stop a call that had no run yet.
 */
export type StepErrorEvent = EventEnvelope &
  OfStep<
    Partial<OfRun> & {
      type: 'step_error';
      stepKind?: StepKind;
      errorKind: StepErrorKind;
      /** The `data-stephook` the step looks for, and the public value that narrows it. */
      marker?: string;
      value?: string;
      /** For whoever fixes the page: what is wrong with the marker, and what was there instead. */
      problem?: MarkerProblem;
      found?: string;
      isTrusted?: boolean;
    }
  >;

/** How a confirmation was answered. `stale`: nobody answered before the run went stale. */
export const confirmAnswers = ['confirmed', 'declined', 'stale'] as const;

export type ConfirmAnswer = (typeof confirmAnswers)[number];

/** The user answered a confirmation, or left it. */
export type ConfirmEvent = EventEnvelope &
  OfStep<
    OfRun & {
      type: 'confirm';
      stepKind?: StepKind;
      level: ConfirmLevel;
      answer: ConfirmAnswer;
      isTrusted?: boolean;
    }
  >;

/** Why a run ended `abandoned`. Stored: never rename one. */
export const runEndReasons = ['stale', 'journey_changed'] as const;

export type RunEndReason = (typeof runEndReasons)[number];

/** A run is over. Two facts: how the journey went, and whether its goal was met. */
export type RunEndedEvent = EventEnvelope &
  OfOptionalStep<
    OfRun & {
      type: 'run_ended';
      path: RunPath;
      goal: RunGoal;
      reason?: RunEndReason;
      errorKind?: StepErrorKind;
      marker?: string;
      /** How long the run took, over every page it crossed, in milliseconds. */
      ms: number;
      /** The fields the journey's goal names, from the response that met it. Nothing else. */
      report?: Record<string, unknown>;
      /** The signals that had fired in the visit by the end of the run, to tune `agent` against. */
      agentSignals?: AgentSignal[];
    }
  >;

/**
 * A link was opened. The names of the arguments it left for the user: never a value, and never
 * the link.
 *
 * @deprecated Links to journeys are gone, so no page sends it any more. Stored, so the name stays.
 */
export type PartialFillEvent = EventEnvelope &
  OfJourney<{
    type: 'partial_fill';
    missing: string[];
    invalid: string[];
    /** What no link may fill, such as a password or a field the page fills from a variable. */
    ignored: string[];
    /** How many names the journey does not have. */
    unknown: number;
    /** What the link says sent it. Its own word, checked by nobody. */
    via?: string;
  }>;

/**
 * What came of a step that takes its value from a variable of the page. Stored: never rename one.
 *
 * - `used`: the page's value was filled in.
 * - `not_needed`: the field already had a value, or an agent gave one it may give.
 * - `not_set`: the page had no value for the variable, or its function failed or took too long.
 * - `invalid`: the step can't take the value: it breaks the step's schema, or the field takes a
 *   secret or is a checkbox.
 * - `refused`: the site refused the value, or doesn't offer it.
 */
export const variableOutcomes = ['used', 'not_needed', 'not_set', 'invalid', 'refused'] as const;

export type VariableOutcome = (typeof variableOutcomes)[number];

/**
 * A call came to a step that takes its value from a variable. Never the value. A run can
 * have more than one for a step, such as `used` and then `refused`: the last one stands.
 */
export type VariableEvent = EventEnvelope & OfStep<{ type: 'variable'; outcome: VariableOutcome }>;

/**
 * A link named a journey the site does not have.
 *
 * @deprecated Links to journeys are gone, so no page sends it any more. Stored, so the name stays.
 */
export interface UnknownJourneyEvent extends EventEnvelope {
  type: 'unknown_journey';
  /** The id the link named if it could be a journey's, or `invalid`. */
  name: string;
}

/** Why a link was left alone. Stored: never rename one. */
export const linkIgnoredReasons = [
  'framed',
  'not_ready',
  'turned_off',
  'not_exposed',
  'wrong_page',
  'no_confirm',
] as const;

export type LinkIgnoredReason = (typeof linkIgnoredReasons)[number];

/**
 * A link was read and not acted on.
 *
 * @deprecated Links to journeys are gone, so no page sends it any more. Stored, so the name stays.
 */
export interface LinkIgnoredEvent extends EventEnvelope {
  type: 'link_ignored';
  reason: LinkIgnoredReason;
}

/**
 * How a call from an adapter ended: a path, `rejected`, `not_run`, or `waiting_for_confirmation` at a
 * confirmation. Stored: never rename one.
 */
export const callStatuses = [
  'completed',
  'declined',
  'abandoned',
  'failed',
  'rejected',
  'not_run',
  'waiting_for_confirmation',
] as const;

/** What stops a call beside a step error. Stored: never rename one. */
export const callErrorKinds = [
  'not_found',
  'not_operable',
  'rejected',
  'timeout',
  'unexpected',
  'invalid_arguments',
  'not_started',
  'busy',
  'cancelled',
  'not_registered',
  'turned_off',
] as const;

interface CallFields {
  status: (typeof callStatuses)[number];
  goal?: RunGoal;
  /** How long the call took, in milliseconds. */
  ms: number;
  errorKind?: (typeof callErrorKinds)[number];
}

/**
 * A link did what it could, up to the first confirmation.
 *
 * @deprecated Links to journeys are gone, so no page sends it any more. Stored, so the name stays.
 */
export type LinkPerformedEvent = EventEnvelope &
  OfOptionalStep<CallFields & { type: 'link_performed' }>;

/**
 * The piece of work a call belongs to, such as one conversation or one night's job. A page says it with
 * `trace` in `stephook.init`, and a server with `stephook.trace`. All four are there, or none.
 */
export interface OfTrace {
  /** The company's own id of that work, the same on its page and on its server. Never a person's. */
  traceId?: string;
  /** What kind of work it is, such as `support-chat`. */
  workflow?: string;
  /**
   * Random: one load of a page, or one `stephook.trace` on a server. A trace can have many, and
   * `traceCall` counts within one.
   */
  tracePart?: string;
  /** The place of the call in its part, from 1, in the order the calls began. */
  traceCall?: number;
}

/** An agent called a journey's tool, and the call answered. */
export type ToolCallEvent = EventEnvelope &
  OfOptionalStep<
    CallFields & OfTrace & { type: 'tool_call'; toolName: string; channel: RunChannel }
  >;

/**
 * What a tool that is no journey is made of. Stored: never rename or remove one.
 *
 * - `wrapped`: a function of the company's own, which `stephook.wrap` counts.
 */
export const toolKinds = ['wrapped'] as const;

export type ToolKind = (typeof toolKinds)[number];

/** How such a tool ended: its function returned, or threw. Stored: never rename one. */
export const toolRunStatuses = ['completed', 'failed'] as const;

/**
 * A tool that is no journey ran. A journey's call is a `tool_call`. It never says what went in, what
 * came out or what was thrown.
 */
export interface ToolRanEvent extends EventEnvelope, OfTrace {
  type: 'tool_ran';
  kind: ToolKind;
  /** Its name in the company's code. */
  toolName: string;
  status: (typeof toolRunStatuses)[number];
  /** How long it took, in milliseconds. */
  ms: number;
  channel: RunChannel;
  /** It ran on the company's server. StepHook takes such an event only with the server key. */
  server?: true;
}

/**
 * How a call of an API tool (`ApiTool`) ended. Stored: never rename one.
 *
 * - `completed`, `failed`: the service did it, or did not.
 * - `declined`: the user said no, and nothing was sent.
 * - `abandoned`: the user never answered, or left, and nothing was sent.
 * - `not_run`: nothing was sent, and `errorKind` says why.
 * - `may_have_happened`: it was sent, and no answer came.
 */
export const apiToolStatuses = [
  'completed',
  'failed',
  'declined',
  'abandoned',
  'not_run',
  'may_have_happened',
] as const;

export type ApiToolStatus = (typeof apiToolStatuses)[number];

/** What stopped a call of an API tool. Stored: never rename one. */
export const apiErrorKinds = [
  'invalid_arguments',
  'no_value',
  'signed_out',
  'user_changed',
  'busy',
  'cancelled',
  'refused',
  'unreachable',
  'unexpected',
] as const;

export type ApiErrorKind = (typeof apiErrorKinds)[number];

/**
 * A call of an API tool ended. One that waits for the user's yes is told of when it is over, not
 * before. It never says what was sent or what came back.
 */
export interface ApiToolRanEvent extends EventEnvelope, OfTrace {
  type: 'api_tool_ran';
  toolName: string;
  status: ApiToolStatus;
  errorKind?: ApiErrorKind;
  /** How long the service took, in milliseconds. 0 when nothing was sent. */
  ms: number;
  channel: RunChannel;
}

/** How the work itself ended: its function returned, or threw. Stored: never rename one. */
export const traceStatuses = ['completed', 'failed'] as const;

/** The most calls without an answer that one `trace_ran` names. */
export const TRACE_OPEN_MAX = 20;

/** A call that has begun and has not answered. */
export interface OpenCall {
  /** Its `traceCall`. */
  call: number;
  toolName: string;
}

/**
 * The work inside one `stephook.trace` on a server is over. It is sent again when a call begins or
 * answers after that, as with a streamed answer, and the newest by `at` stands.
 */
export interface TraceRanEvent extends EventEnvelope, Required<Omit<OfTrace, 'traceCall'>> {
  type: 'trace_ran';
  server: true;
  status: (typeof traceStatuses)[number];
  /** How long the function took, in milliseconds. */
  ms: number;
  /** How many calls began. Fewer events than that, and one was lost on the way. */
  calls: number;
  /** Those that have not answered. */
  open?: OpenCall[];
}

/** The most names in one `tools_wrapped`. */
export const TOOLS_WRAPPED_MAX = 50;

/**
 * A page wraps tools of the company's own that have no words in StepHook yet, so a person can add
 * them there. Names only. At most once for each page load and name.
 */
export interface ToolsWrappedEvent extends EventEnvelope {
  type: 'tools_wrapped';
  tools: string[];
}

/** The most calls in one `calls_allowed`. */
export const CALLS_ALLOWED_MAX = 50;

/** One call a developer allowed in `stephook.init`. */
export interface AllowedCall {
  /** The name of the service in `apis`. */
  api: string;
  /** Such as `GET /orders/:id`. */
  call: string;
  /** `anyone`, or only a user who is signed in. */
  who: (typeof callUsers)[number];
  /** It changes nothing, so no yes is asked for. */
  reads: boolean;
}

/** Who may make a call to the company's service. */
export const callUsers = ['anyone', 'signed-in'] as const;

/**
 * The calls a page allows, so a person can build tools from them. They are in the page's own code,
 * where anyone can read them. Once for each tab, and again when they change.
 */
export interface CallsAllowedEvent extends EventEnvelope {
  type: 'calls_allowed';
  calls: AllowedCall[];
}

/** What answers an agent interface: the browser itself, a polyfill, or something else. */
export const bindings = ['native', 'polyfill', 'other'] as const;

/** Why a tool could not be offered. Stored: never rename one. */
export const connectionFailures = [
  'insecure_context',
  'blocked_by_permissions_policy',
  'polyfill_error',
  'tool_rejected',
  'invalid_schema',
  'connection_error',
] as const;

/** A journey's tool was offered through an agent interface, or could not be. */
export type ConnectionEvent = EventEnvelope &
  OfJourney<{
    type: 'connection';
    toolName: string;
    /** The interface, such as `webmcp`, and its version where it has one. */
    protocol: string;
    protocolVersion?: string;
    ok: boolean;
    binding?: (typeof bindings)[number];
    reason?: (typeof connectionFailures)[number];
    /** The name of what was thrown, such as `TypeError`. Never its message. */
    thrown?: string;
  }>;

/** Why a site bundle was refused. Stored: never rename one. */
export const bundleRejections = [
  'bad_shape',
  'missing_alg',
  'unknown_key',
  'bad_signature',
  'unverifiable',
  'wrong_site',
  'rollback',
] as const;

/** A site bundle failed a check. The bundle in use stays. */
export interface SettingsRejectedEvent extends EventEnvelope {
  type: 'settings_rejected';
  reason: (typeof bundleRejections)[number];
}

/** Something went wrong inside the SDK. The page carries on. */
export interface SdkErrorEvent extends EventEnvelope {
  type: 'sdk_error';
  /** What the SDK was doing, such as `webmcp.attach`. */
  during: string;
  /** The name of what was thrown, such as `TypeError`. Never its message. */
  thrown: string;
}

/** Every event, by its `type`. */
export interface EventMap {
  run_started: RunStartedEvent;
  transition: TransitionEvent;
  step_error: StepErrorEvent;
  confirm: ConfirmEvent;
  run_ended: RunEndedEvent;
  partial_fill: PartialFillEvent;
  variable: VariableEvent;
  unknown_journey: UnknownJourneyEvent;
  link_ignored: LinkIgnoredEvent;
  link_performed: LinkPerformedEvent;
  tool_call: ToolCallEvent;
  tool_ran: ToolRanEvent;
  api_tool_ran: ApiToolRanEvent;
  trace_ran: TraceRanEvent;
  tools_wrapped: ToolsWrappedEvent;
  calls_allowed: CallsAllowedEvent;
  connection: ConnectionEvent;
  settings_rejected: SettingsRejectedEvent;
  sdk_error: SdkErrorEvent;
}

export type EventType = keyof EventMap;

/** The types of event. Stored: never rename or remove one. */
export const eventTypes = [
  'run_started',
  'transition',
  'step_error',
  'confirm',
  'run_ended',
  'partial_fill',
  'variable',
  'unknown_journey',
  'link_ignored',
  'link_performed',
  'tool_call',
  'tool_ran',
  'api_tool_ran',
  'trace_ran',
  'tools_wrapped',
  'calls_allowed',
  'connection',
  'settings_rejected',
  'sdk_error',
] as const satisfies readonly EventType[];

/** An event of any type. */
export type AnyEvent = EventMap[EventType];

/** What a page sends: up to `BATCH_MAX_EVENTS` events in at most `BATCH_MAX_BYTES` of JSON. */
export interface EventBatch {
  events: AnyEvent[];
}

export const BATCH_MAX_EVENTS = 50;

export const BATCH_MAX_BYTES = 32 * 1024;
