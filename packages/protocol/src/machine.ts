/**
 * Compiles a journey to a statechart: plain JSON in StepHook's own machine format, versioned by
 * `MACHINE_FORMAT` and published as `machine.v0.json`. The SDK's interpreter reads only this.
 */
import type {
  BranchStep,
  ConfirmLevel,
  JourneyData,
  JsonSchema,
  StepData,
  StepKind,
} from './journey';
import { fitsPattern } from './rules';
import { kindsOf, locatorOf, pageOf, stepId, walkSteps } from './walk';

/** The name and version of the machine format. A change that breaks readers bumps the version. */
export const MACHINE_FORMAT = 'stephook.machine/v0';

/**
 * How the journey went, whoever acted. One per run, and the machine's final states.
 *
 * - `completed`: every required step on the branch taken was finished, each `confirm` included.
 * - `declined`: the user said no at a `confirm`.
 * - `abandoned`: the visit ended, or nothing more happened, before the steps were done.
 * - `failed`: a step went wrong.
 */
export const runPaths = ['completed', 'declined', 'abandoned', 'failed'] as const;

export type RunPath = (typeof runPaths)[number];

/**
 * Whether the journey's goal was met. Recorded beside the path, and never ends a run early.
 *
 * - `met`: the goal's done condition was seen.
 * - `not_met`: the goal was checked and failed, such as by a response with an error status.
 * - `unknown`: nothing was seen before the run ended.
 *
 * Success is not stored. It is a view of the two: the goal was met, or more strictly the path was
 * completed and the goal met.
 */
export const runGoals = ['met', 'not_met', 'unknown'] as const;

export type RunGoal = (typeof runGoals)[number];

/** The state a run waits in, after its last step, for the goal's done condition. */
export const GOAL_STATE = 'goal';

/** State names a step id cannot take. */
export const reservedStateNames: readonly string[] = [GOAL_STATE, ...runPaths];

/**
 * The ways a step can go wrong. The set is closed, and every step has an exit for each.
 *
 * - `not_found`: the step's marker is not on the page.
 * - `not_operable`: its element is disabled, hidden or covered.
 * - `rejected`: the site refused the input. The only one a run recovers from: it stays at the step.
 * - `timeout`: the step waited too long.
 * - `unexpected`: the page did something the journey doesn't describe.
 */
export const stepErrorKinds = [
  'not_found',
  'not_operable',
  'rejected',
  'timeout',
  'unexpected',
] as const;

export type StepErrorKind = (typeof stepErrorKinds)[number];

/** The error kinds that end the run with the path `failed`. */
export type FatalStepErrorKind = Exclude<StepErrorKind, 'rejected'>;

export interface Timeouts {
  step: number;
  confirm: number;
  goal: number;
}

/** How long a run waits in a state, in milliseconds. A step's own `timeout` comes first. */
export const defaultTimeouts: Readonly<Timeouts> = {
  /** Every step but `confirm`. Running out fails the step with `timeout`. */
  step: 30_000,
  /** The same, at a `confirm`: the user reads the question and decides. */
  confirm: 300_000,
  /** After the last step, for the goal. Running out ends the run with the goal `unknown`. */
  goal: 30_000,
};

/**
 * What drove a run. One per run, in its events and nowhere in the journey.
 *
 * - `page`: nobody performed the journey: the user, or an agent that uses the page as they do.
 * - `webmcp`: an agent called the journey's tool.
 * - `url`: a link opened it.
 * - `bot`: the site's own code performed it, such as its chatbot.
 * - `test`: a test performed it.
 */
export const runChannels = ['page', 'webmcp', 'url', 'bot', 'test'] as const;

export type RunChannel = (typeof runChannels)[number];

/** The channels that perform a journey: every one but `page`. */
export type PerformChannel = Exclude<RunChannel, 'page'>;

/**
 * How long nothing may happen on the page while a run is at a step of each kind, in milliseconds.
 * After that the run ends `abandoned`, as stale. A step's own `maxGap` comes first. A `read` and a
 * `branch` have none of their own: nobody acts at them, so the gap of the step before carries on.
 */
export const defaultMaxGaps: Readonly<Partial<Record<StepKind, number>>> = {
  fill: 120_000,
  click: 120_000,
  choose: 120_000,
  confirm: 300_000,
  waitFor: 600_000,
};

/** What a step event says about who acted and where. */
interface StepEventBase {
  /** The step the event is for. An event for a step the run is not at is ignored. */
  step?: string;
  /** The channel that performed the action. Absent when it was done on the page itself. */
  actor?: PerformChannel;
}

