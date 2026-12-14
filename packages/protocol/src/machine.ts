/**
 * Compiles a journey to a statechart. The output is plain JSON in XState's machine format, so
 * Stately's visualiser opens it; StepHook's own interpreter runs it.
 */
import { toJourneyData } from './data';
import type { BranchStep, Journey, JourneyData, JsonSchema, StepData, StepKind } from './journey';
import { kindsOf, stepId, walkSteps } from './walk';

/** How a run ends. One per run, on both targets. */
export const outcomes = [
  'succeeded',
  'failed',
  'person_declined',
  'handed_over',
  'abandoned',
  'wrong_outcome',
] as const;

export type Outcome = (typeof outcomes)[number];

/** The state a run waits in, after its last step, for the goal's done condition. */
export const GOAL_STATE = 'goal';

/** State names a step id cannot take. */
export const reservedStateNames: readonly string[] = [GOAL_STATE, ...outcomes];

export interface Timeouts {
  step: number;
  confirm: number;
  goal: number;
}

/** Milliseconds a state waits before the run is abandoned, when a step sets no `timeout`. */
export const defaultTimeouts: Readonly<Timeouts> = {
  /** Every step but `confirm`. */
  step: 30_000,
  /** A person reads the question and decides. */
  confirm: 300_000,
  /** After the last step, for the goal. Running out ends the run as `wrong_outcome`. */
  goal: 30_000,
};

/** The format version of a compiled machine. */
export const MACHINE_FORMAT = 'stephook.machine/v0';

/**
 * What a target sends the run. Every event may name the `step` it is for; an event for a step
 * the run is not at is ignored.
 */
export type StepEvent =
  /** The step is done. A `read` on the `webmcp` target carries the element's `value`. */
  | { type: 'done'; step?: string; value?: unknown }
  /** The step could not be done. `code` is a step error code. */
  | { type: 'error'; step?: string; code: string }
  /** The person approved, at a `confirm`. */
  | { type: 'approve'; step?: string }
  /** The person declined, at a `confirm`. */
  | { type: 'decline'; step?: string }
  /** At a `branch`: the `when` markers now visible. List order breaks a tie. */
  | { type: 'seen'; step?: string; markers: readonly string[] }
  /** The goal's done condition was met, with the `report` fields of the response. */
  | { type: 'goal.met'; report?: Record<string, unknown> }
  /** The goal's done check failed: for example the response had an error status. */
  | { type: 'goal.failed' }
  /** The visit ended before the run did. */
  | { type: 'abandon' };

export interface Guard {
  type: 'seen' | 'readable';
  params: { marker: string } | { schema?: JsonSchema };
}

export interface Action {
  type: 'end' | 'result' | 'report';
  params?: { step: string; code?: string; schema?: JsonSchema };
}

export interface Transition {
  target: string;
  guard?: Guard;
  actions?: Action[];
}

export interface StateMeta {
  kind: StepKind;
  /** The marker a step acts on, or the key of a `confirm` or `takeOver`. */
  name?: string;
  /** The markers a `branch` waits for, in list order. */
  markers?: string[];
  /** A `fill`, `choose` or `read` the run may skip. */
  optional?: true;
  /** A `confirm` the product team may turn off. Defaults to required. */
  required?: false;
}

export interface MachineState {
  description?: string;
  meta?: StateMeta;
  type?: 'final';
  on?: Partial<Record<StepEvent['type'], Transition | Transition[]>>;
  after?: Record<string, Transition>;
}

export interface RunContext {
  /** The `read` values, by step id. Only on a target that returns them to the agent. */
  results: Record<string, unknown>;
  /** The goal response's `report` fields. */
  report?: Record<string, unknown>;
  /** The step the run ended at, when it ended before the goal. */
  step?: string;
  /** The step error code, or `timeout`. */
  code?: string;
}

export interface MachineDefinition {
  id: string;
  initial: string;
  context: RunContext;
  meta: { format: typeof MACHINE_FORMAT; journey: string; hash: string };
  on: MachineState['on'];
  states: Record<string, MachineState>;
}

