import { describe, expect, it } from 'vitest';
import {
  coerceRead,
  compileJourney,
  defaultMaxGaps,
  defaultTimeouts,
  defineJourney,
  hashJourney,
  runGoals,
  runPaths,
  stepErrorKinds,
  stepId,
  toJourneyData,
  walkSteps,
  type JsonSchema,
  type StepState,
} from '../src';
import { buyPolicy, demos, getQuote } from './fixtures';

describe('compileJourney', () => {
  it.each(demos)('compiles $id', async (demo) => {
    const machine = compileJourney(demo);
    await expect(`${JSON.stringify(machine, null, 2)}\n`).toMatchFileSnapshot(
      `./machines/${demo.id}.json`,
    );
  });

  it('keeps the step ids as state names, in document order, then the goal and the paths', () => {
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
      'quote-error',
      'goal',
      ...runPaths,
    ]);
  });

  it('gives a step its marker, timeout and exits', () => {
    const { initial, states } = compileJourney(getQuote);
    expect(initial).toBe('quote-zip');
    expect(states['quote-zip']).toEqual({
      type: 'step',
      kind: 'fill',
      marker: 'quote-zip',
      on: { done: 'quote-start' },
      timeout: defaultTimeouts.step,
      maxGap: defaultMaxGaps.fill,
      errors: {
        not_found: 'failed',
        not_operable: 'failed',
        rejected: 'quote-zip',
        timeout: 'failed',
        unexpected: 'failed',
      },
    });
    // A step's own timeout replaces the default.
    expect(states['vehicle-model']).toMatchObject({ timeout: 5000 });
  });

  it('gives each step the gap of its kind, or its own, and none to a read or a branch', () => {
    const { states } = compileJourney({
      ...getQuote,
      steps: [
        { fill: 'a', schema: { type: 'string' } },
        { choose: 'b', schema: { type: 'string' } },
        { click: 'c' },
        { confirm: 'd' },
        { waitFor: 'e' },
        { read: 'f' },
        { id: 'g', branch: [{ when: { marker: 'h' }, steps: [{ click: 'i', maxGap: 5000 }] }] },
        { read: 'j', maxGap: 1000 },
      ],
    });
    const gaps = Object.fromEntries(
      Object.entries(states).flatMap(([id, state]) =>
        state.type === 'step' ? [[id, state.maxGap]] : [],
      ),
    );
    expect(gaps).toEqual({
      a: 120_000,
      b: 120_000,
      c: 120_000,
      d: 300_000,
      e: 600_000,
      f: undefined,
      g: undefined,
      i: 5000,
      j: 1000,
    });
  });

  it('keeps the value that narrows a key, and names the step after the key', () => {
    const { states } = compileJourney({
      ...getQuote,
      steps: [{ click: { key: 'service-row', value: 'haircut' } }, { click: 'next' }],
    });
    expect(states['service-row']).toMatchObject({ marker: 'service-row', value: 'haircut' });
    expect(states.next).not.toHaveProperty('value');
  });

  it.each(demos)(
    'gives every step of $id the same error exits, only rejected looping back',
    (demo) => {
      for (const step of walkSteps(toJourneyData(demo).steps)) {
        const state = compileJourney(demo).states[stepId(step)] as StepState;
        expect(Object.keys(state.errors)).toEqual([...stepErrorKinds]);
        for (const [kind, to] of Object.entries(state.errors)) {
          expect(to).toBe(kind === 'rejected' ? stepId(step) : 'failed');
        }
      }
    },
  );

  it('turns a branch into cases, in list order, each rejoining after', () => {
    const { states } = compileJourney(getQuote);
    expect(states['branch-quote-total']).toMatchObject({
      cases: [
        { marker: 'quote-total', to: 'quote-total' },
        { marker: 'quote-error', to: 'quote-error' },
      ],
    });
    expect(states['branch-quote-total']).not.toHaveProperty('on');
    expect(states['quote-total']).toMatchObject({
      kind: 'read',
      schema: { type: 'string' },
      on: { done: 'goal' },
    });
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
    expect(states['branch-a']).toMatchObject({ cases: [{ to: 'next' }, { to: 'next' }] });
  });

  it('sends a yes at a confirmation on, and a no to declined', () => {
    expect(compileJourney(buyPolicy).states['checkout-confirm-accurate']).toMatchObject({
      marker: 'checkout-confirm-accurate',
      level: 'ask',
      on: { approve: 'checkout-read-documents', decline: 'declined' },
      timeout: defaultTimeouts.confirm,
    });
  });

  it('keeps a declared level, and that a confirmation or an argument may be skipped', () => {
    const { states } = compileJourney(
      defineJourney({
        ...getQuote,
        steps: [
          { fill: 'a', schema: { type: 'string' }, optional: true },
          { confirm: 'b', level: 'passkey', required: false },
        ],
      }),
    );
    expect(states.a).toMatchObject({ optional: true });
    expect(states.b).toMatchObject({ level: 'passkey', required: false });
  });

  it('has no handover state, and ends only in a path', () => {
    for (const demo of demos) {
      const { states } = compileJourney(demo);
      expect(states).not.toHaveProperty('goal_after_handover');
      const finals = Object.keys(states).filter((name) => states[name]!.type === 'final');
      expect(finals).toEqual([...runPaths]);
    }
    expect(runPaths).toEqual(['completed', 'declined', 'abandoned', 'failed']);
    expect(runGoals).toEqual(['met', 'not_met', 'unknown']);
  });

  it('waits for the goal after the last step, where everything completes the path', () => {
    const machine = compileJourney(getQuote, { timeouts: { goal: 1000 } });
    expect(machine.states.goal).toEqual({
      type: 'wait',
      timeout: 1000,
      expired: 'completed',
      on: { 'goal.met': 'completed', 'goal.failed': 'completed', abandon: 'completed' },
    });
    // The goal leads nowhere from a step: it is recorded, and the run goes on.
    expect(machine.on).toEqual({ abandon: 'abandoned' });
  });

  it('records the format, the journey and its hash', () => {
    expect(compileJourney(getQuote)).toMatchObject({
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
    expect(hashJourney({ ...data, title: 'Get a quote' })).not.toBe(hashJourney(data));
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
    // No regular expression with the `u` flag: it rules nothing out.
    ['555-0100', { type: 'string', pattern: '^\\d{3}\\-\\d{4}$' }, '555-0100'],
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
