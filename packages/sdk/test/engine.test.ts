import {
  compileJourney,
  defaultMaxGaps,
  defaultTimeouts,
  defineJourney,
  runGoals,
  runPaths,
  stepErrorKinds,
  type JourneyData,
  type JsonSchema,
  type FatalStepErrorKind,
  type MachineDefinition,
  type StepEvent,
  type StepState,
} from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMachine, type Run } from '../src/engine';
import { buyPolicy, getQuote, quoteForm, scenarios } from './sequences';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const play = (run: Run, events: StepEvent[]) => {
  for (const event of events) run.send(event);
  return run.snapshot();
};

const start = (journey = getQuote, report = vi.fn()) =>
  createMachine(compileJourney(journey), { report });

/** A journey of one step, then whatever `steps` adds. */
const small = (steps: JourneyData['steps']) => defineJourney({ ...getQuote, steps });

describe('a run', () => {
  it('starts at the first step', () => {
    expect(start().snapshot()).toMatchObject({
      value: 'quote-zip',
      status: 'active',
      context: { goal: 'unknown', results: {} },
    });
  });

  it.each(scenarios)('ends $name as $value and $goal', ({ journey, events, value, goal }) => {
    expect(play(start(journey), events)).toMatchObject({
      value,
      status: 'done',
      context: { goal },
    });
  });

  it('is covered for every path and every goal value', () => {
    expect(new Set(scenarios.map(({ value }) => value))).toEqual(new Set(runPaths));
    expect(new Set(scenarios.map(({ goal }) => goal))).toEqual(new Set(runGoals));
  });
});

