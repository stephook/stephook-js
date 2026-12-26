/**
 * The validators read what others write: a file, the dashboard, a page's events. Random input, and
 * real journeys with something random put in them, must give an answer and never an exception.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { collectArgs, fitsPattern, pathText, type DocumentPath } from '../src';
import {
  validateBundle,
  validateCatalog,
  validateEvent,
  validateEventBatch,
  validateJourney,
  validationCodes,
  type ValidationError,
} from '../src/validate';
import { demos } from './fixtures';

const RUNS = { numRuns: 500 };

/** Names that mean something to the format or to JavaScript come up more often than by chance. */
const word = fc.constantFrom(
  ...['id', 'steps', 'branch', 'when', 'fill', 'click', 'choose', 'confirm', 'read', 'waitFor'],
  ...[
    'schema',
    'level',
    'goal',
    'done',
    'tool',
    'expose',
    'url',
    'variable',
    'override',
    'takeOver',
  ],
  ...['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length'],
);
const anything = fc.oneof(
  word,
  fc.jsonValue({ maxDepth: 4 }),
  fc.dictionary(fc.oneof(word, fc.string()), fc.oneof(word, fc.jsonValue({ maxDepth: 2 }))),
  // Only code can hold these, and code calls the validator too.
  fc.constantFrom(undefined, NaN, Infinity, Symbol.iterator, 1n, () => 'fill'),
);

/** Every place in a document. */
function places(value: unknown, at: DocumentPath = []): DocumentPath[] {
  if (typeof value !== 'object' || value === null) return [at];
  const keys = Array.isArray(value) ? value.keys() : Object.keys(value);
  return [
    at,
    ...[...keys].flatMap((key) =>
      places((value as Record<string | number, unknown>)[key], [...at, key]),
    ),
  ];
}

/** A copy of the document with one place replaced. */
function put(document: unknown, at: DocumentPath, value: unknown): unknown {
  const [key, ...rest] = at;
  if (key === undefined) return value;
  const copy = (Array.isArray(document) ? [...document] : { ...(document as object) }) as Record<
    string | number,
    unknown
  >;
  copy[key] = put(copy[key], rest, value);
  return copy;
}

/** A demo journey with one to three places replaced by anything. */
const nearlyJourney = fc
  .tuple(
    fc.constantFrom<unknown>(...demos),
    fc.array(fc.tuple(fc.nat(), anything), { minLength: 1, maxLength: 3 }),
  )
  .map(([demo, changes]) =>
    changes.reduce<unknown>((document, [where, value]) => {
      const all = places(document);
      return put(document, all[where % all.length]!, value);
    }, demo),
  );

const briefRule = /^[a-z]+(_[a-z]+)*$/;

function areReadable(errors: readonly ValidationError[]) {
  for (const { path, at, code, message } of errors) {
    expect(path).toBe(pathText(at));
    expect(message).not.toBe('');
    expect((validationCodes as readonly string[]).includes(code) || briefRule.test(code)).toBe(
      true,
    );
  }
}

describe('any input', () => {
  it.each([
    ['validateJourney', validateJourney],
    ['validateBundle', validateBundle],
    ['validateCatalog', validateCatalog],
    ['validateEvent', validateEvent],
    ['validateEventBatch', validateEventBatch],
  ])('gets an answer from %s', async (_name, validate) => {
    await fc.assert(
      fc.property(anything, (value) => {
        const result = validate(value);
        if (result.ok) return;
        expect(result.errors.length).toBeGreaterThan(0);
        areReadable(result.errors);
      }),
      RUNS,
    );
  });

  it('is a pattern that fits or not', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.string({ maxLength: 20 }), (text, pattern) => {
        expect(typeof fitsPattern(text, pattern)).toBe('boolean');
      }),
      RUNS,
    );
  });
});

describe('a journey with something random in it', () => {
  it('is refused with a reason, or stored in a form that is valid too', async () => {
    await fc.assert(
      fc.property(nearlyJourney, (value) => {
        const result = validateJourney(value);
        if (!result.ok) {
          expect(result.errors.length).toBeGreaterThan(0);
          areReadable(result.errors);
          return;
        }
        areReadable(result.warnings);
        expect(validateJourney(result.journey)).toEqual(result);
        const { properties, required } = collectArgs(result.journey);
        expect(Object.keys(properties)).toEqual(expect.arrayContaining(required));
      }),
      RUNS,
    );
  });

  it('gets an answer inside a bundle', async () => {
    await fc.assert(
      fc.property(nearlyJourney, anything, (journey, settings) => {
        const result = validateBundle({ journeys: [journey], settings });
        if (!result.ok) areReadable(result.errors);
      }),
      RUNS,
    );
  });
});
