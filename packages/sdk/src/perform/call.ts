/**
 * One call of `perform`: does the journey's steps on the page, at the pace of the run. The
 * observer sees each action and moves the run. This reads the run's state and never writes it.
 */
import {
  GOAL_STATE,
  type ArgsSchema,
  type JourneyData,
  type MachineDefinition,
  type MachineState,
  type RunGoal,
  type RunPath,
  type StepErrorKind,
  type StepKind,
  type StepState,
  type VariableOutcome,
} from '@stephook/protocol';
import type { RunSnapshot, RunView } from '../engine';
import { allMarked, describeMark, type Mark } from '../markers';
import type { LinkCall, PerformContext } from '../seams';
import { checkArgs, PATTERN_INPUT_MAX, problem, sortArgs, type Args } from './args';
import { Cancelled, Pacer } from './pacer';
import {
  choose,
  click,
  complaint,
  fill,
  find,
  holds,
  isNavigation,
  isSecret,
  isShown,
  isWrong,
  NotAControl,
  obstacle,
  Refused,
  textIn,
  type Obstacle,
} from './page';
import type { CallErrorKind, CallResult } from './result';

export interface Limits {
  /** Milliseconds for a step's element to be usable. */
  ready: number;
  /** For the page to react to a step: a click may wait for the site's server. */
  react: number;
  /** For the page the journey starts on, and for a run to start there. */
  start: number;
}

export const defaultLimits: Limits = { ready: 10_000, react: 30_000, start: 3_000 };

/** What calls have put on the page during one run. */
export interface Memory {
  run?: RunView | undefined;
  /** By step. Never one that came from a variable of the page. */
  values: Args;
  /** What came of each step with a variable, as last told in an event. */
  told: Map<string, VariableOutcome>;
}

export interface Call {
  journey: JourneyData;
  machine: MachineDefinition;
  schema: ArgsSchema;
  context: PerformContext;
  memory: Memory;
  signal: AbortSignal;
  limits: Limits;
  /** `wait` until the user has answered, or `return` and say the run is waiting for them. */
  atConfirm: 'wait' | 'return';
  /** How the caller names the journey: an adapter's tool name. */
  name?: string | undefined;
  /** The call comes from a link: see `LinkCall`. */
  link?: LinkCall | undefined;
}

/** How long a link waits for the user at a field nobody has started on, where the step says nothing. */
const LINK_WAIT = 120_000;

const pathMessages: Partial<Record<RunPath, string>> = {
  declined: 'The user declined on the page. Do not try again unless they ask.',
  abandoned: 'The visit ended before the task did.',
};

/** What a completed run says about its goal. Met needs no words. */
const goalMessages: Partial<Record<RunGoal, string>> = {
  not_met: 'The steps were done, but the site did not confirm that the task succeeded.',
  unknown: 'The steps were done. The site gave no sign of whether the task succeeded.',
};

const errorMessages: Record<StepErrorKind, string> = {
  not_found: 'Something this step needs is not on the page.',
  not_operable:
    'Something this step needs is hidden, disabled, covered or marked twice on the page.',
  rejected: 'The site refused the value.',
  timeout: 'The page took too long at this step.',
  unexpected: 'The page did something this task does not expect.',
};

export const notRun = (kind: CallErrorKind, message: string): CallResult => ({
  status: 'not_run',
  error: { kind, message },
});

export async function performCall(call: Call, input: unknown): Promise<CallResult> {
  const pacer = new Pacer(call.context, call.signal);
  let end = () => {};
  try {
    // A call joins the journey only once its arguments are right.
    const join = () => void (end = call.context.startCall());
    return await new Performance(call, pacer, join).perform(input);
  } catch (error) {
    if (error instanceof Cancelled) return notRun('cancelled', 'The call was stopped.');
    throw error;
  } finally {
    // The link is done with the page, so nothing of it is kept for a later one.
    if (call.link) call.context.rest(undefined);
    end();
    pacer.stop();
  }
}

