import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineJourney } from '../src';
import { validateJourney } from '../src/validate';
import { demos, getQuote, invalid } from './fixtures';

const errorsOf = (value: unknown) => {
  const result = validateJourney(value);
  return result.ok ? [] : result.errors;
};

const journey = (over: object) => ({ ...getQuote, ...over });

describe('validateJourney', () => {
  it.each(demos)('accepts $id', (demo) => {
    expect(errorsOf(demo)).toEqual([]);
  });

  it.each([
    ['unknown-kind', '$.steps[1]', /Unknown step kind: use one of fill, choose/],
    ['mixed-kinds', '$.steps[0]', /one kind, not click and waitFor/],
    ['duplicate-id', '$.steps[1]', /Two steps have the id "next"/],
    ['only-confirm', '$.steps', /at least one step an agent performs/],
    ['step-after-take-over', '$.steps[1]', /must be the last step/],
    // There is no code step: a tool can do only what the page does.
    [
      'run-step',
      '$.steps[0]',
      /Unknown step kind: use one of fill, choose, click, waitFor, confirm, takeOver, branch, read\./,
    ],
    ['bad-argument-schema', '$.steps[0].schema.type', /Not valid JSON Schema/],
    ['bad-intent', '$.intent', /"get.quote" is not an intent/],
    ['selector-marker', '$.steps[0].branch[0].steps[0].click', /lowercase letters/],
  ])('rejects %s', (name, path, message) => {
    expect(errorsOf(invalid(name))).toEqual([{ path, message: expect.stringMatching(message) }]);
  });

  it.each<[string, object, string, RegExp]>([
    ['a missing field', { intent: undefined }, '$.intent', /Missing "intent"/],
    ['an unknown field', { extra: 1 }, '$', /Unknown field: "extra"/],
    ['a bad journey id', { id: 'Get_Quote' }, '$.id', /2 to 63/],
    ['no steps', { steps: [] }, '$.steps', /at least one item/],
    ['a target listed twice', { targets: ['markup', 'markup'] }, '$.targets', /once/],
    ['text without a default', { description: { webmcp: 'x' } }, '$.description', /`default`/],
    [
      'a done condition that is neither',
      { goal: { start: { marker: 'a' }, done: {} } },
      '$.goal.done',
      /\{ marker \} or \{ response \}/,
    ],
    [
      'a match with both tests',
      {
        goal: {
          start: { marker: 'a' },
          done: { response: { url: '/a', match: { path: 'b', exists: true, equals: 1 } } },
        },
      },
      '$.goal.done.response.match',
      /exists\? \} or/,
    ],
    ['a fill without a schema', { steps: [{ fill: 'a' }] }, '$.steps[0].schema', /Missing/],
  ])('rejects %s', (_, over, path, message) => {
    expect(errorsOf(journey(over))).toContainEqual({
      path,
      message: expect.stringMatching(message),
    });
  });

  it.each<[string, object, string, RegExp]>([
    [
      'an argument schema with a bad type',
      { steps: [{ fill: 'a', schema: { type: 'strin' } }] },
      '$.steps[0].schema.type',
      /Not valid JSON Schema/,
    ],
    [
      'an argument schema with a bad keyword value',
      { steps: [{ choose: 'a', schema: { type: 'string', enum: 'x' } }] },
      '$.steps[0].schema.enum',
      /Not valid JSON Schema: must be array/,
    ],
    [
      'a read schema with a bad type',
      { steps: [{ click: 'a' }, { read: 'b', schema: { type: 'strin' } }] },
      '$.steps[1].schema.type',
      /Not valid JSON Schema/,
    ],
    [
      'a read with text',
      { steps: [{ click: 'a' }, { read: 'b', text: 'x' }] },
      '$.steps[1]',
      /Unknown field: "text"/,
    ],
    [
      'reads alone, which change nothing on the page',
      { steps: [{ read: 'a' }, { read: 'b' }] },
      '$.steps',
      /at least one step an agent performs/,
    ],
    [
      'a step id that names an outcome',
      { steps: [{ click: 'a', id: 'failed' }] },
      '$.steps[0]',
      /"failed" names a state of every run/,
    ],
    [
      'a read that cannot come from text',
      { steps: [{ click: 'a' }, { read: 'b', schema: { type: 'object' } }] },
      '$.steps[1].schema.type',
      /one of string, number, integer, boolean, not object/,
    ],
    [
      'an argument description that is not text',
      { steps: [{ fill: 'a', schema: { description: 5 } }] },
      '$.steps[0].schema.description',
      /expected string/,
    ],
  ])('rejects %s', (_, over, path, message) => {
    expect(errorsOf(journey(over))).toEqual([{ path, message: expect.stringMatching(message) }]);
  });

  it('rejects something that is not an object', () => {
    expect(validateJourney(null).ok).toBe(false);
  });

  it('returns the stored form of a journey written with a library schema', () => {
    const result = validateJourney(
      defineJourney({
        ...getQuote,
        steps: [
          { fill: 'quote-zip', schema: z.string().describe('ZIP code') },
          { click: 'quote-start' },
        ],
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      journey: {
        steps: [
          { fill: 'quote-zip', schema: { type: 'string', description: 'ZIP code' } },
          { click: 'quote-start' },
        ],
      },
    });
  });
});
