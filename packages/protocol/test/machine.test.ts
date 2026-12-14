import { describe, expect, it } from 'vitest';
import {
  coerceRead,
  compileJourney,
  defaultTimeouts,
  defineJourney,
  hashJourney,
  outcomes,
  toJourneyData,
  type JsonSchema,
} from '../src';
import { buyPolicy, demos, getQuote } from './fixtures';

describe('compileJourney', () => {
  // The file is what a reviewer pastes into Stately's visualiser (stately.ai/viz).
  it.each(demos)('compiles $id', async (demo) => {
    const machine = compileJourney(demo);
    await expect(`${JSON.stringify(machine, null, 2)}\n`).toMatchFileSnapshot(
      `./machines/${demo.id}.json`,
    );
  });

  it('keeps the step ids as state names, in document order, then the goal and outcomes', () => {
    expect(Object.keys(compileJourney(getQuote).states)).toEqual([
      'quote-zip',
      'quote-start',
      'vehicle-year',
      'vehicle-make',
      'vehicle-model',
      'vehicle-next',
      'driver-dob',
      'driver-license-years',
      'driver-next',
      'history-accidents',
      'history-violations',
      'history-next',
      'branch-quote-total',
      'quote-total',
      'quote-failed',
      'goal',
      ...outcomes,
    ]);
  });

  it('gives every step a done, an error and a timeout exit', () => {
    const { initial, states } = compileJourney(getQuote);
    expect(initial).toBe('quote-zip');
    expect(states['quote-zip']).toEqual({
      description: 'fill quote-zip',
      meta: { kind: 'fill', name: 'quote-zip' },
      on: {
        done: { target: 'quote-start' },
        error: { target: 'failed', actions: [{ type: 'end', params: { step: 'quote-zip' } }] },
      },
      after: {
        [defaultTimeouts.step]: {
          target: 'abandoned',
          actions: [{ type: 'end', params: { step: 'quote-zip', code: 'timeout' } }],
        },
      },
    });
    // A step's own timeout replaces the default.
    expect(Object.keys(states['vehicle-model']!.after!)).toEqual(['5000']);
  });

  it('turns a branch into guarded transitions, in list order, each case rejoining after', () => {
    const { states } = compileJourney(getQuote);
    expect(states['branch-quote-total']!.on!.seen).toEqual([
      { target: 'quote-total', guard: { type: 'seen', params: { marker: 'quote-total' } } },
      { target: 'quote-failed', guard: { type: 'seen', params: { marker: 'quote-error' } } },
    ]);
    expect(states['quote-total']!.on!.done).toEqual([
      {
        target: 'goal',
        guard: { type: 'readable', params: { schema: expect.any(Object) } },
        actions: [{ type: 'result', params: { step: 'quote-total', schema: expect.any(Object) } }],
      },
      {
        target: 'failed',
        actions: [{ type: 'end', params: { step: 'quote-total', code: 'read_invalid' } }],
      },
    ]);
    expect(states['quote-failed']!.on!.done).toMatchObject({ target: 'handed_over' });
  });

  it('leads an empty case straight to the step after the branch', () => {
    const { states } = compileJourney(
      defineJourney({
        ...getQuote,
        steps: [
          {
            branch: [
              { when: { marker: 'a' }, steps: [] },
              { when: { marker: 'b' }, steps: [] },
            ],
          },
          { click: 'next' },
        ],
      }),
    );
    expect(states['branch-a']!.on!.seen).toMatchObject([{ target: 'next' }, { target: 'next' }]);
  });

  it('sends a yes at a confirmation on, and a no to person_declined', () => {
    const { states } = compileJourney(buyPolicy);
    expect(states['buy-policy']!.on).toMatchObject({
      approve: { target: 'card-details' },
      decline: { target: 'person_declined' },
    });
    expect(Object.keys(states['buy-policy']!.after!)).toEqual([String(defaultTimeouts.confirm)]);
  });

  it('waits for the goal after the last step, and lets the goal end the run at any step', () => {
    const machine = compileJourney(getQuote, { timeouts: { goal: 1000 } });
    expect(machine.states.goal).toEqual({
      description: 'Wait for the goal',
      after: { 1000: { target: 'wrong_outcome' } },
    });
    expect(machine.on).toEqual({
      'goal.met': { target: '.succeeded', actions: [{ type: 'report' }] },
      'goal.failed': { target: '.wrong_outcome' },
      abandon: { target: '.abandoned' },
    });
    for (const outcome of outcomes) expect(machine.states[outcome]).toEqual({ type: 'final' });
  });

  it('records the hash of the journey it was compiled from', () => {
    expect(compileJourney(getQuote).meta).toEqual({
      format: 'stephook.machine/v0',
      journey: 'get-quote',
      hash: hashJourney(toJourneyData(getQuote)),
    });
  });
});

describe('hashJourney', () => {
  const data = toJourneyData(getQuote);

  it('ignores key order and undefined fields', () => {
    const reordered = Object.fromEntries(Object.entries(data).reverse());
    expect(hashJourney({ ...reordered, title: undefined } as unknown as typeof data)).toBe(
      hashJourney(data),
    );
  });

  it('changes when the journey does', () => {
    expect(hashJourney({ ...data, description: 'Get a quote' })).not.toBe(hashJourney(data));
  });
});

describe('coerceRead', () => {
  it.each<[unknown, JsonSchema | undefined, unknown]>([
    ['  $82.10 ', undefined, '$82.10'],
    ['82.10', { type: 'number' }, 82.1],
    ['-3', { type: 'integer' }, -3],
    ['TRUE', { type: 'boolean' }, true],
    ['false', { type: 'boolean' }, false],
    ['AB-123', { type: 'string', pattern: '^[A-Z]{2}-\\d+$' }, 'AB-123'],
    ['gold', { type: 'string', enum: ['silver', 'gold'] }, 'gold'],
    ['2', { type: 'integer', enum: [1, 2] }, 2],
  ])('reads %j as %j', (raw, schema, value) => {
    expect(coerceRead(raw, schema)).toEqual({ ok: true, value });
  });

  it.each<[unknown, JsonSchema | undefined]>([
    ['$82.10', { type: 'number' }],
    ['', { type: 'number' }],
    ['1.5', { type: 'integer' }],
    ['yes', { type: 'boolean' }],
    ['ab-123', { type: 'string', pattern: '^[A-Z]{2}-\\d+$' }],
    ['bronze', { type: 'string', enum: ['silver', 'gold'] }],
    ['{}', { type: 'object' }],
    [42, undefined],
  ])('does not read %j as %j', (raw, schema) => {
    expect(coerceRead(raw, schema)).toEqual({ ok: false });
  });
});