describe('every exit', () => {
  it('done: moves to the next step, and after the last to the goal', () => {
    const run = start();
    run.send({ type: 'done', step: 'quote-zip' });
    expect(run.snapshot().value).toBe('quote-start');
    expect(play(start(small([{ click: 'only' }])), [{ type: 'done' }]).value).toBe('goal');
  });

  it('goal met after the last step: completed and met, keeping the reported fields', () => {
    const run = start(small([{ click: 'only' }]));
    run.send({ type: 'done' });
    expect(run.snapshot()).toMatchObject({ value: 'goal', status: 'active' });
    run.send({ type: 'goal.met', report: { plan: 'standard' } });
    expect(run.snapshot()).toMatchObject({
      value: 'completed',
      status: 'done',
      context: { goal: 'met', report: { plan: 'standard' } },
    });
    expect(run.snapshot().context).not.toHaveProperty('step');
  });

  it('goal failed after the last step: completed and not_met', () => {
    expect(
      play(start(small([{ click: 'only' }])), [{ type: 'done' }, { type: 'goal.failed' }]),
    ).toMatchObject({ value: 'completed', status: 'done', context: { goal: 'not_met' } });
  });

  it('goal never seen after the last step: completed and unknown when its time runs out', () => {
    const run = start(small([{ click: 'only' }]));
    run.send({ type: 'done' });
    vi.advanceTimersByTime(defaultTimeouts.goal - 1);
    expect(run.snapshot().status).toBe('active');
    vi.advanceTimersByTime(1);
    expect(run.snapshot()).toMatchObject({
      value: 'completed',
      status: 'done',
      context: { goal: 'unknown' },
    });
  });

  it('visit ended after the last step: the path is still completed', () => {
    expect(
      play(start(small([{ click: 'only' }])), [{ type: 'done' }, { type: 'abandon' }]),
    ).toMatchObject({ value: 'completed', context: { goal: 'unknown' } });
  });

  const fatal = stepErrorKinds.filter((kind): kind is FatalStepErrorKind => kind !== 'rejected');

  it.each(fatal)('%s: failed, with the kind, the step and its marker', (kind) => {
    const run = start();
    play(run, quoteForm.slice(0, 5));
    run.send({ type: 'error', step: 'vehicle-next', kind });
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      status: 'done',
      context: { step: 'vehicle-next', error: { kind, marker: 'quote-next' } },
    });
  });

  it('timeout: failed, at the step that waited', () => {
    const run = start();
    vi.advanceTimersByTime(defaultTimeouts.step - 1);
    expect(run.snapshot().value).toBe('quote-zip');
    vi.advanceTimersByTime(1);
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      context: { step: 'quote-zip', error: { kind: 'timeout', marker: 'quote-zip' } },
    });
  });

  it("timeout: a step's own timeout, restarted by each step", () => {
    const run = start();
    play(run, quoteForm.slice(0, 4));
    expect(run.snapshot().value).toBe('vehicle-model');
    vi.advanceTimersByTime(5000);
    expect(run.snapshot()).toMatchObject({ value: 'failed', context: { step: 'vehicle-model' } });
  });

  describe('rejected', () => {
    const refuse = (message: string): StepEvent => ({
      type: 'error',
      step: 'quote-zip',
      kind: 'rejected',
      message,
    });

    it("stays at the step with the site's message, and a later valid change completes it", () => {
      const run = start();
      const seen: [string, string | undefined][] = [];
      run.subscribe(({ value, context }) => seen.push([value, context.rejected?.message]));
      play(run, [refuse('Enter 5 digits.'), refuse('We do not cover 99999.'), quoteForm[0]!]);
      expect(seen).toEqual([
        ['quote-zip', 'Enter 5 digits.'],
        ['quote-zip', 'We do not cover 99999.'],
        ['quote-start', undefined],
      ]);
      expect(run.snapshot()).toMatchObject({ status: 'active' });
      expect(run.snapshot().context).toEqual({ goal: 'unknown', results: {} });
    });

    it("starts the step's time again", () => {
      const run = start();
      vi.advanceTimersByTime(defaultTimeouts.step - 1);
      run.send(refuse('Enter 5 digits.'));
      vi.advanceTimersByTime(defaultTimeouts.step - 1);
      expect(run.snapshot().value).toBe('quote-zip');
      vi.advanceTimersByTime(1);
      expect(run.snapshot().context.error).toEqual({ kind: 'timeout', marker: 'quote-zip' });
    });

    it.each<[string, (run: Run) => void]>([
      ['the step times out', () => vi.advanceTimersByTime(defaultTimeouts.step)],
      ['the step fails', (run) => run.send({ type: 'error', kind: 'not_found' })],
      ['the visit ends', (run) => run.send({ type: 'abandon' })],
    ])("drops the site's message when %s", (_, end) => {
      const run = start();
      run.send(refuse('ada@example.com is taken.'));
      end(run);
      expect(run.snapshot().status).toBe('done');
      expect(JSON.stringify(run.snapshot())).not.toContain('ada@example.com');
    });
  });

  it('visit ended: abandoned', () => {
    expect(play(start(), [quoteForm[0]!, { type: 'abandon' }])).toMatchObject({
      value: 'abandoned',
      context: { step: 'quote-start' },
    });
  });

  it('confirm yes: on to the next step', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'checkout-confirm-accurate' });
    run.send({ type: 'approve' });
    expect(run.snapshot().value).toBe('checkout-read-documents');
  });

  it('confirm no: declined', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'checkout-confirm-accurate' });
    run.send({ type: 'decline' });
    expect(run.snapshot()).toMatchObject({
      value: 'declined',
      context: { step: 'checkout-confirm-accurate' },
    });
  });

  it('confirm: waits longer than a page step for the person', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'checkout-confirm-accurate', enteredAt: Date.now() });
    vi.advanceTimersByTime(defaultTimeouts.step);
    expect(run.snapshot().value).toBe('checkout-confirm-accurate');
    vi.advanceTimersByTime(defaultTimeouts.confirm - defaultTimeouts.step);
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      context: { error: { kind: 'timeout', marker: 'checkout-confirm-accurate' } },
    });
  });

  describe('the goal', () => {
    const journey = small([
      { fill: 'zip', schema: { type: 'string' } },
      { click: 'send' },
      { confirm: 'sure' },
    ]);

    it('never ends a run early: met at a step is recorded, and the run goes on', () => {
      const run = start(journey);
      const seen = vi.fn();
      run.subscribe(seen);
      run.send({ type: 'goal.met', report: { id: 7 } });
      expect(run.snapshot()).toMatchObject({
        value: 'zip',
        status: 'active',
        context: { goal: 'met', report: { id: 7 } },
      });
      // The run entered no state.
      expect(seen).not.toHaveBeenCalled();
    });

    it('ends the run as soon as the path is completed, when it was met on the way', () => {
      const run = start(journey);
      play(run, [{ type: 'done' }, { type: 'goal.met' }, { type: 'done' }]);
      expect(run.snapshot()).toMatchObject({ value: 'sure', status: 'active' });
      run.send({ type: 'approve' });
      expect(run.snapshot()).toMatchObject({
        value: 'completed',
        status: 'done',
        context: { goal: 'met' },
      });
    });

    it('leaves a run active when it is met while a required confirm is unanswered', () => {
      const run = start(journey);
      play(run, [{ type: 'done' }, { type: 'done' }, { type: 'goal.met' }]);
      expect(run.snapshot()).toMatchObject({ value: 'sure', status: 'active' });
      // Never answered: the visit ends.
      run.send({ type: 'abandon' });
      expect(run.snapshot()).toMatchObject({
        value: 'abandoned',
        status: 'done',
        context: { goal: 'met', step: 'sure' },
      });
    });

    it('lets the path go on after a failed request, so a corrected one can still meet it', () => {
      const run = start(small([{ fill: 'zip', schema: { type: 'string' } }, { click: 'send' }]));
      run.send({ type: 'done' });
      // The site answers 422, and shows what it refuses.
      run.send({ type: 'goal.failed' });
      expect(run.snapshot()).toMatchObject({
        value: 'send',
        status: 'active',
        context: { goal: 'not_met' },
      });
      run.send({ type: 'error', kind: 'rejected', message: 'Enter 5 digits.' });
      expect(run.snapshot()).toMatchObject({ value: 'send', status: 'active' });
      // Sent again, corrected: 201.
      run.send({ type: 'goal.met' });
      run.send({ type: 'done' });
      expect(run.snapshot()).toMatchObject({
        value: 'completed',
        status: 'done',
        context: { goal: 'met' },
      });
      expect(run.snapshot().context).not.toHaveProperty('rejected');
    });

    it('stays met when a later request fails', () => {
      const run = start(journey);
      play(run, [{ type: 'goal.met' }, { type: 'goal.failed' }]);
      expect(run.snapshot().context.goal).toBe('met');
    });

    it("keeps the site's message for the step while the goal is only recorded", () => {
      const run = start(journey);
      run.send({ type: 'error', kind: 'rejected', message: 'Enter 5 digits.' });
      run.send({ type: 'goal.failed' });
      expect(run.snapshot().context).toMatchObject({
        goal: 'not_met',
        rejected: { message: 'Enter 5 digits.' },
      });
    });

    it('is not recorded once the run is over', () => {
      const run = start(journey);
      play(run, [{ type: 'abandon' }, { type: 'goal.met' }]);
      expect(run.snapshot()).toMatchObject({ value: 'abandoned', context: { goal: 'unknown' } });
    });
  });

  describe('branch', () => {
    const atBranch = () => {
      const run = start();
      play(run, quoteForm);
      return run;
    };

    it('takes the case whose marker appeared', () => {
      const run = atBranch();
      run.send({ type: 'seen', markers: ['quote-error'] });
      expect(run.snapshot().value).toBe('quote-error');
    });

    it('takes the first case in list order when both appear', () => {
      const run = atBranch();
      run.send({ type: 'seen', markers: ['quote-error', 'quote-total'] });
      expect(run.snapshot().value).toBe('quote-total');
    });

    it('keeps waiting for a marker no case names', () => {
      const run = atBranch();
      run.send({ type: 'seen', markers: ['cookie-banner'] });
      expect(run.snapshot().value).toBe('branch-quote-total');
    });

    it('goes past the branch when a case has no steps', () => {
      const run = start(
        small([
          { click: 'go' },
          { branch: [{ when: { marker: 'ok' }, steps: [] }] },
          { click: 'after' },
        ]),
      );
      play(run, [{ type: 'done' }, { type: 'seen', markers: ['ok'] }]);
      expect(run.snapshot().value).toBe('after');
    });
  });

  describe('read', () => {
    const reading = (schema?: JsonSchema) =>
      start(small([{ click: 'go' }, schema ? { read: 'total', schema } : { read: 'total' }]));

    it('keeps the value, coerced by its schema, and moves on', () => {
      const run = reading({ type: 'number' });
      play(run, [{ type: 'done' }, { type: 'done', value: ' 82.10 ' }]);
      expect(run.snapshot()).toMatchObject({
        value: 'goal',
        context: { results: { total: 82.1 } },
      });
    });

    it('keeps a string without a schema', () => {
      const run = reading();
      play(run, [{ type: 'done' }, { type: 'done', value: '$82.10' }]);
      expect(run.snapshot().context.results).toEqual({ total: '$82.10' });
    });

    it('moves on without a value when no agent is waiting for one', () => {
      const run = reading({ type: 'number' });
      play(run, [{ type: 'done' }, { type: 'done' }]);
      expect(run.snapshot()).toMatchObject({ value: 'goal', context: { results: {} } });
    });

    it('fails as unexpected when the value does not fit its schema', () => {
      const run = reading({ type: 'number' });
      play(run, [{ type: 'done' }, { type: 'done', value: '$82.10' }]);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', error: { kind: 'unexpected', marker: 'total' }, results: {} },
      });
    });

    it('passes over an optional read whose element never appears', () => {
      const run = start(
        small([{ click: 'go' }, { read: 'note', optional: true }, { click: 'next' }]),
      );
      run.send({ type: 'done' });
      vi.advanceTimersByTime(defaultTimeouts.step);
      expect(run.snapshot()).toMatchObject({
        value: 'next',
        status: 'active',
        context: { results: {} },
      });
      expect(run.snapshot().context).not.toHaveProperty('error');
    });

    it('still fails a read the journey needs when its element never appears', () => {
      const run = reading();
      run.send({ type: 'done' });
      vi.advanceTimersByTime(defaultTimeouts.step);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', error: { kind: 'timeout' } },
      });
    });

    it('fails when the element is hidden', () => {
      const run = reading();
      play(run, [{ type: 'done' }, { type: 'error', kind: 'not_operable' }]);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', error: { kind: 'not_operable', marker: 'total' } },
      });
    });

    it('times out when the element never shows', () => {
      const run = reading();
      run.send({ type: 'done' });
      vi.advanceTimersByTime(defaultTimeouts.step);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', error: { kind: 'timeout' } },
      });
    });
  });
});

