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
  statusToolName,
} from '@stephook/protocol';
import type { RunSnapshot, RunView } from '../engine';
import { allMarked, describeMark, find, hasValue, type Mark } from '../markers';
import type { PerformContext } from '../seams';
import { checkArgs, PATTERN_INPUT_MAX, problem, type Args } from './args';
import { Cancelled, Pacer } from './pacer';
import {
  choose,
  click,
  complaint,
  fill,
  holds,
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
  /**
   * What a variable put in each step's field, as prints and never as a value: what the page gave,
   * and what the field then showed. It outlives the run, as the form does.
   */
  filled: Map<string, { given: number; shown: number }>;
  /** What each field showed once an agent's value was in it, as a print. It outlives the run too. */
  typed: Map<string, number>;
  /** The run that was for a user before the one who is there now. */
  others?: RunView | undefined;
  /** The step a call last left to the user. */
  left?: string;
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
  /** Only say how the run is going. */
  isCheck?: boolean | undefined;
}

/** How long a call waits for the user at a field nobody has started on, where the step says nothing. */
const USER_WAIT = 120_000;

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

const userChanged =
  'The user of this page changed during the task, so it was stopped. Ask who is there now before you call again.';

/** Differs from page load to page load, so a print means nothing outside this page. */
const SALT = Math.random() * 2 ** 32;

/** A number to compare a value by, instead of keeping it. */
const print = (value: unknown): number => {
  let hash = SALT | 0;
  for (const each of String(value ?? '')) hash = Math.imul(hash ^ each.codePointAt(0)!, 16777619);
  return hash;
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
    const performance = new Performance(call, pacer, join);
    return await (call.isCheck ? performance.check() : performance.perform(input));
  } catch (error) {
    if (error instanceof Cancelled) return notRun('cancelled', 'The call was stopped.');
    throw error;
  } finally {
    end();
    pacer.stop();
  }
}

/** By step: what the page says it knows now, or `undefined` where it could not say. */
type Answers = Map<string, { value?: unknown } | undefined>;

/** What the page itself has for a step: a value to fill in, or none, and what to tell of it. */
type Own = { value?: unknown; outcome: VariableOutcome };

class Performance {
  /** The steps whose variable the page refused in this call: nobody types it again. */
  readonly #refused = new Set<string>();
  /** The optional steps the page had no value for: the call goes on without them. */
  readonly #skipped = new Set<string>();
  /** The arguments that take the place of what the user put in. */
  #replace: unknown[] = [];

  constructor(
    readonly call: Call,
    readonly pacer: Pacer,
    readonly join: () => void,
  ) {}

