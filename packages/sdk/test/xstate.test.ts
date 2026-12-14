/**
 * The compiled machine is XState's format, so Stately's visualiser opens it. Here XState runs it
 * too, with the same guards and actions, and must end every scenario where our interpreter does.
 */
import {
  coerceRead,
  compileJourney,
  defaultTimeouts,
  type Action,
  type JsonSchema,
  type RunContext,
} from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assign, createActor, createMachine as createXStateMachine } from 'xstate';
import { createMachine } from '../src/engine';
import { getQuote, quoteForm, scenarios, type Target } from './sequences';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Params = NonNullable<Action['params']>;

function inXState(definition: ReturnType<typeof compileJourney>) {
  // XState types events and params loosely; these are the shapes `compileJourney` emits.
  const ev = (event: unknown) => event as Record<string, unknown>;
  const as = <T>(params: unknown) => params as T;
  const machine = createXStateMachine(
    definition as unknown as Parameters<typeof createXStateMachine>[0],
  ).provide({
    guards: {
      seen: ({ event }, params: unknown) =>
        event.type === 'seen' &&
        (ev(event).markers as string[]).includes(as<{ marker: string }>(params).marker),
      readable: ({ event }, params: unknown) =>
        ev(event).value === undefined ||
        coerceRead(ev(event).value, as<{ schema?: JsonSchema }>(params).schema).ok,
    },
    actions: {
      end: assign(({ event }, params: unknown) => {
        const { step, code = event.type === 'error' ? (ev(event).code as string) : undefined } =
          as<Params>(params);
        return code === undefined ? { step } : { step, code };
      }),
      result: assign(({ context, event }, params: unknown) => {
        const { step, schema } = as<Params>(params);
        const value = ev(event).value;
        const read = value === undefined ? undefined : coerceRead(value, schema);
        if (!read?.ok) return {};
        return { results: { ...(context as RunContext).results, [step]: read.value } };
      }),
      report: assign(({ event }) => {
        const report = ev(event).report as Record<string, unknown> | undefined;
        return report === undefined ? {} : { report };
      }),
    },
  });
  return createActor(machine).start();
}

describe('XState runs the compiled machine', () => {
  const cases = scenarios.flatMap((scenario) =>
    (['markup', 'webmcp'] as Target[]).map((target) => ({ ...scenario, target })),
  );

  it.each(cases)(
    '$name on $target: the same outcome and context',
    ({ journey, events, target }) => {
      const definition = compileJourney(journey);
      const ours = createMachine(definition);
      const theirs = inXState(definition);
      for (const event of events(target)) {
        ours.send(event);
        theirs.send(event);
      }
      const snapshot = theirs.getSnapshot();
      expect({
        value: snapshot.value,
        done: snapshot.status === 'done',
        context: snapshot.context,
      }).toEqual({
        value: ours.snapshot().value,
        done: ours.snapshot().status === 'done',
        context: ours.snapshot().context,
      });
    },
  );

  it('times out where ours does', () => {
    const definition = compileJourney(getQuote);
    const ours = createMachine(definition);
    const theirs = inXState(definition);
    for (const event of quoteForm.slice(0, 2)) {
      ours.send(event);
      theirs.send(event);
    }
    vi.advanceTimersByTime(defaultTimeouts.step);
    expect(theirs.getSnapshot().value).toBe('abandoned');
    expect(theirs.getSnapshot().context).toEqual(ours.snapshot().context);
  });
});
