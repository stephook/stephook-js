import {
  compileJourney,
  defaultTimeouts,
  defineJourney,
  type JsonSchema,
  type MachineDefinition,
  type StepEvent,
} from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMachine, ENGINE_ERROR, type Run } from '../src/engine';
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
const small = (steps: Parameters<typeof defineJourney>[0]['steps']) =>
  defineJourney({ ...getQuote, steps });

describe('a run', () => {
  it('starts at the first step', () => {
    expect(start().snapshot()).toMatchObject({
      value: 'quote-zip',
      status: 'active',
      context: { results: {} },
    });
  });

  it.each(scenarios)('ends $name as $value', ({ journey, events, value }) => {
    expect(play(start(journey), events('webmcp'))).toMatchObject({ value, status: 'done' });
  });
});

describe('every exit', () => {
  it('done: moves to the next step, and after the last to the goal', () => {
    const run = start();
    run.send({ type: 'done', step: 'quote-zip' });
    expect(run.snapshot().value).toBe('quote-start');
    expect(play(start(small([{ click: 'only' }])), [{ type: 'done' }]).value).toBe('goal');
  });

  it('goal met: succeeds, keeping the reported fields', () => {
    const run = start(small([{ click: 'only' }]));
    run.send({ type: 'done' });
    run.send({ type: 'goal.met', report: { plan: 'standard' } });
    expect(run.snapshot()).toMatchObject({
      value: 'succeeded',
      status: 'done',
      context: { report: { plan: 'standard' } },
    });
  });

  it('goal met: succeeds from any step, as a response can come before the last step is done', () => {
    expect(play(start(), [quoteForm[0]!, { type: 'goal.met' }]).value).toBe('succeeded');
  });

  it('goal failed: wrong_outcome', () => {
    expect(play(start(small([{ click: 'only' }])), [{ type: 'goal.failed' }]).value).toBe(
      'wrong_outcome',
    );
  });

  it('goal never met after the last step: wrong_outcome when its time runs out', () => {
    const run = start(small([{ click: 'only' }]));
    run.send({ type: 'done' });
    vi.advanceTimersByTime(defaultTimeouts.goal);
    expect(run.snapshot()).toMatchObject({ value: 'wrong_outcome', status: 'done' });
  });

  it('error: failed, with the step and its code', () => {
    const run = start();
    run.send({ type: 'error', step: 'quote-zip', code: 'not_visible' });
    expect(run.snapshot()).toMatchObject({
      value: 'failed',
      context: { step: 'quote-zip', code: 'not_visible' },
    });
  });

  it('timeout: abandoned, at the step that waited', () => {
    const run = start();
    vi.advanceTimersByTime(defaultTimeouts.step - 1);
    expect(run.snapshot().value).toBe('quote-zip');
    vi.advanceTimersByTime(1);
    expect(run.snapshot()).toMatchObject({
      value: 'abandoned',
      context: { step: 'quote-zip', code: 'timeout' },
    });
  });

  it("timeout: a step's own timeout, restarted by each step", () => {
    const run = start();
    play(run, quoteForm.slice(0, 4));
    expect(run.snapshot().value).toBe('vehicle-model');
    vi.advanceTimersByTime(5000);
    expect(run.snapshot()).toMatchObject({
      value: 'abandoned',
      context: { step: 'vehicle-model' },
    });
  });

  it('visit ended: abandoned', () => {
    expect(play(start(), [{ type: 'abandon' }]).value).toBe('abandoned');
  });

  it('confirm yes: on to the next step', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'buy-policy' });
    run.send({ type: 'approve' });
    expect(run.snapshot().value).toBe('card-details');
  });

  it('confirm no: person_declined', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'buy-policy' });
    run.send({ type: 'decline' });
    expect(run.snapshot()).toMatchObject({
      value: 'person_declined',
      context: { step: 'buy-policy' },
    });
  });

  it('confirm: waits longer than a page step for the person', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'buy-policy', enteredAt: Date.now() });
    vi.advanceTimersByTime(defaultTimeouts.step);
    expect(run.snapshot().value).toBe('buy-policy');
    vi.advanceTimersByTime(defaultTimeouts.confirm - defaultTimeouts.step);
    expect(run.snapshot().value).toBe('abandoned');
  });

  it('take-over: handed_over', () => {
    const run = start(buyPolicy);
    run.restore({ ...run.snapshot(), value: 'card-details' });
    run.send({ type: 'done' });
    expect(run.snapshot()).toMatchObject({
      value: 'handed_over',
      context: { step: 'card-details' },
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
      expect(run.snapshot().value).toBe('quote-failed');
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

    it('moves on without a value when the agent reads the page itself', () => {
      const run = reading({ type: 'number' });
      play(run, [{ type: 'done' }, { type: 'done' }]);
      expect(run.snapshot()).toMatchObject({ value: 'goal', context: { results: {} } });
    });

    it('fails when the value does not fit its schema', () => {
      const run = reading({ type: 'number' });
      play(run, [{ type: 'done' }, { type: 'done', value: '$82.10' }]);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', code: 'read_invalid', results: {} },
      });
    });

    it('fails when the element is hidden', () => {
      const run = reading();
      play(run, [{ type: 'done' }, { type: 'error', code: 'read_hidden' }]);
      expect(run.snapshot()).toMatchObject({
        value: 'failed',
        context: { step: 'total', code: 'read_hidden' },
      });
    });

    it('is abandoned when the element never shows', () => {
      const run = reading();
      run.send({ type: 'done' });
      vi.advanceTimersByTime(defaultTimeouts.step);
      expect(run.snapshot()).toMatchObject({ value: 'abandoned', context: { step: 'total' } });
    });
  });
});

describe('events', () => {
  it('ignores an event for a step the run is not at', () => {
    const run = start();
    run.send({ type: 'done', step: 'quote-start' });
    run.send({ type: 'error', step: 'driver-dob', code: 'not_visible' });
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
    expect(second.snapshot().value).toBe('abandoned');
  });

  it('refuses a snapshot of another version of the journey', () => {
    const saved = { ...start().snapshot(), value: 'quote-start' };
    const changed = defineJourney({ ...getQuote, description: 'Get a quote' });
    const run = createMachine(compileJourney(changed), { snapshot: saved });
    expect(run.snapshot().value).toBe('quote-zip');
    expect(run.restore(saved)).toBe(false);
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
    machine.states['quote-zip']!.on!.done = { target: 'nowhere' };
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
      context: { step: 'quote-zip', code: ENGINE_ERROR },
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reports an error in a timer the same way', () => {
    const machine = compileJourney(getQuote);
    machine.states['quote-zip']!.after = { 10: { target: 'nowhere' } };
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
    expect(run.snapshot()).toMatchObject({ value: 'failed', context: { code: ENGINE_ERROR } });
  });
});
