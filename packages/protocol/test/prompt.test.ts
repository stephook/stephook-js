import { describe, expect, it } from 'vitest';
import { fillPrompt, PROMPT_TEXT_MAX, PROMPT_VALUES_MAX, PROMPTS_MAX, promptValues } from '../src';
import { readServerSync, validateServerBundle } from '../src/validate';

describe('the marks in a prompt', () => {
  it('name its values, each once', () => {
    expect(promptValues('Today is {{today}}. Hi {{ name }}, {{today}}.')).toEqual([
      'today',
      'name',
    ]);
  });

  it('leave other braces alone', () => {
    const text = 'Answer as {"a": {"b": 1}} or {{}} or {{not a name}} or {{1st}}.';
    expect(promptValues(text)).toEqual([]);
    expect(fillPrompt(text, () => 'x')).toBe(text);
  });

  it('are filled once: what a value holds is only text', () => {
    const values: Record<string, string> = { a: '{{b}} $& $1', b: 'secret' };
    expect(fillPrompt('{{a}}|{{b}}', (name) => values[name]!)).toBe('{{b}} $& $1|secret');
  });
});

describe('the prompts for a server', () => {
  const file = (prompts: unknown, more = {}) =>
    validateServerBundle({
      for: 'server',
      site: 'use1_abc',
      environment: 'production',
      version: 1,
      configHash: 'a'.repeat(64),
      publishedAt: '2027-01-02T00:00:00.000Z',
      expiresAt: '2027-01-05T00:00:00.000Z',
      tools: [],
      ...(prompts !== undefined && { prompts }),
      ...more,
    });
  const many = (length: number) =>
    Array.from({ length }, (_, i) => ({ name: `p${i}`, text: 'You help.' }));

  it('are in the file with its tools, or not there at all', () => {
    expect(file(undefined).ok).toBe(true);
    expect(file(many(PROMPTS_MAX)).ok).toBe(true);
    expect(file(many(1), { off: true }).ok).toBe(true);
  });

  it.each([
    ['too many', many(PROMPTS_MAX + 1)],
    ['two with one name', [...many(1), ...many(1)]],
    ['an empty one', [{ name: 'a', text: ' ' }]],
    ['one that is too long', [{ name: 'a', text: 'x'.repeat(PROMPT_TEXT_MAX + 1) }]],
    [
      'one with too many values',
      [
        {
          name: 'a',
          text: Array.from({ length: PROMPT_VALUES_MAX + 1 }, (_, i) => `{{v${i}}}`).join(),
        },
      ],
    ],
  ])('are not %s', (_, prompts) => expect(file(prompts).ok).toBe(false));

  it('are told of by name, with the text only where the developer gives it', () => {
    const prompts = [
      {
        name: 'chat',
        hasDefault: true,
        values: ['today'],
        upload: true,
        text: 'Today is {{today}}.',
      },
      { name: 'job', hasDefault: false, values: [] },
    ];
    expect(readServerSync({ prompts: prompts.map((each) => ({ ...each, newer: 1 })) })).toEqual({
      prompts,
    });
    expect(readServerSync({ prompts: [{ name: 'a b', hasDefault: true, values: [] }] })).toBe(
      undefined,
    );
  });
});