  async perform(input: unknown): Promise<CallResult> {
    const { call, pacer } = this;
    const { machine, memory, schema, limits, context } = call;

    // Someone else may have signed in since a call filled something in on this page.
    if (memory.filled.size > 0 && this.#hasChanged(await this.#ask())) {
      const isActive = pacer.active() !== undefined;
      const { owed } = context.keep();
      memory.others = pacer.run;
      this.#takeBack();
      if (isActive) {
        delete context.keep().owed;
        return this.#failed('unexpected', userChanged);
      }
      if (owed) return this.#outcome();
    }

    const resumed = pacer.active();
    // The user answered while the agent was away, and the run went on to its end. An agent that has
    // not heard may be asking how it went: say so once, instead of starting the task again.
    if (!resumed && context.keep().owed) return this.#outcome();
    this.#follow(resumed && pacer.run);

    // States are in the order of the journey's steps. A run at its goal is past every step.
    const order = Object.keys(machine.states);
    const at = order.indexOf(resumed?.value ?? machine.initial);
    const isPast = (step: string) => order.indexOf(step) < at;
    const isFromSite = (step: string) => {
      const state = Object.hasOwn(machine.states, step) && (machine.states[step] as StepState);
      return state && state.variable !== undefined && !state.override;
    };
    // A journey's own argument with that name comes first.
    if (!Object.hasOwn(schema.properties, 'replace') && (input as Args | null)?.replace) {
      const { replace, ...rest } = input as Args;
      this.#replace = [replace].flat();
      input = rest;
    }
    const checked = checkArgs(input, schema, isPast, isFromSite);
    if ('error' in checked) return { status: 'not_run', error: checked.error };
    const { args } = checked;
    // From here the call answers for the run itself.
    const wasWaiting = context.keep().owed;
    delete context.keep().owed;
    if (!resumed) delete context.keep().changed;
    this.join();

    const stopped = resumed
      ? await this.#revise(order.slice(0, at), args)
      : await this.#waitForStart();
    if (stopped) return stopped;

    /** The run that had already ended when the call came. */
    const before = resumed ? undefined : pacer.run;
    /** The steps this call acted on, and `pacer.moves` just before the latest. */
    const acted = new Set<string>();
    let actedAt = Infinity;

    for (;;) {
      const run = pacer.run === before ? undefined : pacer.run;
      if (run !== undefined) {
        if (memory.run !== undefined && memory.run !== run) {
          return this.#failed('unexpected', 'The task was started again on the page.');
        }
        memory.run = run;
      }
      const snapshot = run?.snapshot();
      if (snapshot && snapshot.status !== 'active') {
        // The agent has it from the call itself, unless it had to wait for the user before.
        context.keep().told = wasWaiting ? location.href : '';
        return this.#finished(snapshot);
      }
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
        return this.#atConfirm(step);
      }

      const { moves } = pacer;
      if (state.type === 'step' && isAction(kind) && !acted.has(step)) {
        // The user has just filled this one in: the run is about to go on by itself.
        if (context.keep().changed?.includes(step) && (await pacer.until(500, moves))) continue;
        const isOwn = state.variable !== undefined && args[step] === undefined;
        const own = isOwn ? await this.#lookUp(step) : undefined;
        if (own && 'status' in own) return own;
        // The run may have gone on meanwhile.
        if (pacer.moves !== moves) continue;
        const value = own ? own.value : args[step];
        if (own && value === undefined && state.optional) {
          this.#skipped.add(step);
          this.#tell(step, own.outcome);
          continue;
        }
        const isUsers = isFromSite(step) && call.atConfirm === 'wait';
        if (kind !== 'click' && value === undefined && isUsers) {
          // The user fills this one. The run moves on once they have, and ends if nobody does.
          const isTyped = () => this.#own(step).value !== undefined;
          const moved = await pacer.until(state.maxGap ?? USER_WAIT, moves, isTyped);
          // What the user typed doesn't hide that the page had nothing to give.
          if (own) this.#tell(step, own.outcome);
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
        const isReady = obstacle(markOf(state), kind!) === undefined;
        const blocked = await this.#usable(step, Math.min(limits.ready, state.timeout));
        // The run moved while the page was getting ready: a person may be helping. Look again.
        if (pacer.moves !== moves) continue;
        if (blocked) return this.#failed(blocked.kind, blocked.message, step);
        // It had to wait for the field, so what the page said is old: ask again.
        if (isOwn && !isReady) continue;
        acted.add(step);
        actedAt = moves;
        const refused = this.#act(step, value, isOwn);
        if (refused?.status === 'rejected' && isOwn) {
          this.#refused.add(step);
          acted.delete(step);
          this.#tell(step, 'refused');
          continue;
        }
        if (refused) return refused;
        if (own?.outcome === 'used') this.#remember(step, value);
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

  /**
   * Says how the run is going. It acts on nothing, starts nothing and joins nothing, so it can be
   * asked any number of times.
   */
  async check(): Promise<CallResult> {
    const { call, pacer } = this;
    const { machine, memory, schema, limits, context, name } = call;
    const answers = memory.filled.size > 0 && (await this.#ask());
    const hasChanged = answers && this.#hasChanged(answers);
    for (;;) {
      const { run, moves } = pacer;
      if (!run || context.keep().channel === 'page') {
        return notRun('not_started', `Nothing is going on. Call ${name} to start.`);
      }
      const snapshot = run.snapshot();
      if (snapshot.status !== 'active') {
        // What the page said is for the user it was for. It is told once, and again only while the
        // page's variables show that the same user is there.
        const isSame = answers
          ? !hasChanged && [...answers.values()].every(Boolean)
          : context.keep().told === undefined;
        if (!isSame) memory.others = run;
        return this.#outcome();
      }
      if (hasChanged) return this.#failed('unexpected', userChanged);
      this.#follow(run);
      const { value, context: at } = snapshot;
      if (at.rejected) return this.#rejected(value, at.rejected.message);
      const step = this.#nextToDo(value, {});
      const state = machine.states[step] as MachineState;
      const isStep = state.type === 'step';
      if (isStep && state.kind === 'confirm') return this.#atConfirm(step);
      if (isStep && isAction(state.kind)) {
        // The call left this one to the user, and it is still empty.
        const field = find(markOf(state));
        if (memory.left === step && field && !textIn(field)) return this.#leave(step, 'fills in');
      } else if (await pacer.until(limits.ready, moves)) continue;
      const order = Object.keys(machine.states);
      const needed = schema.required.filter((each) => order.indexOf(each) >= order.indexOf(step));
      const names = needed.map((each) => `"${each}"`).join(', ');
      return this.#result({
        status: 'ready_to_continue',
        message: `The user is done, and there are steps left. Call ${name} to go on${names && `, with ${names}`}.`,
      });
    }
  }

  /** Takes up a run. What calls put on the page during another one says nothing about it. */
  #follow(run: RunView | false | undefined): void {
    const { memory } = this.call;
    if (!run || memory.run !== run) {
      memory.values = {};
      memory.told.clear();
    }
    memory.run = run || undefined;
  }

  /**
   * How the run that is over went, for an agent that was away. What the page said of it is left out
   * for anyone but the user it was for.
   */
  #outcome(): CallResult {
    const { pacer, call } = this;
    const { isCheck, name } = call;
    this.#follow(pacer.run);
    const { results, report, ...result } = this.#finished(pacer.run!.snapshot());
    // Without this, an agent asked for a second booking takes the first one's outcome for it.
    if (!isCheck) {
      result.message =
        `This call did nothing: this is how the run before it ended. Call ${name} again to start a new one. ${result.message ?? ''}`.trim();
    }
    const keep = this.call.context.keep();
    delete keep.owed;
    keep.told = location.href;
    return this.call.memory.others === pacer.run
      ? result
      : { ...result, ...(results && { results }), ...(report && { report }) };
  }

