/**
 * StepHook's own statechart interpreter. It runs the one shape `compileJourney` makes: flat
 * states, one timer per state, and final states. No parallel or history states. It never throws
 * into the page: an error is reported once and ends the run.
 */
import {
  coerceRead,
  MACHINE_FORMAT,
  type PerformChannel,
  type MachineDefinition,
  type MachineState,
  type RunGoal,
  type StepErrorKind,
  type StepEvent,
  type StepState,
} from '@stephook/protocol';

/** The step error that ended a run with the path `failed`. Never the site's message. */
export interface RunError {
  kind: StepErrorKind;
  /** The marker of the step that failed. A `branch` has none. */
  marker?: string;
}

export interface RunContext {
  /**
   * Whether the goal was met, as far as the run has seen. It is recorded beside the path and never
   * ends a run early. Once `met` it stays met; `not_met` becomes `met` when the goal is met later,
   * such as by a corrected resubmission.
   */
  goal: RunGoal;
  /** The `read` values, by step id. */
  results: Record<string, unknown>;
  /** The goal response's `report` fields. */
  report?: Record<string, unknown>;
  /** The channel that performed the latest step event. Absent when it was done on the page. */
  actor?: PerformChannel;
  /**
   * The site refused the input of the current step, with the site's own message. For the adapter
   * to return to the agent. Cleared as soon as the run moves, so a finished run never has it.
   */
  rejected?: { message: string };
  /** The step a finished run ended at. Absent when the steps were done. */
  step?: string;
  /** Why a run was abandoned, when it was for nothing happening at a step for too long. */
  reason?: 'stale';
  /** How many events came for a step the run was not at. They move nothing. */
  offPath?: number;
  /** The steps a call performed, so a call on a later page knows they were answered. */
  performed?: string[];
  error?: RunError;
}

export interface RunSnapshot {
  /** The format and the journey version of the machine the run is on. */
  format: string;
  hash: string;
  /**
   * The current state: a step id, the state that waits for the goal, or the run's path once it is
   * done: `completed`, `declined`, `abandoned` or `failed`.
   */
  value: string;
  /** `done` once the run has ended on a path; `stopped` after `stop()`. */
  status: 'active' | 'done' | 'stopped';
  context: RunContext;
  /** When the run entered the current state, in ms since the epoch. Timers resume from it. */
  enteredAt: number;
  /** When something last happened: an event of any kind. The gap is counted from it. */
  activeAt: number;
  /** The gap in force, in ms: the current step's, or the one carried from the step before. */
  gap?: number;
}

export type RunListener = (snapshot: RunSnapshot) => void;

/** What an adapter gets: it paces itself by the run's state and has no way to change it. */
export interface RunView {
  snapshot(): RunSnapshot;
  /**
   * Called each time the run enters a state, a rejected step's own included. Returns a function
   * that unsubscribes.
   */
  subscribe(listener: RunListener): () => void;
}

