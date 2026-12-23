import { describe, expect, it } from 'vitest';
import {
  kindsOf,
  locateSteps,
  locatorOf,
  markersOf,
  pathText,
  stepId,
  walkSteps,
  type JourneyData,
  type StepOf,
} from '../src';
import { demos } from './fixtures';

/** What an editor holds half way: nothing here is a journey yet. */
const drafts: [string, unknown][] = [
  ['no steps', {}],
  ['steps that are no list', { steps: 'fill' }],
  ['steps that are no objects', { steps: [null, 'fill', 7, []] }],
  ['a branch that is no list', { steps: [{ branch: 'x' }, { branch: null }] }],
  ['cases with nothing in them', { steps: [{ branch: [null, {}, { when: {} }, { steps: 1 }] }] }],
  ['an empty branch', { steps: [{ branch: [] }] }],
  [
    'locators that name nothing',
    { steps: [{ click: null }, { fill: {} }, { choose: { key: 4 } }] },
  ],
  ['a goal with half of it', { steps: [], goal: { start: {}, done: null } }],
];

describe('locateSteps', () => {
  it('says where each step is, and whether it may not run', () => {
    const steps = [
      { click: 'a' },
      {
        id: 'which',
        branch: [
          { when: { marker: 'x' }, steps: [] },
          { when: { marker: 'y' }, steps: [{ click: 'b' }, { read: 'c' }] },
        ],
      },
      { confirm: 'd' },
    ] as StepOf<unknown>[];
    expect(
      [...locateSteps(steps)].map(({ step, at, inBranch }) => [
        stepId(step),
        pathText(at),
        inBranch,
      ]),
    ).toEqual([
      ['a', '$.steps[0]', false],
      ['which', '$.steps[1]', false],
      ['b', '$.steps[1].branch[1].steps[0]', true],
      ['c', '$.steps[1].branch[1].steps[1]', true],
      ['d', '$.steps[2]', false],
    ]);
  });

  it('gives a place that leads to the step', () => {
    for (const journey of demos) {
      for (const { step, at } of locateSteps(journey.steps)) {
        const found = at.reduce<unknown>((value, key) => (value as never)[key], journey);
        expect(found).toBe(step);
      }
    }
  });

  it.each(drafts)('reads a draft with %s', (_, draft) => {
    const journey = draft as JourneyData;
    for (const { step } of locateSteps(journey.steps)) {
      expect(typeof stepId(step)).toBe('string');
      kindsOf(step);
      locatorOf(step);
    }
    expect(markersOf(journey)).toEqual([]);
  });

  it('finds the good steps of a draft among the bad', () => {
    const steps = [null, { branch: [{ steps: [{ click: 'a' }] }, null] }, { click: 'b' }] as never;
    expect([...locateSteps(steps)].map(({ step }) => step.click)).toEqual([undefined, 'a', 'b']);
  });
});

describe('walkSteps', () => {
  it('gives the same steps as locateSteps', () => {
    for (const { steps } of demos) {
      expect([...walkSteps(steps)]).toEqual([...locateSteps(steps)].map(({ step }) => step));
    }
  });

  it('throws on a journey with no steps, so a page never runs one', () => {
    expect(() => [...walkSteps(undefined as never)]).toThrow();
  });
});

describe('pathText', () => {
  it('writes a plain name with a dot, a number in brackets and any other key in quotes', () => {
    expect(pathText([])).toBe('$');
    expect(pathText(['steps', 2, 'fill'])).toBe('$.steps[2].fill');
    expect(pathText(['settings', 'journeys', 'get-quote', 'confirm', '1st-visit'])).toBe(
      '$.settings.journeys.get-quote.confirm["1st-visit"]',
    );
    expect(pathText(['a.b', '', '0', 'say "hi"'])).toBe('$["a.b"][""]["0"]["say \\"hi\\""]');
  });
});