/**
 * What the observer sends the run. It is the only sender: an adapter acts on the page, and the
 * observer sees that as it sees any other input on the page.
 */
export type StepEvent =
  /** The step is done. At a `read`, `value` is the element's text, when an agent will get it. */
  | (StepEventBase & { type: 'done'; value?: string })
  /** The step went wrong, and the run cannot go on. */
  | (StepEventBase & { type: 'error'; kind: FatalStepErrorKind })
  /** The site refused the input. `message` is the site's own, as the page shows it. */
  | (StepEventBase & { type: 'error'; kind: 'rejected'; message: string })
  /** The user approved, at a `confirm`, on the site's own control. */
  | (StepEventBase & { type: 'approve' })
  /** The user declined, at a `confirm`, on the site's own control. */
  | (StepEventBase & { type: 'decline' })
  /** At a `branch`: the `when` markers now visible. List order breaks a tie. */
  | (StepEventBase & { type: 'seen'; markers: readonly string[] })
  /**
   * The goal's done condition was met, with the `report` fields of the response. The run records
   * it and goes on: only a run that is past its last step ends on it.
   */
  | { type: 'goal.met'; report?: Record<string, unknown> }
  /**
   * The goal's done check failed: for example the response had an error status. Recorded like
   * `goal.met`, which may still follow, such as after a corrected resubmission.
   */
  | { type: 'goal.failed' }
  /** The visit ended before the run did. */
  | { type: 'abandon' }
  /**
   * Something happened on the page, part of the journey or not. It moves nothing: it only says the
   * visit is still alive, as every other event does too.
   */
  | { type: 'activity' };

/** The events that lead straight to a state. `error` and `seen` pick theirs. */
export type ExitEvent = Exclude<StepEvent['type'], 'error' | 'seen' | 'activity'>;

/** For each event, the name of the state it leads to. */
export type Exits = Partial<Record<ExitEvent, string>>;

/** A step of the journey, named by its step id. */
export interface StepState {
  type: 'step';
  kind: StepKind;
  /** The key of the element the step acts on, waits for or reads. A `branch` has none. */
  marker?: string;
  /** At a `waitFor` with no marker: the path of the page it waits for. */
  url?: string;
  /** Narrows a key that repeats to the element with this `data-stephook-value`. */
  value?: string;
  /** A `fill`, `choose` or `read` the run may skip. */
  optional?: true;
  /** The variable of the page a `fill` or `choose` takes its value from. */
  variable?: string;
  /** With `variable`: a link or an agent may give another value. */
  override?: true;
  /** At a `choose` that takes its options' ids from a catalog: the catalog's id. */
  from?: string;
  /** A `confirm` the product team may turn off. Defaults to required. */
  required?: false;
  /** How the site's control confirms, at a `confirm`. */
  level?: ConfirmLevel;
  /** At an out-of-band `confirm`: the marker that appears once the user approved elsewhere. */
  approved?: string;
  /** What a `read` turns its text into, or what a variable's value has to be. */
  schema?: JsonSchema;
  on?: Exits;
  /** At a `branch`: the first case, in list order, whose marker is visible. */
  cases?: { marker: string; to: string }[];
  /** Milliseconds in this state before the step's `timeout` error. */
  timeout: number;
  /**
   * Milliseconds with nothing happening before the run is abandoned as stale. Without one, the gap
   * of the step before carries on.
   */
  maxGap?: number;
  /** Where each kind of error leads: `rejected` back to this step, the others to `failed`. */
  errors: Record<StepErrorKind, string>;
}

/**
 * The steps are done, and the run waits for the goal. A run that already knows its goal when it
 * gets here takes the matching exit at once.
 */
export interface WaitState {
  type: 'wait';
  /** Milliseconds in this state before it expires. */
  timeout: number;
  /** The state it leads to when it expires. */
  expired: string;
  /** Exits that replace the machine's own. */
  on?: Exits;
}

/** The run is over. Its name is the run's path. */
export interface FinalState {
  type: 'final';
}

export type MachineState = StepState | WaitState | FinalState;

export interface MachineDefinition {
  format: typeof MACHINE_FORMAT;
  /** The journey's id. */
  journey: string;
  /** Names the version of the journey: `hashJourney` of its stored form. */
  hash: string;
  /** The first step. */
  initial: string;
  /** Exits every state has, unless its own `on` replaces them. */
  on: Exits;
  states: Record<string, MachineState>;
}

export interface CompileOptions {
  timeouts?: Partial<Timeouts>;
}