/** What the observer holds. It is the only one that sends events. */
export interface Run extends RunView {
  /** The same run, read-only. Hand this to an adapter, never the run itself. */
  readonly view: RunView;
  send(event: StepEvent): void;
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

/** The seam the SDK calls, so another interpreter could stand in. */
export interface JourneyEngine {
  createMachine(definition: MachineDefinition, options?: EngineOptions): Run;
}

/** What an event adds to the context. `undefined` leaves a field out. */
type Added = { [Field in keyof RunContext]?: RunContext[Field] | undefined };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function createMachine(definition: MachineDefinition, options: EngineOptions = {}): Run {
  const { format, hash } = definition;
  const listeners = new Set<RunListener>();
  let value = definition.initial;
  let status: RunSnapshot['status'] = 'active';
  let context: RunContext = { goal: 'unknown', results: {} };
  let enteredAt = Date.now();
  let activeAt = enteredAt;
  let gap: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  const report = (error: unknown) => {
    try {
      (options.report ?? console.error)(error);
    } catch {
      // The reporter failed too. Nothing is left to tell.
    }
  };

  const snapshot = (): RunSnapshot => {
    const current = {
      format,
      hash,
      value,
      status,
      context,
      enteredAt,
      activeAt,
      ...(gap !== undefined && { gap }),
    };
    try {
      return clone(current);
    } catch (error) {
      report(error);
      return current;
    }
  };

  const notify = () => {
    for (const listener of listeners) {
      // A listener's error is its own: report it and tell the others.
      try {
        listener(snapshot());
      } catch (error) {
        report(error);
      }
    }
  };

  /** Runs `body`; an error in it is reported and ends the run with the path `failed`. */
  const safely = (body: () => void) => {
    try {
      body();
    } catch (error) {
      report(error);
      if (status !== 'active') return;
      clearTimeout(timer);
      clearTimeout(idle);
      context = { ...context, step: value, error: { kind: 'unexpected' } };
      delete context.rejected;
      value = 'failed';
      status = 'done';
      notify();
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
    const state = stateOf(value);
    if (state.type === 'final') return;
    timer = setTimeout(
      () =>
        safely(() => {
          if (state.type !== 'step') move(state.expired);
          // A `read` the journey can do without is passed over when its element never shows.
          else if (state.kind === 'read' && state.optional && state.on?.done !== undefined) {
            move(state.on.done);
          } else fail(state, 'timeout');
        }),
      Math.max(0, state.timeout - elapsed),
    );
  };

  /**
   * Starts the clock of the gap from the last activity. At a step with no gap of its own the one
   * before carries on, and past the last step there is nothing left to be idle at.
   */
  const watch = () => {
    clearTimeout(idle);
    const state = stateOf(value);
    if (status !== 'active' || state.type !== 'step') return;
    gap = state.maxGap ?? gap;
    if (gap === undefined) return;
    idle = setTimeout(
      () => safely(() => move(definition.on.abandon ?? 'abandoned', { reason: 'stale' })),
      Math.max(0, activeAt + gap - Date.now()),
    );
  };

  const enter = (name: string) => {
    if (stateOf(name).type === 'final') status = 'done';
    value = name;
    enteredAt = activeAt = Date.now();
    arm(0);
    watch();
  };

  /** Where a run that already knows its goal goes from a state that waits for it. */
  const settled = (name: string, goal: RunGoal): string => {
    const state = stateOf(name);
    if (state.type !== 'wait' || goal === 'unknown') return name;
    return state.on?.[goal === 'met' ? 'goal.met' : 'goal.failed'] ?? name;
  };

  /** Enters a state, with what the event that led there adds to the context. */
  const move = (target: string, added: Added = {}) => {
    const next = { ...context, ...added } as RunContext;
    if (added.actor === undefined) delete next.actor;
    if (added.rejected === undefined) delete next.rejected;
    // The goal was seen on the way: there is nothing left to wait for.
    const to = settled(target, next.goal);
    // A run that ends from a step ended at that step. One whose steps are done did not.
    if (stateOf(target).type === 'final' && stateOf(value).type === 'step') next.step = value;
    enter(to);
    context = next;
    notify();
  };

  /** Takes a step's exit for an error: back to the step, or to the end of the run. */
  const fail = (state: StepState, kind: StepErrorKind, message = '', actor?: PerformChannel) => {
    const to = state.errors[kind];
    move(
      to,
      to === value
        ? { actor, rejected: { message } }
        : { actor, error: { kind, ...(state.marker !== undefined && { marker: state.marker }) } },
    );
  };

  const handle = (event: Exclude<StepEvent, { type: 'activity' }>) => {
    const state = stateOf(value);
    const added: Added = { actor: 'actor' in event ? event.actor : undefined };

    if (event.type === 'error') {
      if (state.type !== 'step') return;
      return fail(state, event.kind, 'message' in event ? event.message : '', event.actor);
    }
    if (event.type === 'seen') {
      const match =
        state.type === 'step' && state.cases?.find(({ marker }) => event.markers.includes(marker));
      if (match) move(match.to, added);
      return;
    }

    const isGoal = event.type === 'goal.met' || event.type === 'goal.failed';
    if (event.type === 'goal.met') {
      added.goal = 'met';
      if (event.report !== undefined) added.report = event.report;
    } else if (event.type === 'goal.failed' && context.goal !== 'met') {
      added.goal = 'not_met';
    }
    const to =
      (state.type === 'final' ? undefined : state.on?.[event.type]) ?? definition.on[event.type];
    if (to === undefined) {
      // At a step the goal only verifies: it is recorded, and the run stays where it is.
      if (isGoal) {
        delete added.actor;
        context = { ...context, ...added } as RunContext;
      }
      return;
    }
    // The goal says nothing about who acted or what the site refused at the step.
    if (isGoal) {
      added.actor = context.actor;
      added.rejected = context.rejected;
    }
    if (added.actor && state.type === 'step') {
      added.performed = [...(context.performed ?? []), value];
    }
    if (event.type === 'done' && state.type === 'step') {
      // Without a value the element only had to show: nobody is waiting for what it says.
      if (state.kind === 'read' && event.value !== undefined) {
        const read = coerceRead(event.value, state.schema);
        if (!read.ok) return fail(state, 'unexpected', '', event.actor);
        added.results = { ...context.results, [value]: read.value };
      }
    }
    move(to, added);
  };

  const restore = (saved: RunSnapshot): boolean => {
    if (saved.format !== format || saved.hash !== hash) return false;
    if (!Object.hasOwn(definition.states, saved.value)) return false;
    ({ value, status, enteredAt, gap } = saved);
    ({ activeAt } = saved);
    context = clone(saved.context);
    clearTimeout(timer);
    if (status === 'active') arm(Date.now() - enteredAt);
    watch();
    return true;
  };

  safely(() => {
    if (format !== MACHINE_FORMAT) {
      throw new Error(`This interpreter runs ${MACHINE_FORMAT}, not ${String(format)}.`);
    }
    if (options.snapshot === undefined || !restore(options.snapshot)) enter(value);
  });

  const view: RunView = Object.freeze({
    snapshot,
    subscribe(listener: RunListener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  });

  return {
    ...view,
    view,
    send(event) {
      safely(() => {
        if (status !== 'active') return;
        // Every event says the visit is alive, whatever else it does.
        activeAt = Date.now();
        watch();
        if (event.type === 'activity') return;
        // An event for a step the run has left (or not reached) moves nothing. It is counted.
        if ('step' in event && event.step !== undefined && event.step !== value) {
          context = { ...context, offPath: (context.offPath ?? 0) + 1 };
          return;
        }
        handle(event);
      });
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
      clearTimeout(idle);
      if (status === 'active') status = 'stopped';
    },
  };
}

export const engine: JourneyEngine = { createMachine };