class Performance {
  /** The steps whose variable the page refused in this call: nobody types it again. */
  readonly #refused = new Set<string>();
  /** The steps whose variable has had its time to be set late. */
  readonly #waited = new Set<string>();

  constructor(
    readonly call: Call,
    readonly pacer: Pacer,
    readonly join: () => void,
  ) {}

  async perform(input: unknown): Promise<CallResult> {
    const { call, pacer } = this;
    const { machine, memory, schema, limits, link, context } = call;

    const resumed = pacer.active();
    // The user answered while the agent was away, and the run went on to its end. This call asks
    // how it went: say so once, instead of starting the task again.
    if (!resumed && context.keep().owed && pacer.run) {
      memory.run = pacer.run;
      delete context.keep().owed;
      return this.#finished(pacer.run.snapshot());
    }
    if (!resumed || memory.run !== pacer.run) {
      memory.values = {};
      memory.told.clear();
    }
    memory.run = resumed && pacer.run;

    // States are in the order of the journey's steps. A run at its goal is past every step.
    const order = Object.keys(machine.states);
    const at = order.indexOf(resumed?.value ?? machine.initial);
    const isPast = (step: string) => order.indexOf(step) < at;
    const isFromSite = (step: string) => {
      const state = Object.hasOwn(machine.states, step) && (machine.states[step] as StepState);
      return state && state.variable !== undefined && !state.override;
    };
    const sorted = link && sortArgs(input as Record<string, unknown>, schema, isPast, isFromSite);
    const checked = sorted ?? checkArgs(input, schema, isPast, isFromSite);
    if ('error' in checked) return { status: 'not_run', error: checked.error };
    const { args } = checked;
    // From here the call answers for the run itself.
    delete context.keep().owed;
    this.join();

    const stopped = resumed
      ? await this.#revise(order.slice(0, at), args)
      : await this.#waitForStart();
    if (stopped) return stopped;

    /** Leaves a field that takes a secret to the user. `true` if this one is. */
    const spare = (step: string) => {
      const field = find(markOf(machine.states[step] as StepState));
      if (field === undefined || !isSecret(field)) return false;
      delete args[step];
      return true;
    };
    /** Keeps, for a later page, the values this call has yet to fill. */
    const keep = () =>
      context.rest(Object.fromEntries(Object.entries(args).filter(([step]) => !acted.has(step))));
    if (link && sorted) {
      const { left } = sorted;
      left.sensitive.push(...Object.keys(args).filter(spare));
      link.left(left, this.#runId());
    }

    /** The run that had already ended when the call came. */
    const before = resumed ? undefined : pacer.run;
    /** The steps this call acted on, and `pacer.moves` just before the latest. */
    const acted = new Set<string>();
    let actedAt = Infinity;
    if (link) keep();

    for (;;) {
      const run = pacer.run === before ? undefined : pacer.run;
      if (run !== undefined) {
        if (memory.run !== undefined && memory.run !== run) {
          return this.#failed('unexpected', 'The task was started again on the page.');
        }
        memory.run = run;
      }
      const snapshot = run?.snapshot();
      if (snapshot && snapshot.status !== 'active') return this.#finished(snapshot);
      const current = snapshot?.value ?? machine.initial;

      if (snapshot?.context.rejected && pacer.moves > actedAt) {
        return this.#rejected(current, snapshot.context.rejected.message);
      }

      const step = this.#nextToDo(current, args);
      const state = machine.states[step] as MachineState;
      const kind = state.type === 'step' ? state.kind : undefined;
      // Only the user answers a confirmation, on the page. An adapter says so to its agent, and
      // any other caller waits here with the run.
      if (kind === 'confirm' && call.atConfirm === 'return') {
        if (run) context.keep().owed = true;
        return this.#result({
          status: 'waiting_for_confirmation',
          message: `The run is waiting for confirmation on the page, at "${step}". Tell the user. Once they have confirmed, call ${call.name ?? 'this'} again with the same arguments.`,
        });
      }

      const { moves } = pacer;
      if (state.type === 'step' && isAction(kind) && !acted.has(step)) {
        const isOwn = state.variable !== undefined && args[step] === undefined;
        let own = isOwn ? this.#own(step) : undefined;
        let value = own ? own.value : args[step];
        const isSet = () => isOwn && this.#own(step).value !== undefined;
        // The page may still be asking its server who the user is.
        if (own?.outcome === 'not_set' && !this.#waited.has(step) && (!link || state.optional)) {
          this.#waited.add(step);
          await pacer.until(limits.start, moves, isSet);
          continue;
        }
        const isUsers = link || (isFromSite(step) && call.atConfirm === 'wait');
        if (kind !== 'click' && value === undefined && isUsers) {
          // The user fills this one. The run moves on once they have, and ends if nobody does.
          const moved = await pacer.until(state.maxGap ?? LINK_WAIT, moves, isSet);
          // What the user typed doesn't hide that the page had nothing to give.
          if (own && this.#own(step).outcome !== 'used') this.#tell(step, own.outcome);
          if (isSet()) continue;
          if (moved || pacer.active()) continue;
          return this.#failed('timeout', errorMessages.timeout, step);
        }
        if (own && value === undefined) {
          this.#tell(step, own.outcome);
          if (!state.override) return this.#leave(step, 'fills in');
        }
        if (kind !== 'click' && value === undefined) {
          return this.#result({
            status: 'rejected',
            error: {
              kind: 'invalid_arguments',
              step,
              argument: step,
              message: `The page asks for "${step}". Call again with it.`,
            },
          });
        }
        const blocked = await this.#usable(step, Math.min(limits.ready, state.timeout));
        // The run moved while the page was getting ready: a person may be helping. Look again.
        if (pacer.moves !== moves) continue;
        if (blocked) return this.#failed(blocked.kind, blocked.message, step);
        if (link && kind === 'click' && !isNavigation(find(markOf(state))!)) {
          // A link never presses a button that may change something, from whatever site it came.
          // It stops here as at a confirmation: the user reviews the page and presses it.
          if (run) context.keep().owed = true;
          return this.#result({
            status: 'waiting_for_confirmation',
            message: `The link stops at "${step}": the user presses it on the page.`,
          });
        }
        if (isOwn) {
          // As it is now: it may have changed, and the field may turn out to be one it can't fill.
          own = this.#own(step);
          value = own.value;
          if (value === undefined) continue;
        }
        // A field that came late, or on a later page, can turn out to take a secret.
        if (link && kind !== 'click' && spare(step)) {
          link.left({ missing: [], invalid: [], sensitive: [step], unknown: 0 }, this.#runId());
          keep();
          continue;
        }
        acted.add(step);
        actedAt = moves;
        const refused = this.#act(step, value, isOwn);
        if (refused?.status === 'rejected' && isOwn) {
          this.#refused.add(step);
          acted.delete(step);
          this.#tell(step, 'refused');
          continue;
        }
        if (refused && link && state.from !== undefined && refused.status === 'rejected') {
          // The link names an item the page doesn't list. Nothing is picked: the user chooses.
          delete args[step];
          acted.delete(step);
          link.left({ missing: [], invalid: [step], sensitive: [], unknown: 0 }, this.#runId());
          keep();
          continue;
        }
        if (refused) return refused;
        if (link) keep();
        // The observer needs a moment to start a run. Without one, nothing follows this call.
        const followed = snapshot ?? (await pacer.until(limits.start, moves));
        if (!followed) return this.#failed('unexpected', errorMessages.unexpected, step);
        if (state.variable !== undefined) this.#tell(step, own?.outcome ?? 'not_needed');
        continue;
      }

      // Wait for the observer to see the action through, or for the page to show the next thing. A
      // state's own timeout ends the run, which says more, so give it a moment to.
      const limit = acted.has(step) ? limits.react : (state as { timeout: number }).timeout + 500;
      if (!(await pacer.until(limit, moves))) {
        return this.#failed(
          'timeout',
          acted.has(step) ? 'The page did not react to this step.' : errorMessages.timeout,
          step,
        );
      }
    }
  }

  /** Follows the steps this call leaves out: an optional value not given, a confirmation turned off. */
  #nextToDo(from: string, args: Args): string {
    const { machine, context } = this.call;
    for (let step = from; ;) {
      const state = machine.states[step]!;
      if (state.type !== 'step') return step;
      // A link stops at every confirmation, whatever settings say of it.
      const isLeftOut = state.kind !== 'read' && state.optional && args[step] === undefined;
      const own = isLeftOut && state.variable !== undefined ? this.#own(step) : undefined;
      // A variable gets its moment to be set, also for a value the run can do without.
      const isComing =
        own?.value !== undefined || (own?.outcome === 'not_set' && !this.#waited.has(step));
      const isSkipped =
        state.kind === 'confirm'
          ? !this.call.link && !context.confirmRequired(step).value
          : isLeftOut && !isComing;
      if (!isSkipped) return step;
      if (own) this.#tell(step, own.outcome);
      step = state.on?.approve ?? state.on?.done ?? GOAL_STATE;
    }
  }

  /**
   * What the page itself has for a step with a variable: a value to fill in, or none, and what to
   * tell of it. Text that is in the field already comes first, since the user may have typed it.
   */
  #own(step: string): { value?: unknown; outcome: VariableOutcome } {
    const { machine, context } = this.call;
    const state = machine.states[step] as StepState;
    if (this.#refused.has(step)) return { outcome: 'refused' };
    const value = context.variable(state.variable!);
    const field = find(markOf(state));
    // Never a secret, and never a box to tick: that may be the user's consent.
    const isBarred = field && (isSecret(field) || field.matches('[type=checkbox]'));
    const text = field && !isBarred && state.kind === 'fill' && textIn(field);
    if (text) {
      // Whoever is typing gets to finish.
      return { outcome: 'not_needed', ...(field !== document.activeElement && { value: text }) };
    }
    if (value === undefined) return { outcome: 'not_set' };
    const isUsable =
      !isBarred &&
      (typeof value === 'string' || Number.isFinite(value)) &&
      String(value).length <= PATTERN_INPUT_MAX &&
      problem(value, state.schema ?? {}) === undefined;
    return isUsable ? { value, outcome: 'used' } : { outcome: 'invalid' };
  }

  /** Says what came of a step's variable, once for each thing that can. Never the value. */
  #tell(step: string, outcome: VariableOutcome): void {
    const { memory, context } = this.call;
    const last = memory.told.get(step);
    // Once a value is in, only the site refusing it is news. A field that is typed again isn't.
    if (last === outcome || (last && outcome === 'not_needed')) return;
    if (last === 'used' && outcome !== 'refused') return;
    memory.told.set(step, outcome);
    const runId = this.#runId();
    context.emit({ type: 'variable', stepId: step, outcome, ...(runId && { runId }) });
  }

  /** Leaves a field that no agent may fill to the user, and says so to the agent. */
  #leave(step: string, what: 'fills in' | 'corrects'): CallResult {
    const { context, name } = this.call;
    if (this.pacer.active()) context.keep().owed = true;
    return this.#result({
      status: 'waiting_for_confirmation',
      message: `The user ${what} "${step}" on the page. Tell them. Once they have, call ${name ?? 'this'} again with the same arguments.`,
    });
  }

  /** A run starts at the first step's element, or by itself when the first step is one to wait at. */
  async #waitForStart(): Promise<CallResult | undefined> {
    const { machine, journey, limits } = this.call;
    const first = machine.states[machine.initial]!;
    const isHere =
      first.type === 'step' && isAction(first.kind)
        ? () => isShown(journey.goal.start) || isShown(markOf(first))
        : () => this.pacer.active() !== undefined;
    if (await this.pacer.until(limits.start, this.pacer.moves, isHere)) return undefined;
    return notRun(
      'not_started',
      'This task starts on another page of this site. Open that page, then call again.',
    );
  }

  /**
   * Brings the fields of earlier steps in line with the arguments, so a call can correct what the
   * site refused. A field on a page the run has left can't be changed, and the agent is told.
   */
  async #revise(earlier: string[], args: Args): Promise<CallResult | undefined> {
    const { machine, memory, limits, schema } = this.call;
    for (const step of earlier) {
      const value = args[step];
      const state = machine.states[step] as StepState;
      if (value === undefined || state.marker === undefined) continue;
      const mark = markOf(state);
      if (!isShown(mark)) {
        const isKnown = Object.hasOwn(memory.values, step);
        if (isKnown && String(memory.values[step]) === String(value)) continue;
        // A call answered it on a page before this one. What it held is not kept, so it stands.
        if (!isKnown && this.pacer.active()?.context.performed?.includes(step)) continue;
        // A step in a branch the run didn't take was never answered, so its value changes nothing.
        if (!isKnown && !schema.required.includes(step)) continue;
        return this.#result({
          status: 'not_run',
          error: {
            kind: 'invalid_arguments',
            argument: step,
            message: `"${step}" was already answered on an earlier page${isKnown ? ` as "${String(memory.values[step])}"` : ''}. Leave it as it was, or go back to that page first.`,
          },
        });
      }
      if (holds(find(mark)!, value, groupOf(state), state.from !== undefined)) continue;
      const blocked = await this.#usable(step, limits.ready);
      if (blocked) return this.#failed(blocked.kind, blocked.message, step);
      const refused = this.#act(step, value);
      if (refused) return refused;
      // Another field may load its options from this one.
      await this.pacer.until(100, Infinity, () => false);
    }
    return undefined;
  }

  /** Waits until a person could use the element. Returns what is still in the way. */
  async #usable(step: string, ms: number): Promise<Obstacle | undefined> {
    const state = this.call.machine.states[step] as StepState;
    const mark = markOf(state);
    let blocked: Obstacle | undefined;
    await this.pacer.until(
      ms,
      undefined,
      () => (blocked = obstacle(mark, state.kind)) === undefined,
    );
    // With a run, the observer reports the same when the step fails. Without one, nothing would.
    if (blocked?.marking && this.pacer.active() === undefined) {
      this.call.context.emit({
        type: 'step_error',
        stepId: step,
        stepKind: state.kind,
        errorKind: blocked.marking.problem === 'missing' ? 'not_found' : 'not_operable',
        marker: mark.marker,
        ...(mark.value !== undefined && { value: mark.value }),
        ...blocked.marking,
      });
    }
    return blocked;
  }

  /** Performs one step. Returns a result only if the control could not take it. */
  #act(step: string, value: unknown, isOwn = false): CallResult | undefined {
    const { machine, context, memory } = this.call;
    const state = machine.states[step] as StepState;
    const { kind } = state;
    const mark = markOf(state);
    const element = find(mark)!;
    let failure: unknown;
    context.act(() => {
      try {
        if (kind === 'click') click(element);
        else if (kind === 'choose')
          choose(element, value, groupOf(state), state.from !== undefined);
        else fill(element, value);
      } catch (error) {
        failure = error;
      }
    });
    // What a control says of a value quotes it, and the page's own is not for the agent.
    if (failure instanceof Refused && isOwn) return { status: 'rejected' };
    if (failure instanceof Refused) return this.#rejected(step, failure.message);
    if (failure instanceof NotAControl) {
      return this.#failed(
        'not_operable',
        `The element with ${describeMark(mark)} ${failure.message}.`,
        step,
      );
    }
    if (failure !== undefined) throw failure;
    if (kind !== 'click' && !isOwn) {
      memory.values[step] = value;
      // Another value took the place of the page's own.
      if (memory.told.has(step)) memory.told.set(step, 'not_needed');
    }
    return undefined;
  }

  /** The id of the run this call is part of. None before the run has started. */
  #runId(): string | undefined {
    const { memory, context } = this.call;
    const run = context.run();
    // A run in progress is the one this call joins, also before the call has looked at it.
    return run && (run === memory.run || run.snapshot().status === 'active')
      ? context.keep().id
      : undefined;
  }

  /** Adds the run, and what it has read so far. */
  #result(result: CallResult): CallResult {
    const { results = {}, report } = this.call.memory.run?.snapshot().context ?? {};
    const runId = this.#runId();
    return {
      ...result,
      ...(runId !== undefined && { runId }),
      ...(Object.keys(results).length > 0 && { results }),
      ...(report && { report }),
    };
  }

  #failed(kind: StepErrorKind, message: string, step?: string): CallResult {
    return this.#result({
      status: 'failed',
      error: { kind, ...(step !== undefined && { step }), message },
    });
  }

  /**
   * The site refused a value. Says which arguments, as the page marks them. Of a value that came
   * from the page itself it says no more than that, since the site's message can quote it, and one
   * the agent may not give is left to the user.
   */
  #rejected(step: string, message: string): CallResult {
    const { machine, schema, memory, link, atConfirm } = this.call;
    const stateOf = (name: string) => machine.states[name] as StepState;
    const isPages = (name: string) => /^(used|refused)$/.test(memory.told.get(name) ?? '');
    const wrong = Object.keys(machine.states).filter(
      (name) =>
        stateOf(name).variable !== undefined && (name === step || isWrong(markOf(stateOf(name)))),
    );
    for (const name of wrong) if (isPages(name)) this.#tell(name, 'refused');

    const fields = Object.keys(schema.properties).flatMap((argument) => {
      const text = complaint(markOf(stateOf(argument)));
      if (text === undefined) return [];
      return [{ argument, message: (!isPages(argument) && text) || errorMessages.rejected }];
    });
    const users = wrong.find((name) => !stateOf(name).override);
    if (users !== undefined && !link && atConfirm === 'return') {
      if (users === step || fields.length === 0) return this.#leave(users, 'corrects');
    }
    const argument = Object.hasOwn(schema.properties, step) ? step : fields[0]?.argument;
    return this.#result({
      status: 'rejected',
      message: 'Call again with every argument, the refused ones corrected.',
      error: {
        kind: 'rejected',
        step,
        ...(argument !== undefined && { argument }),
        message: (!wrong.some(isPages) && message) || fields[0]?.message || errorMessages.rejected,
      },
      ...(fields.length > 1 && { fields }),
    });
  }

  #finished({ status, value, context }: RunSnapshot): CallResult {
    if (status === 'stopped') return this.#failed('unexpected', 'The task was stopped.');
    const path = value as RunPath;
    const { goal } = context;
    if (path === 'failed') {
      const kind = context.error?.kind ?? 'unexpected';
      return { ...this.#failed(kind, errorMessages[kind], context.step), goal };
    }
    const message = path === 'completed' ? goalMessages[goal] : pathMessages[path];
    return this.#result({ status: path, goal, ...(message !== undefined && { message }) });
  }
}

const markOf = ({ marker, value }: StepState): Mark => ({ marker: marker!, value });

/** Every element with a `choose` step's mark: radio buttons that share a key are one control. */
const groupOf = (state: StepState) =>
  state.kind === 'choose' ? allMarked(markOf(state)) : undefined;

const isAction = (kind: StepKind | undefined) =>
  kind === 'fill' || kind === 'choose' || kind === 'click';