describe('the gap', () => {
  const HOUR = 3_600_000;
  const text = { type: 'string' } as const;
  /** Steps whose own timeouts never run out, as when the observer holds them for a person. */
  const patient = (steps: Parameters<typeof small>[0]) =>
    start(small(steps.map((step) => ({ timeout: HOUR, ...step })) as never));
  const stale = (step: string) => ({
    value: 'abandoned',
    status: 'done',
    context: { reason: 'stale', step },
  });

  it.each([
    ['fill', { fill: 'a', schema: text }, 120_000],
    ['choose', { choose: 'a', schema: text }, 120_000],
    ['click', { click: 'a' }, 120_000],
    ['confirm', { confirm: 'a' }, 300_000],
    ['waitFor', { waitFor: 'a' }, 600_000],
  ] as const)('of a %s ends the run as stale after its default', (_, step, gap) => {
    expect(defaultMaxGaps[_]).toBe(gap);
    const run = patient([step]);
    vi.advanceTimersByTime(gap - 1);
    expect(run.snapshot().status).toBe('active');
    vi.advanceTimersByTime(1);
    expect(run.snapshot()).toMatchObject(stale('a'));
  });

  it("is the step's own when it has one", () => {
    const run = patient([{ click: 'a', maxGap: 5000 }, { click: 'b' }]);
    vi.advanceTimersByTime(4999);
    run.send({ type: 'done', step: 'a' });
    // The next step has the default of its kind again.
    vi.advanceTimersByTime(5000);
    expect(run.snapshot()).toMatchObject({ value: 'b', status: 'active' });
    vi.advanceTimersByTime(115_000);
    expect(run.snapshot()).toMatchObject(stale('b'));
  });

  it('carries through a read and a branch, which have none of their own', () => {
    const run = patient([
      { click: 'a', maxGap: 5000 },
      { read: 'b' },
      { id: 'c', branch: [{ when: { marker: 'd' }, steps: [{ click: 'e' }] }] },
    ]);
    run.send({ type: 'done', step: 'a' });
    expect(run.snapshot()).toMatchObject({ value: 'b', gap: 5000 });
    vi.advanceTimersByTime(4000);
    run.send({ type: 'done', step: 'b' });
    expect(run.snapshot()).toMatchObject({ value: 'c', gap: 5000 });
    vi.advanceTimersByTime(4999);
    expect(run.snapshot().status).toBe('active');
    vi.advanceTimersByTime(1);
    expect(run.snapshot()).toMatchObject(stale('c'));
  });

  it('has no clock at a first step that only looks', () => {
    const run = patient([{ read: 'a' }, { click: 'b' }]);
    vi.advanceTimersByTime(HOUR - 1);
    expect(run.snapshot()).toMatchObject({ value: 'a', status: 'active' });
  });

  it('starts again with anything that happens, part of the journey or not', () => {
    const run = patient([{ click: 'a' }]);
    const changed = vi.fn();
    run.subscribe(changed);
    vi.advanceTimersByTime(100_000);
    run.send({ type: 'activity' });
    vi.advanceTimersByTime(100_000);
    expect(run.snapshot()).toMatchObject({ value: 'a', status: 'active' });
    // It moved nothing, so nobody is told.
    expect(changed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20_000);
    expect(run.snapshot()).toMatchObject(stale('a'));
  });

  it('counts an event for another step as off the path, and as a sign of life', () => {
    const run = patient([{ click: 'a' }, { click: 'b' }]);
    vi.advanceTimersByTime(100_000);
    run.send({ type: 'done', step: 'b' });
    expect(run.snapshot()).toMatchObject({ value: 'a', context: { offPath: 1 } });
    vi.advanceTimersByTime(100_000);
    expect(run.snapshot().status).toBe('active');
    vi.advanceTimersByTime(20_000);
    expect(run.snapshot()).toMatchObject(stale('a'));
  });

  it('keeps the goal a stale run had, and no later event brings the run back', () => {
    const run = patient([{ click: 'a' }, { click: 'b' }]);
    run.send({ type: 'goal.met' });
    vi.advanceTimersByTime(120_000);
    expect(run.snapshot()).toMatchObject({ ...stale('a'), context: { goal: 'met' } });
    const ended = run.snapshot();
    play(run, [{ type: 'done', step: 'a' }, { type: 'activity' }, { type: 'done', step: 'b' }]);
    expect(run.snapshot()).toEqual(ended);
  });

  it('does not run past the last step, where only the goal is waited for', () => {
    const run = patient([{ click: 'a', maxGap: 1000 }]);
    run.send({ type: 'done', step: 'a' });
    vi.advanceTimersByTime(defaultTimeouts.goal);
    expect(run.snapshot()).toMatchObject({ value: 'completed', context: { goal: 'unknown' } });
    expect(run.snapshot().context).not.toHaveProperty('reason');
  });

  it('resumes from a snapshot with the time it had left', () => {
    const journey = small([{ click: 'a', timeout: HOUR }]);
    const first = start(journey);
    vi.advanceTimersByTime(100_000);
    const saved = first.snapshot();
    first.stop();
    vi.advanceTimersByTime(10_000);
    const second = createMachine(compileJourney(journey), { snapshot: saved });
    vi.advanceTimersByTime(9_999);
    expect(second.snapshot().status).toBe('active');
    vi.advanceTimersByTime(1);
    expect(second.snapshot()).toMatchObject(stale('a'));
  });
});