/** Compiles a journey to a machine. Trusts its input: validate the journey first. */
export function compileJourney(data: JourneyData, options: CompileOptions = {}): MachineDefinition {
  const timeouts = { ...defaultTimeouts, ...options.timeouts };
  // Each step takes its place first, so the states come out in document order, then the goal and
  // the paths: easier to read and to diff.
  const states: Record<string, MachineState> = {};
  for (const step of walkSteps(data.steps)) states[stepId(step)] = { type: 'final' };

  /** Sets a list's states, each leading to the next, the last to `next`. Returns the first. */
  const addList = (steps: readonly StepData[], next: string): string =>
    steps.reduceRight((after, step) => addStep(step, after), next);

  const addStep = (step: StepData, next: string): string => {
    const id = stepId(step);
    const [kind] = kindsOf(step) as [StepKind];
    const own: Partial<StepState> = {};

    if (step.branch !== undefined) {
      own.cases = (step as BranchStep<JsonSchema>).branch.map(({ when, steps }) => ({
        marker: when.marker,
        to: addList(steps, next),
      }));
    } else {
      const { key, value } = locatorOf(step) ?? {};
      if (key !== undefined) own.marker = key;
      else own.url = pageOf(step)!;
      if (value !== undefined) own.value = value;
      if (step.optional) own.optional = true;
      if (step.variable !== undefined) {
        own.variable = step.variable;
        if (step.override) own.override = true;
        own.schema = step.schema;
      }
      if (step.choose !== undefined && step.from !== undefined) own.from = step.from;
      if (step.confirm !== undefined) {
        if (step.required === false) own.required = false;
        own.level = step.level ?? 'ask';
        if (step.approved !== undefined) own.approved = step.approved;
        own.on = { approve: next, decline: 'declined' };
      } else {
        if (step.read !== undefined && step.schema !== undefined) own.schema = step.schema;
        own.on = { done: next };
      }
    }
    states[id] = {
      type: 'step',
      kind,
      ...own,
      timeout: step.timeout ?? (kind === 'confirm' ? timeouts.confirm : timeouts.step),
      ...((step.maxGap ?? defaultMaxGaps[kind]) !== undefined && {
        maxGap: step.maxGap ?? defaultMaxGaps[kind],
      }),
      errors: {
        not_found: 'failed',
        not_operable: 'failed',
        rejected: id,
        timeout: 'failed',
        unexpected: 'failed',
      },
    };
    return id;
  };

  const initial = addList(data.steps, GOAL_STATE);
  // Past the last step the path is complete, whatever comes of the goal and even if the visit ends.
  states[GOAL_STATE] = {
    type: 'wait',
    timeout: timeouts.goal,
    expired: 'completed',
    on: { 'goal.met': 'completed', 'goal.failed': 'completed', abandon: 'completed' },
  };
  for (const path of runPaths) states[path] = { type: 'final' };

  return {
    format: MACHINE_FORMAT,
    journey: data.id,
    hash: hashJourney(data),
    initial,
    // The visit can end at any step. The goal can be met at any step too, and is only recorded.
    on: { abandon: 'abandoned' },
    states,
  };
}

/** A stable short hash of a journey's stored form. Changes when anything in it changes. */
export function hashJourney(journey: JourneyData): string {
  const text = stableJson(journey);
  // cyrb53: 53 bits, synchronous and small. It names a version; it is not a security check.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export type ReadResult = { ok: true; value: unknown } | { ok: false };

/**
 * Turns the text a `read` step took from the page into its value, as its schema describes:
 * `number`, `integer`, `boolean`, or `string` with an optional `pattern`, and `enum` on any of
 * them. Anything else does not read.
 */
export function coerceRead(raw: unknown, schema?: JsonSchema): ReadResult {
  if (typeof raw !== 'string') return { ok: false };
  const text = raw.trim();
  let value: unknown = text;
  const type = schema?.type ?? 'string';
  if (type === 'number' || type === 'integer') {
    value = text === '' ? NaN : Number(text);
    if (!Number.isFinite(value) || (type === 'integer' && !Number.isInteger(value))) {
      return { ok: false };
    }
  } else if (type === 'boolean') {
    if (!/^(true|false)$/i.test(text)) return { ok: false };
    value = text.toLowerCase() === 'true';
  } else if (type !== 'string') {
    return { ok: false };
  } else if (schema?.pattern !== undefined && !fitsPattern(text, schema.pattern)) {
    return { ok: false };
  }
  if (schema?.enum !== undefined && !schema.enum.includes(value)) return { ok: false };
  return { ok: true, value };
}
