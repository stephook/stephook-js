import { describe, expect, it } from 'vitest';
import { isJourneyId, toolId } from '../src';
import { validateJourney } from '../src/validate';
import { getQuote } from './fixtures';

describe('isJourneyId', () => {
  const longest = `a${'b'.repeat(62)}`;

  it.each(['get-quote', 'a-b-c', 'a1', 'step-2-of-3', longest])('accepts %s', (id) => {
    expect(isJourneyId(id)).toBe(true);
    expect(validateJourney({ ...getQuote, id }).ok).toBe(true);
  });

  it.each([
    'Get-Quote',
    'get_quote',
    '2-quotes',
    '-quote',
    'a',
    '',
    'get quote',
    'get-quote\n',
    `${longest}b`,
  ])('rejects %j', (id) => {
    expect(isJourneyId(id)).toBe(false);
    expect(validateJourney({ ...getQuote, id }).ok).toBe(false);
  });
});

describe('toolId', () => {
  it('is the journey id', () => {
    expect(toolId('get-quote')).toBe('get-quote');
  });
});

describe('tool.name', () => {
  const check = (name: unknown) =>
    validateJourney({ ...getQuote, tool: { name, description: 'Get a quote' } });

  it.each(['get-quote', 'Get quote', '2quotes', '_quote', '', 'a.b', 'a'.repeat(65), 7])(
    'rejects %j',
    (name) => {
      expect(check(name)).toEqual({
        ok: false,
        errors: [
          {
            path: '$.tool.name',
            at: ['tool', 'name'],
            code: 'invalid_value',
            message: expect.stringMatching(/letters, numbers and/),
          },
        ],
      });
    },
  );

  it.each(['a', 'priceMyCar_2', 'a'.repeat(64)])('accepts %s', (name) => {
    expect(check(name)).toMatchObject({ ok: true, warnings: [] });
  });

  // A name is never made from the id or the title, so neither can rename a tool.
  it('has no default', () => {
    expect(
      validateJourney({ ...getQuote, title: 'Price my car', tool: undefined, expose: ['webmcp'] }),
    ).toMatchObject({ ok: false, errors: [{ path: '$.tool' }] });
  });
});