describe('events', () => {
  it('ignores an event for a step the run is not at', () => {
    const run = start();
    run.send({ type: 'done', step: 'quote-start' });
    run.send({ type: 'error', step: 'driver-dob', kind: 'not_found' });
    expect(run.snapshot().value).toBe('quote-zip');
  });

  it('ignores an event the step has no exit for', () => {
    const run = start();
    run.send({ type: 'approve' });
    expect(run.snapshot().value).toBe('quote-zip');
  });

  it('ignores everything once the run is done', () => {
    const run = start();
    run.send({ type: 'abandon' });
    run.send({ type: 'goal.met' });
    expect(run.snapshot().value).toBe('abandoned');
  });

  it('tells subscribers each change of state, until they unsubscribe', () => {
    const run = start();
    const seen: string[] = [];
    const off = run.subscribe(({ value }) => seen.push(value));
    play(run, quoteForm.slice(0, 2));
    off();
    play(run, quoteForm.slice(2, 3));
    expect(seen).toEqual(['quote-start', 'vehicle-year']);
  });

  it('hands subscribers a copy they cannot change the run through', () => {
    const run = start();
    run.subscribe((snapshot) => {
      snapshot.context.results.forged = true;
    });
    run.send({ type: 'done' });
    expect(run.snapshot().context.results).toEqual({});
  });

  it('stops: no timer, no further events', () => {
    const run = start();
    run.stop();
    vi.advanceTimersByTime(defaultTimeouts.step);
    run.send({ type: 'done' });
    expect(run.snapshot()).toMatchObject({ value: 'quote-zip', status: 'stopped' });
  });
});

