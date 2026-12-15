import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import type { JourneySettings, Settings } from '../src';
import { buildSettingsJsonSchema, SETTINGS_SCHEMA_ID, validateSettings } from '../src/validate';
import { buyPolicy, demos } from './fixtures';

const settings = (journey: JourneySettings = {}, rest: object = {}): Settings => ({
  $schema: SETTINGS_SCHEMA_ID,
  site: 'sk_live_abc123',
  environment: 'production',
  version: 42,
  publishedAt: '2026-12-14T12:00:00Z',
  paused: false,
  journeys: { 'buy-policy': journey },
  ...rest,
});
const text = (key: string, value: unknown) =>
  settings({ text: { [key]: value } } as JourneySettings);

const full = settings({
  enabled: true,
  toolName: 'buy_policy',
  text: {
    'buy-policy.description': 'Buy this policy',
    'buy-policy.title': 'Buy the policy',
    'buy-policy.checkout-email.title': 'Email address',
    'buy-policy.checkout-confirm-accurate.text': 'Ask the person to check the details.',
  },
  confirm: { 'checkout-confirm-accurate': { required: true } },
});

const schema = JSON.parse(
  readFileSync(new URL('../schema/settings.v0.json', import.meta.url), 'utf8'),
);
const matches = new Ajv2020({ strict: false, validateFormats: false }).compile(schema);

describe('validateSettings', () => {
  it('accepts a full file, and one with nothing optional', () => {
    const least = settings();
    delete least.$schema;
    delete least.paused;
    for (const file of [full, least]) {
      expect(validateSettings(file, { journeys: demos })).toEqual({
        ok: true,
        errors: [],
        warnings: [],
      });
    }
  });

  it.each<[string, unknown, string]>([
    ['not an object', 'settings', '$'],
    ['a wrong type', settings({}, { paused: 'yes' }), '$.paused'],
    ['an unknown field', settings({}, { cohorts: [] }), '$'],
    ['version 0', settings({}, { version: 0 }), '$.version'],
    ['a negative version', settings({}, { version: -1 }), '$.version'],
    ['a fractional version', settings({}, { version: 1.5 }), '$.version'],
    ['a version in text', settings({}, { version: '42' }), '$.version'],
    ['a bad date', settings({}, { publishedAt: 'today' }), '$.publishedAt'],
    [
      'a bad journey id',
      settings({}, { journeys: { 'Not An Id': {} } }),
      '$.journeys["Not An Id"]',
    ],
    [
      'an object as text',
      text('buy-policy.description', { default: 'Buy', webmcp: 'Buy it' }),
      '$.journeys.buy-policy.text["buy-policy.description"]',
    ],
    [
      'a confirm flag of the wrong type',
      settings({ confirm: { pay: { required: 'no' } } } as unknown as JourneySettings),
      '$.journeys.buy-policy.confirm.pay.required',
    ],
  ])('rejects %s', (_, file, path) => {
    const result = validateSettings(file);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.path)).toEqual([path]);
  });

  it.each([
    ['buy-policy.title', 64],
    ['buy-policy.checkout-email.title', 64],
    ['buy-policy.checkout-confirm-accurate.text', 280],
    ['buy-policy.description', 1024],
    ['buy-policy.checkout-email.description', 1024],
  ])('limits %s to %i characters', (key, limit) => {
    expect(validateSettings(text(key, 'a'.repeat(limit))).ok).toBe(true);
    expect(validateSettings(text(key, 'a'.repeat(limit + 1))).errors).toEqual([
      {
        path: `$.journeys.buy-policy.text["${key}"]`,
        message: `Use at most ${limit} characters, not ${limit + 1}.`,
      },
    ]);
  });

  it('takes any text as a title', () => {
    expect(validateSettings(text('buy-policy.title', 'Buy the policy, from $20!')).ok).toBe(true);
  });

  it.each(['buy_policy', 'buyPolicy2', 'a'.repeat(64)])('takes %s as a tool name', (toolName) => {
    expect(validateSettings(settings({ toolName })).ok).toBe(true);
    expect(matches(settings({ toolName }))).toBe(true);
  });

  it.each(['', 'Buy the policy', 'buy-policy', 'buy.policy', '2buy', '_buy', 'a'.repeat(65)])(
    'refuses "%s" as a tool name',
    (toolName) => {
      expect(validateSettings(settings({ toolName })).errors).toEqual([
        {
          path: '$.journeys.buy-policy.toolName',
          message: 'Use up to 64 letters, numbers and underscores, starting with a letter.',
        },
      ]);
      expect(matches(settings({ toolName }))).toBe(false);
    },
  );

  it('warns about what the given journeys lack, and only then', () => {
    const file = settings(
      {
        text: { 'buy-policy.gone.text': 'Old' },
        confirm: { 'checkout-email': { required: false } },
      },
      {},
    );
    file.journeys['not-deployed'] = { enabled: false };
    expect(validateSettings(file)).toEqual({ ok: true, errors: [], warnings: [] });
    const result = validateSettings(file, { journeys: [buyPolicy] });
    expect(result.ok).toBe(true);
    expect(result.warnings.map(({ path }) => path)).toEqual([
      '$.journeys.buy-policy.text["buy-policy.gone.text"]',
      '$.journeys.buy-policy.confirm.checkout-email',
      '$.journeys.not-deployed',
    ]);
  });
});

describe('settings.v0.json', () => {
  it('matches the source (run `pnpm --filter @stephook/protocol schema:build`)', () => {
    expect(schema).toEqual(buildSettingsJsonSchema());
    expect(schema.$id).toBe(SETTINGS_SCHEMA_ID);
  });

  it('accepts a full file and rejects an object as text', () => {
    expect(matches(full)).toBe(true);
    expect(matches(text('buy-policy.title', { default: 'Buy' }))).toBe(false);
  });
});
