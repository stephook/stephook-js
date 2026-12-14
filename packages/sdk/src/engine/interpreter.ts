/**
 * StepHook's own statechart interpreter. It runs the one shape `compileJourney` makes:
 * flat states, guarded transitions, one `after` timer per state and final states. No parallel or
 * history states. It never throws into the page: an error is reported once and ends the run.
 */
import {
  coerceRead,
  type Action,
  type Guard,
  type JsonSchema,
  type MachineDefinition,
  type MachineState,
  type RunContext,
  type StepEvent,
  type Transition,
} from '@stephook/protocol';

export interface RunSnapshot {
  /** The hash of the journey the machine was compiled from. */
  machine: string;
  /** The current state: a step id, `goal`, or an outcome once the run is done. */
  value: string;
  /** `done` once the run has reached an outcome; `stopped` after `stop()`. */
  status: 'active' | 'done' | 'stopped';
  context: RunContext;
  /** When the run entered the current state, in ms since the epoch. Timers resume from it. */
  enteredAt: number;
}

export type RunListener = (snapshot: RunSnapshot) => void;

export interface Run {
  send(event: StepEvent): void;
  /** Called after every change of state. Returns a function that unsubscribes. */
  subscribe(listener: RunListener): () => void;
  snapshot(): RunSnapshot;
  /**
   * Continues a run from a snapshot of the same machine, with its timer's time left. Returns
   * `false`, and changes nothing, for a snapshot of another machine or version.
   */
  restore(snapshot: RunSnapshot): boolean;
  /** Clears the timer and ignores further events. */
  stop(): void;
}

export interface EngineOptions {
  /** Receives each error once. The SDK turns it into an `sdk_error` event. */
  report?: (error: unknown) => void;
  /** Starts the run from a snapshot instead of the first step. */
  snapshot?: RunSnapshot;
}

/** The seam the SDK calls: another implementation, XState's say, can stand in. */
export interface JourneyEngine {
  createMachine(definition: MachineDefinition, options?: EngineOptions): Run;
}

/** The step error code of a run ended by an error inside the interpreter. */
export const ENGINE_ERROR = 'engine_error';

type Event = StepEvent | { type: 'after' };

const guards: Record<Guard['type'], (event: Event, params: Guard['params']) => boolean> = {
  seen: (event, params) =>
    event.type === 'seen' && event.markers.includes((params as { marker: string }).marker),
  readable: (event, params) =>
    !('value' in event) ||
    event.value === undefined ||
    coerceRead(event.value, (params as { schema?: JsonSchema }).schema).ok,
};

const actions: Record<
  Action['type'],
  (context: RunContext, event: Event, params: Action['params']) => void
> = {
  end: (context, event, params) => {
    context.step = params!.step;
    const code = params!.code ?? (event.type === 'error' ? event.code : undefined);
    if (code !== undefined) context.code = code;
  },
  // A target that leaves reading to the agent (`markup`) sends no value, and nothing is kept.
  result: (context, event, params) => {
    if (event.type !== 'done' || event.value === undefined) return;
    const read = coerceRead(event.value, params!.schema);
    if (read.ok) context.results[params!.step] = read.value;
  },
  report: (context, event) => {
    if (event.type === 'goal.met' && event.report !== undefined) context.report = event.report;
  },
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The transition an event takes: the first whose guard passes. */
function pick(
  candidates: Transition | Transition[] | undefined,
  event: Event,
): Transition | undefined {
  for (const transition of ([] as Transition[]).concat(candidates ?? [])) {
    const { guard } = transition;
    if (guard === undefined || guards[guard.type](event, guard.params)) return transition;
  }
  return undefined;
}

export function createMachine(definition: MachineDefinition, options: EngineOptions = {}): Run {
  const listeners = new Set<RunListener>();
  let value = definition.initial;
  let status: RunSnapshot['status'] = 'active';
  let context: RunContext = clone(definition.context);
  let enteredAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const report = (error: unknown) => {
    try {
      (options.report ?? console.error)(error);
    } catch {
      // The reporter failed too. Nothing is left to tell.
    }
  };

  const snapshot = (): RunSnapshot => ({
    machine: definition.meta.hash,
    value,
    status,
    context: clone(context),
    enteredAt,
  });

  const notify = () => {
    if (listeners.size === 0) return;
    const current = snapshot();
    for (const listener of listeners) {
      // A listener's error is its own: report it and tell the others.
      try {
        listener(current);
      } catch (error) {
        report(error);
      }
    }
  };

  /** Runs `body`; an error in it is reported and ends the run as `failed`. */
  const safely = (body: () => void) => {
    try {
      body();
    } catch (error) {
      report(error);
      if (status !== 'active') return;
      clearTimeout(timer);
      context.step ??= value;
      context.code = ENGINE_ERROR;
      value = 'failed';
      status = 'done';
      try {
        notify();
      } catch (again) {
        report(again);
      }
    }
  };

  const stateOf = (name: string): MachineState => {
    const state = definition.states[name];
    if (state === undefined) throw new Error(`The machine has no state "${name}".`);
    return state;
  };

  /** Starts the current state's timer, with `elapsed` ms of it already gone. */
  const arm = (elapsed: number) => {
    clearTimeout(timer);
    const [[delay, transition] = []] = Object.entries(stateOf(value).after ?? {});
    if (transition === undefined) return;
    timer = setTimeout(
      () => safely(() => take(transition, { type: 'after' })),
      Math.max(0, Number(delay) - elapsed),
    );
  };

  const enter = (name: string) => {
    const state = stateOf(name);
    value = name;
    enteredAt = Date.now();
    if (state.type === 'final') {
      clearTimeout(timer);
      status = 'done';
    } else {
      arm(0);
    }
  };

  const take = (transition: Transition, event: Event) => {
    for (const { type, params } of transition.actions ?? []) actions[type](context, event, params);
    // A root transition names its target as a child of the machine: `.succeeded`.
    enter(transition.target.replace(/^\./, ''));
    notify();
  };

  safely(() => {
    if (options.snapshot === undefined || !restore(options.snapshot)) enter(value);
  });

  function restore(saved: RunSnapshot): boolean {
    if (saved.machine !== definition.meta.hash || !(saved.value in definition.states)) {
      return false;
    }
    clearTimeout(timer);
    value = saved.value;
    status = saved.status;
    context = clone(saved.context);
    enteredAt = saved.enteredAt;
    if (status === 'active') arm(Date.now() - enteredAt);
    return true;
  }

  return {
    send(event) {
      safely(() => {
        if (status !== 'active') return;
        // An event for a step the run has left (or not reached) is stale.
        if ('step' in event && event.step !== undefined && event.step !== value) return;
        const transition =
          pick(stateOf(value).on?.[event.type], event) ?? pick(definition.on?.[event.type], event);
        if (transition !== undefined) take(transition, event);
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    snapshot() {
      try {
        return snapshot();
      } catch (error) {
        report(error);
        return { machine: definition.meta.hash, value, status, context, enteredAt };
      }
    },
    restore(saved) {
      let restored = false;
      safely(() => {
        restored = restore(saved);
      });
      return restored;
    },
    stop() {
      clearTimeout(timer);
      if (status === 'active') status = 'stopped';
    },
  };
}

export const engine: JourneyEngine = { createMachine };