describe('snapshot and restore', () => {
  it('continues a run, its timer with the time it had left', () => {
    const first = start();
    play(first, quoteForm.slice(0, 2));
    vi.advanceTimersByTime(20_000);
    const saved = first.snapshot();
    first.stop();

    const second = createMachine(compileJourney(getQuote), { snapshot: saved });
    expect(second.snapshot()).toEqual(saved);
    vi.advanceTimersByTime(defaultTimeouts.step - 20_000 - 1);
    expect(second.snapshot().value).toBe('vehicle-year');
    vi.advanceTimersByTime(1);
    expect(second.snapshot().value).toBe('failed');
  });

  it('refuses a snapshot of another version of the journey', () => {
    const saved = { ...start().snapshot(), value: 'quote-start' };
    const changed = defineJourney({ ...getQuote, title: 'Get a quote' });
    const run = createMachine(compileJourney(changed), { snapshot: saved });
    expect(run.snapshot().value).toBe('quote-zip');
    expect(run.restore(saved)).toBe(false);
  });

  it('refuses a snapshot from another version of the machine format', () => {
    const run = start();
    expect(run.restore({ ...run.snapshot(), format: 'stephook.machine/v9' })).toBe(false);
  });

  it('refuses a snapshot naming a state the machine lacks', () => {
    const run = start();
    expect(run.restore({ ...run.snapshot(), value: 'nowhere' })).toBe(false);
    expect(run.snapshot().value).toBe('quote-zip');
  });
});

