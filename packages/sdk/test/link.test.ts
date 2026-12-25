// @vitest-environment jsdom
import { intents, intentWrites, type ArgsSchema } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import { READ_ONLY } from '../src/link';
import { isAt } from '../src/path';
import { sortArgs } from '../src/perform/args';

describe('the link adapter', () => {
  it('knows which intents change nothing, as the taxonomy has them', () => {
    // The adapter has its own short list, so no page loads the taxonomy. This keeps the two alike.
    for (const intent of intents) {
      expect([intent, READ_ONLY.test(intent)]).toEqual([intent, !intentWrites(intent)]);
    }
  });
});

describe("a link's arguments", () => {
  const schema: ArgsSchema = {
    type: 'object',
    properties: {
      date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      guests: { type: 'integer', minimum: 1, maximum: 8 },
      email: { type: 'string' },
      note: { type: 'string' },
      pin: { type: 'string', format: 'password' },
      token: { type: 'string', writeOnly: true },
    },
    required: ['date', 'guests', 'email'],
    additionalProperties: false,
  };
  const never = () => false;

  it('keeps every value that is right, and names what it leaves', () => {
    const input = { date: '2027-03-01', guests: '40', colour: 'red', size: 'xl' };
    expect(sortArgs(input, schema, never)).toEqual({
      args: { date: '2027-03-01' },
      left: { missing: ['email'], invalid: ['guests'], sensitive: [], unknown: 2 },
    });
  });

  it('takes a number written as text, as a link writes it', () => {
    expect(sortArgs({ guests: '4' }, schema, never).args).toEqual({ guests: '4' });
  });

  it('never takes a value the journey says is a secret', () => {
    expect(sortArgs({ pin: '1234', token: 'abc' }, schema, never)).toMatchObject({
      args: {},
      left: { sensitive: ['pin', 'token'] },
    });
  });

  it('does not miss an argument of a step the run is past', () => {
    const { left } = sortArgs({ email: 'a@b.example' }, schema, (step) => step === 'date');
    expect(left.missing).toEqual(['guests']);
  });

  it('is not misled by a name every object has', () => {
    const input = Object.fromEntries([
      ['__proto__', 'x'],
      ['constructor', 'y'],
    ]);
    expect(sortArgs(input, schema, never)).toMatchObject({ args: {}, left: { unknown: 2 } });
  });
});

describe('the page a journey names', () => {
  it.each([
    ['/book', '/book', true],
    ['/book', '/book/', true],
    ['/book', '/book?from=home#details', true],
    ['/orders/*', '/orders/12', true],
    ['/orders/*', '/orders', false],
    ['/', '/', true],
    // No route in the hash is not the root route.
    ['/', '/account', false],
    ['/', '/account#top', false],
    ['/book', '/#/book', true],
    ['/book', '/#/book?day=1', true],
    ['/', '/#/', true],
    ['/', '/#/account', false],
    // The address bar escapes what a journey may write as it is.
    ['/réservation', '/réservation', true],
    ['/r%C3%A9servation', '/réservation', true],
    ['/réservation/*', '/#/réservation/12', true],
    // A site whose router lives on one page puts the root route there by itself.
    ['/shop', '/shop#/', true],
    ['/shop', '/shop#/basket', false],
  ])('%s, with the visitor at %s: %s', (pattern, address, expected) => {
    history.replaceState(null, '', address);
    expect(isAt(pattern)).toBe(expected);
  });
});