export interface CompileOptions {
  timeouts?: Partial<Timeouts>;
}

const end = (step: string, code?: string): Action => ({
  type: 'end',
  params: code === undefined ? { step } : { step, code },
});

/** Compiles a journey to a machine. Trusts its input: validate the journey first. */
export function compileJourney(journey: Journey, options: CompileOptions = {}): MachineDefinition {
  const data = toJourneyData(journey);
  const timeouts = { ...defaultTimeouts, ...options.timeouts };
  const states: Record<string, MachineState> = {};

  /** Adds a list's states, each leading to the next, the last to `next`. Returns the first. */
  const addList = (steps: readonly StepData[], next: string): string => {
    for (let index = steps.length - 1; index >= 0; index--) {
      next = addStep(steps[index]!, next);
    }
    return next;
  };

  const addStep = (step: StepData, next: string): string => {
    const id = stepId(step);
    const [kind] = kindsOf(step) as [StepKind];
    const meta: StateMeta = { kind };
    const delay = step.timeout ?? (kind === 'confirm' ? timeouts.confirm : timeouts.step);
    const state: MachineState = {
      meta,
      on: { error: { target: 'failed', actions: [end(id)] } },
      after: { [delay]: { target: 'abandoned', actions: [end(id, 'timeout')] } },
    };
    states[id] = state;

    if (kind === 'branch') {
      const cases = (step as BranchStep<JsonSchema>).branch;
      meta.markers = cases.map(({ when }) => when.marker);
      state.description = `Wait for ${meta.markers.join(' or ')}`;
      // Each case's steps are added before the guard that leads to them.
      state.on!.seen = cases.map(({ when, steps }) => ({
        target: addList(steps, next),
        guard: { type: 'seen', params: { marker: when.marker } },
      }));
      return id;
    }

    meta.name = String((step as unknown as Record<string, unknown>)[kind]);
    state.description = `${kind} ${meta.name}`;
    if (step.optional) meta.optional = true;
    if (step.required === false) meta.required = false;

    if (kind === 'confirm') {
      state.on!.approve = { target: next };
      state.on!.decline = { target: 'person_declined', actions: [end(id)] };
    } else if (kind === 'takeOver') {
      state.on!.done = { target: 'handed_over', actions: [end(id)] };
    } else if (kind === 'read') {
      const params = step.schema === undefined ? {} : { schema: step.schema };
      state.on!.done = [
        {
          target: next,
          guard: { type: 'readable', params },
          actions: [{ type: 'result', params: { step: id, ...params } }],
        },
        { target: 'failed', actions: [end(id, 'read_invalid')] },
      ];
    } else {
      state.on!.done = { target: next };
    }
    return id;
  };

  const initial = addList(data.steps, GOAL_STATE);
  // In document order, then the goal and the outcomes: easier to read and to diff.
  const ordered: Record<string, MachineState> = {};
  for (const step of walkSteps(data.steps)) ordered[stepId(step)] = states[stepId(step)]!;
  ordered[GOAL_STATE] = {
    description: 'Wait for the goal',
    after: { [timeouts.goal]: { target: 'wrong_outcome' } },
  };
  for (const outcome of outcomes) ordered[outcome] = { type: 'final' };

  return {
    id: data.id,
    initial,
    context: { results: {} },
    meta: { format: MACHINE_FORMAT, journey: data.id, hash: hashJourney(data) },
    // Root transitions: the goal can be met, or the visit end, at any step.
    on: {
      'goal.met': { target: '.succeeded', actions: [{ type: 'report' }] },
      'goal.failed': { target: '.wrong_outcome' },
      abandon: { target: '.abandoned' },
    },
    states: ordered,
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
  } else if (schema?.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(text)) {
    return { ok: false };
  }
  if (schema?.enum !== undefined && !schema.enum.includes(value)) return { ok: false };
  return { ok: true, value };
}