describe('never breaking the page', () => {
  /** A machine with a transition to a state it lacks: an error inside the interpreter. */
  const broken = (): MachineDefinition => {
    const machine = compileJourney(getQuote);
    (machine.states['quote-zip'] as StepState).on = { done: 'nowhere' };
    return machine;
  };

  it('reports an error inside the interpreter once, and ends the run as failed', () => {
    const report = vi.fn();
    const run = createMachine(broken(), { report });
    const listener = vi.fn();
    run.subscribe(listener);

    expect(() => run.send({ type: 'done' })).not.toThrow();
    expect(() => run.send({ type: 'done' })).not.toThrow();

    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toBeInstanceOf(Error);
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      status: 'done',
      context: { step: 'quote-zip', error: { kind: 'unexpected' } },
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reports an error in a timer the same way', () => {
    const machine = compileJourney(getQuote);
    const first = machine.states['quote-zip'] as StepState;
    first.timeout = 10;
    first.errors.timeout = 'nowhere';
    const report = vi.fn();
    const run = createMachine(machine, { report });
    expect(() => vi.advanceTimersByTime(10)).not.toThrow();
    expect(report).toHaveBeenCalledTimes(1);
    expect(run.snapshot().value).toBe('failed');
  });

  it("reports a subscriber's error, tells the other subscribers and carries on", () => {
    const report = vi.fn();
    const run = start(getQuote, report);
    const other = vi.fn();
    run.subscribe(() => {
      throw new Error('analytics is down');
    });
    run.subscribe(other);
    expect(() => run.send({ type: 'done' })).not.toThrow();
    expect(report).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledTimes(1);
    expect(run.snapshot()).toMatchObject({ value: 'quote-start', status: 'active' });
  });

  it('does not throw when the reporter throws too', () => {
    const run = createMachine(broken(), {
      report: () => {
        throw new Error('no reporter');
      },
    });
    expect(() => run.send({ type: 'done' })).not.toThrow();
    expect(run.snapshot().value).toBe('failed');
  });

  it('does not throw for a machine with no initial state', () => {
    const report = vi.fn();
    const run = createMachine({ ...compileJourney(getQuote), initial: 'nowhere' }, { report });
    expect(report).toHaveBeenCalledTimes(1);
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      context: { error: { kind: 'unexpected' } },
    });
  });

  it('does not run a machine in another version of the format', () => {
    const report = vi.fn();
    const machine = { ...compileJourney(getQuote), format: 'stephook.machine/v9' };
    const run = createMachine(machine as unknown as MachineDefinition, { report });
    expect(report).toHaveBeenCalledTimes(1);
    expect(run.snapshot()).toMatchObject({ value: 'failed', status: 'done' });
  });
});