  /** Only the user answers a confirmation, on the page. */
  #atConfirm(step: string): CallResult {
    const at = `The run is waiting for confirmation on the page, at "${step}".`;
    const lost = this.#lost();
    if (!lost) return this.#wait(`${at} Tell the user.`);
    // Asking for the confirmation now would send the user to an empty form.
    return this.#result({
      status: 'waiting_for_confirmation',
      message: `${at} But the page has lost what was filled in at ${lost}, so do not ask the user to confirm yet. Call ${this.call.name} again with the same values first.`,
    });
  }

  /**
   * The fields that calls filled in and that are empty now, as after a page load. One the user
   * changed is left out: they may have emptied it.
   */
  #lost(): string {
    const { machine, context } = this.call;
    const performed = this.pacer.active()?.context.performed ?? [];
    return [...new Set(performed)]
      .filter((step) => {
        const state = machine.states[step] as StepState;
        if (state.kind === 'click' || context.keep().changed?.includes(step)) return false;
        const mark = markOf(state);
        return isShown(mark) && !hasValue(find(mark)!, mark);
      })
      .map((step) => `"${step}"`)
      .join(', ');
  }

  #wait(message: string): CallResult {
    return this.#result({
      status: 'waiting_for_confirmation',
      message: `${message} When they write again, call ${statusToolName(this.call.name!)} first.`,
    });
  }

  /** Follows the steps this call leaves out: an optional value not given, a confirmation turned off. */
  #nextToDo(from: string, args: Args): string {
    const { machine, context } = this.call;
    for (let step = from; ;) {
      const state = machine.states[step]!;
      if (state.type !== 'step') return step;
      const isLeftOut = state.kind !== 'read' && state.optional && args[step] === undefined;
      // The page is asked for a variable first, also for a value the run can do without.
      const isSkipped =
        state.kind === 'confirm'
          ? !context.confirmRequired(step).value
          : isLeftOut && (state.variable === undefined || this.#skipped.has(step));
      if (!isSkipped) return step;
      step = state.on?.approve ?? state.on?.done ?? GOAL_STATE;
    }
  }

  /**
   * Asks the page for a step's variable, and again for each one that calls have filled in: all at
   * the same moment, so the answers are about the same user. An answer that takes too long, or
   * fails, is `undefined`, and nothing looks at it once it comes.
   */
  async #ask(step?: string): Promise<Answers> {
    const { machine, memory, context, limits, signal } = this.call;
    const over = AbortSignal.any([signal, AbortSignal.timeout(limits.start)]);
    const late = new Promise<undefined>((resolve) => {
      over.addEventListener('abort', () => resolve(undefined));
    });
    const steps = [...new Set([...memory.filled.keys(), ...(step === undefined ? [] : [step])])];
    const answers = await Promise.all(
      steps.map(async (each) => {
        const { variable } = machine.states[each] as StepState;
        return [each, await Promise.race([context.variable(variable!), late])] as const;
      }),
    );
    if (signal.aborted) throw new Cancelled();
    return new Map(answers);
  }

  /** Whether the page now gives something else than what was filled in. */
  #hasChanged(answers: Answers): boolean {
    return [...this.call.memory.filled].some(([step, { given }]) => {
      const answer = answers.get(step);
      return answer !== undefined && print(answer.value) !== given;
    });
  }

  /**
   * Empties the fields that still show what a variable or the agent put there, and ends the run.
   * What the user typed stays: clearing that is the site's own, as it is without StepHook.
   */
  #takeBack(): void {
    const { machine, memory, context } = this.call;
    for (const [step, { shown }] of memory.filled) memory.typed.set(step, shown);
    for (const [step, shown] of memory.typed) {
      const field = find(markOf(machine.states[step] as StepState));
      if (field && textIn(field) && print(textIn(field)) === shown) {
        context.act(() => fill(field, ''));
      }
    }
    memory.filled.clear();
    memory.typed.clear();
    context.abandon();
  }

  /**
   * What the page itself has for a step with a variable: a value to fill in, or none, and what to
   * tell of it. Text that is in the field already comes first, since the user may have typed it.
   */
  #own(step: string, { value: given }: { value?: unknown } = {}): Own {
    const { machine } = this.call;
    const state = machine.states[step] as StepState;
    if (this.#refused.has(step)) return { outcome: 'refused' };
    const value = given === null || given === '' ? undefined : given;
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

  /** The same, asking the page when the field is empty. Ends the call if the user has changed. */
  async #lookUp(step: string): Promise<Own | CallResult> {
    const own = this.#own(step);
    if (own.outcome !== 'not_set') return own;
    const answers = await this.#ask(step);
    if (this.#hasChanged(answers)) {
      this.#takeBack();
      return this.#failed('unexpected', userChanged, step);
    }
    // The user may have typed meanwhile. With no word on the fields before, this one could be
    // another user's.
    return this.#own(step, [...answers.values()].every(Boolean) ? answers.get(step) : {});
  }

  /** Keeps a print of what a variable put in a field, to tell later whether the user changed. */
  #remember(step: string, value: unknown): void {
    const field = find(markOf(this.call.machine.states[step] as StepState));
    const shown = print(field && textIn(field));
    this.call.memory.filled.set(step, { given: print(value), shown });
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
    this.call.memory.left = step;
    return this.#wait(`The user ${what} "${step}" on the page. Tell them.`);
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
   * site refused. What the user changed since stands unless the call replaces it, and so does a
   * field on a page the run has left: the agent is told.
   */
  async #revise(earlier: string[], args: Args): Promise<CallResult | undefined> {
    const { machine, memory, limits, schema, context, atConfirm } = this.call;
    let empty: string | undefined;
    for (const step of earlier) {
      const value = args[step];
      const state = machine.states[step] as StepState;
      const isChanged = context.keep().changed?.includes(step);
      if (value === undefined && state.variable !== undefined && !isChanged) {
        const stopped = await this.#refill(step);
        if (stopped) return stopped;
      }
      if (state.marker === undefined) continue;
      const mark = markOf(state);
      const field = find(mark);
      // What the user put in is gone, such as after a page load: only they know what it was.
      if (isChanged && !state.optional && (field as HTMLInputElement | undefined)?.value === '') {
        empty ??= step;
      }
      if (value === undefined) continue;
      const isKnown = Object.hasOwn(memory.values, step);
      const isRepeat = isKnown && String(memory.values[step]) === String(value);
      const isReplaced = this.#replace.includes(step);
      if (!isShown(mark)) {
        if (isChanged ? !isReplaced : isRepeat) continue;
        // A call answered it on a page before this one. What it held is not kept, so it stands.
        if (!isKnown && !isChanged && this.pacer.active()?.context.performed?.includes(step))
          continue;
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
      if (holds(field!, value, groupOf(state))) {
        memory.values[step] = value;
        this.#setChanged(step, false);
        continue;
      }
      // What the user put there gives way only to a call that says so. A date picker can set its
      // field with no event, so other text than the call left counts as theirs too.
      if (!isReplaced && (isChanged || (isRepeat && textIn(field!)))) {
        this.#setChanged(step, true);
        continue;
      }
      const blocked = await this.#usable(step, limits.ready);
      if (blocked) return this.#failed(blocked.kind, blocked.message, step);
      const refused = this.#act(step, value);
      if (refused) return refused;
      // Another field may load its options from this one.
      await this.pacer.until(100, Infinity, () => false);
    }
    if (empty !== undefined && atConfirm === 'return' && context.keep().changed?.includes(empty)) {
      return this.#leave(empty, 'fills in');
    }
    return undefined;
  }

  /** Fills a variable in again where the page was loaded anew and its form came back empty. */
  async #refill(step: string): Promise<CallResult | undefined> {
    const { machine, memory, limits, atConfirm } = this.call;
    const state = machine.states[step] as StepState;
    const mark = markOf(state);
    const isLost = () =>
      !memory.filled.has(step) &&
      isShown(mark) &&
      this.pacer.active()?.context.performed?.includes(step);
    if (!isLost()) return undefined;
    const own = await this.#lookUp(step);
    if ('status' in own) return own;
    if (!isLost() || own.outcome === 'not_needed') return undefined;
    if (own.value === undefined) {
      this.#tell(step, own.outcome);
      // Whether the user has chosen an option can't be told from the page's own first one.
      const isUsers = state.kind === 'fill' && !state.optional && !state.override;
      return isUsers && atConfirm === 'return' ? this.#leave(step, 'fills in') : undefined;
    }
    const blocked = await this.#usable(step, limits.ready);
    if (blocked) return this.#failed(blocked.kind, blocked.message, step);
    const refused = this.#act(step, own.value, true);
    if (refused?.status === 'rejected') this.#tell(step, 'refused');
    else if (refused) return refused;
    else {
      this.#remember(step, own.value);
      // It was told on the page before. What the site says of the value is still not for the agent.
      memory.told.set(step, 'used');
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
        else if (kind === 'choose') choose(element, value, groupOf(state));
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
      memory.typed.set(step, print(textIn(element)));
      this.#setChanged(step, false);
      // Another value took the place of the page's own.
      if (memory.told.has(step)) memory.told.set(step, 'not_needed');
    }
    return undefined;
  }

  /** Notes whether the field holds something else than the agent gave, by the user's hand. */
  #setChanged(step: string, isChanged: boolean): void {
    const keep = this.call.context.keep();
    const others = (keep.changed ?? []).filter((each) => each !== step);
    keep.changed = isChanged ? [...others, step] : others;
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

  /** Adds the run, what it has read so far, and which arguments the user changed: never to what. */
  #result(result: CallResult): CallResult {
    const { schema, context } = this.call;
    // After a failure the agent may try again. After anything else it is told how the run ends.
    if (this.pacer.active() && result.status !== 'failed') context.keep().owed = true;
    const changed = Object.keys(schema.properties).filter((step) =>
      context.keep().changed?.includes(step),
    );
    const names = changed.map((step) => `"${step}"`).join(', ');
    const note = `The user changed ${names} on the page, so the value you gave no longer counts. Ask them for theirs if you need it. Only if they ask you to change it, call again with your value and name it in "replace".`;
    const { results = {}, report } = this.call.memory.run?.snapshot().context ?? {};
    const runId = this.#runId();
    return {
      ...result,
      ...(names && {
        message: result.message ? `${result.message} ${note}` : note,
        changedByUser: changed,
      }),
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
    const { machine, schema, memory, atConfirm } = this.call;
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
    if (users !== undefined && atConfirm === 'return') {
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
