import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { toJourneyData, type JourneySettings, type SiteBundle } from '../src';
import { buildBundleJsonSchema, BUNDLE_SCHEMA_ID, validateBundle } from '../src/validate';
import { buyPolicy, demos, omit, said } from './fixtures';

const journeys = demos.map(toJourneyData);

const bundle = (rest: object = {}): SiteBundle => ({
  $schema: BUNDLE_SCHEMA_ID,
  site: 'use1_abc123',
  environment: 'production',
  version: 42,
  configHash: 'c0ffee'.padEnd(64, '0'),
  publishedAt: '2026-12-14T12:00:00Z',
  allowedHosts: ['shop.example'],
  ingest: 'https://e.stephook.com/v1/events',
  journeys,
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
  ...rest,
});
const settings = (journey: JourneySettings = {}, rest: object = {}) =>
  bundle({ settings: { journeys: { 'buy-policy': journey }, ...rest } });
const tool = (value: object) => settings({ tool: value } as JourneySettings);

const full = settings({
  enabled: true,
  expose: ['webmcp'],
  tool: { name: 'buy_policy', description: 'Buy this policy' },
  confirm: { 'checkout-confirm-accurate': { required: true } },
});

const schema = JSON.parse(
  readFileSync(new URL('../schema/bundle.v0.json', import.meta.url), 'utf8'),
);
const matches = new Ajv2020({ strict: false, validateFormats: false }).compile(schema);

const errorsOf = (value: unknown) => {
  const result = validateBundle(value);
  return result.ok ? [] : said(result.errors);
};
const warningsOf = (value: unknown) => {
  const result = validateBundle(value);
  return result.ok ? said(result.warnings) : undefined;
};

describe('validateBundle', () => {
  it('accepts a full bundle, and one with nothing optional', () => {
    const least = omit(bundle(), '$schema', 'allowedHosts', 'ingest');
    for (const file of [full, least, bundle({ journeys: [] })]) {
      expect(validateBundle(file)).toEqual({ ok: true, bundle: file, warnings: [] });
    }
  });

  it('takes the lists of an older bundle, whatever is in them', () => {
    const older = bundle({ catalogs: [{ id: 'covers' }], briefs: [] });
    expect(validateBundle(older)).toEqual({ ok: true, bundle: older, warnings: [] });
    expect(matches(older)).toBe(true);
  });

  it.each<[string, unknown, string]>([
    ['not an object', 'bundle', '$'],
    ['an unknown field', bundle({ cohorts: [] }), '$'],
    ['version 0', bundle({ version: 0 }), '$.version'],
    ['a negative version', bundle({ version: -1 }), '$.version'],
    ['a fractional version', bundle({ version: 1.5 }), '$.version'],
    ['a version in text', bundle({ version: '42' }), '$.version'],
    ['a bad date', bundle({ publishedAt: 'today' }), '$.publishedAt'],
    ['a bad time to count until', bundle({ expiresAt: 'next week' }), '$.expiresAt'],
    ['a hash that is not one', bundle({ configHash: 'latest' }), '$.configHash'],
    ['an address for events without HTTPS', bundle({ ingest: 'http://e.example/' }), '$.ingest'],
    ['no kill state', omit(bundle(), 'killed'), '$.killed'],
    [
      'a kill flag of the wrong type',
      bundle({ killed: { site: 'yes', journeys: [] } }),
      '$.killed.site',
    ],
    [
      'a bad journey id in settings',
      bundle({ settings: { journeys: { 'Not An Id': {} } } }),
      '$.settings.journeys["Not An Id"]',
    ],
    [
      'an object as text',
      tool({ description: { default: 'Buy', webmcp: 'Buy it' } }),
      '$.settings.journeys.buy-policy.tool.description',
    ],
    ['empty text', tool({ description: '' }), '$.settings.journeys.buy-policy.tool.description'],
    [
      'an unknown adapter',
      settings({ expose: ['markup'] } as unknown as JourneySettings),
      '$.settings.journeys.buy-policy.expose[0]',
    ],
    [
      'a confirm flag of the wrong type',
      settings({ confirm: { pay: { required: 'no' } } } as unknown as JourneySettings),
      '$.settings.journeys.buy-policy.confirm.pay.required',
    ],
  ])('rejects %s', (_, file, path) => {
    expect(errorsOf(file).map((error) => error.path)).toEqual([path]);
  });

  it('says a missing field is missing, as the journey validator does', () => {
    expect(errorsOf(omit(bundle(), 'site'))).toEqual([
      { path: '$.site', message: 'Missing "site".' },
    ]);
  });

  it('checks each journey as `validateJourney` does, and says which one', () => {
    const broken = { ...journeys[0]!, intent: 'buy.everything', steps: [{ press: 'go' }] };
    const errors = errorsOf(bundle({ journeys: [journeys[1], broken] }));
    expect(errors.map(({ path }) => path)).toEqual([
      '$.journeys[1].intent',
      '$.journeys[1].steps[0]',
    ]);
  });

  it.each<[string, object, string, RegExp]>([
    [
      'two journeys with one id',
      { journeys: [...journeys, journeys[0]] },
      '$.journeys[3].id',
      /Two journeys have the id/,
    ],
  ])('rejects %s', (_, rest, path, message) => {
    expect(errorsOf(bundle(rest))).toEqual([{ path, message: expect.stringMatching(message) }]);
  });

  it('takes targeting rules and the variants they give', () => {
    const targeted = settings({
      variants: { short: { description: 'Buy it' } },
      targeting: [
        { id: 'named', agent: 'declared', name: 'Some-Agent', enabled: true, variant: 'short' },
        { id: 'unknown', agent: 'likely_agent', enabled: false },
      ],
    });
    expect(validateBundle(targeted)).toEqual({ ok: true, bundle: targeted, warnings: [] });
    expect(matches(targeted)).toBe(true);
  });

  it('takes an experiment on the variants', () => {
    const tried = settings({
      variants: { a: { description: 'Buy it' }, b: { description: 'Buy the policy' } },
      experiment: { variants: ['a', 'b'], agents: ['Some-Agent'] },
    });
    expect(validateBundle(tried)).toEqual({ ok: true, bundle: tried, warnings: [] });
    expect(matches(tried)).toBe(true);
  });

  it.each<[string, JourneySettings, string, RegExp]>([
    [
      'an experiment with one variant',
      { variants: { a: { description: 'Buy it' } }, experiment: { variants: ['a'] } },
      '$.settings.journeys.buy-policy.experiment.variants',
      /./,
    ],
    [
      'an experiment with a variant twice',
      { variants: { a: { description: 'Buy it' } }, experiment: { variants: ['a', 'a'] } },
      '$.settings.journeys.buy-policy.experiment.variants[1]',
      /twice/,
    ],
    [
      'an experiment on a variant the settings lack',
      { variants: { a: { description: 'Buy it' } }, experiment: { variants: ['a', 'b'] } },
      '$.settings.journeys.buy-policy.experiment.variants[1]',
      /no variant "b"/,
    ],
    [
      'two rules with one id',
      {
        targeting: [
          { id: 'a', agent: 'human', enabled: true },
          { id: 'a', agent: 'likely_agent', enabled: false },
        ],
      },
      '$.settings.journeys.buy-policy.targeting[1].id',
      /Another rule has the id "a"/,
    ],
    [
      'a name on a class that has none',
      { targeting: [{ id: 'a', agent: 'likely_agent', name: 'Some-Agent', enabled: false }] },
      '$.settings.journeys.buy-policy.targeting[0].name',
      /Only a signed or declared agent/,
    ],
    [
      'a variant the settings lack',
      { targeting: [{ id: 'a', agent: 'declared', enabled: true, variant: 'short' }] },
      '$.settings.journeys.buy-policy.targeting[0].variant',
      /no variant "short"/,
    ],
    [
      'a class that is not one',
      { targeting: [{ id: 'a', agent: 'robot', enabled: true }] } as never,
      '$.settings.journeys.buy-policy.targeting[0].agent',
      /./,
    ],
    [
      'a variant that changes the name',
      { variants: { short: { name: 'buy', description: 'Buy it' } } } as never,
      '$.settings.journeys.buy-policy.variants.short',
      /Unknown field: "name"/,
    ],
  ])('refuses %s in targeting', (_, journey, path, message) => {
    expect(errorsOf(settings(journey))).toEqual([
      { path, message: expect.stringMatching(message) },
    ]);
  });

  it('limits a tool description to 1024 characters', () => {
    expect(validateBundle(tool({ description: 'a'.repeat(1024) })).ok).toBe(true);
    expect(errorsOf(tool({ description: 'a'.repeat(1025) }))).toEqual([
      {
        path: '$.settings.journeys.buy-policy.tool.description',
        message: 'Use at most 1024 characters.',
      },
    ]);
  });

  it.each<[string, unknown, string, RegExp]>([
    [
      'toolName',
      settings({ toolName: 'buy_policy' } as JourneySettings),
      '$.settings.journeys.buy-policy',
      /no `toolName`: use `tool.name`/,
    ],
    [
      'text',
      settings({ text: { 'buy-policy.description': 'Buy' } } as JourneySettings),
      '$.settings.journeys.buy-policy',
      /no text but `tool.name` and `tool.description`/,
    ],
    ['paused', settings({}, { paused: true }), '$.settings', /no `paused`: use `killed.site`/],
    ['links', settings({}, { links: 'fragment' }), '$.settings', /no `links`/],
  ])('says what to use instead of %s', (_, file, path, message) => {
    expect(errorsOf(file)).toEqual([{ path, message: expect.stringMatching(message) }]);
  });

  it.each(['buy_policy', 'buyPolicy2', 'a'.repeat(64)])('takes %s as a tool name', (name) => {
    expect(validateBundle(tool({ name })).ok).toBe(true);
    expect(matches(tool({ name }))).toBe(true);
  });

  it.each(['', 'Buy the policy', 'buy-policy', 'buy.policy', '2buy', '_buy', 'a'.repeat(65)])(
    'refuses "%s" as a tool name',
    (name) => {
      expect(errorsOf(tool({ name }))).toEqual([
        {
          path: '$.settings.journeys.buy-policy.tool.name',
          message: 'Use up to 64 letters, numbers and underscores, starting with a letter.',
        },
      ]);
      expect(matches(tool({ name }))).toBe(false);
    },
  );

  it('refuses settings that make a passkey or out-of-band confirm optional', () => {
    const held = journeys.map((journey) =>
      journey.id === 'buy-policy'
        ? {
            ...journey,
            steps: [...journey.steps, { confirm: 'holder', level: 'passkey' as const }],
          }
        : journey,
    );
    const file = bundle({
      journeys: held,
      settings: { journeys: { 'buy-policy': { confirm: { holder: { required: false } } } } },
    });
    expect(errorsOf(file).map(({ path }) => path)).toEqual([
      '$.settings.journeys.buy-policy.confirm.holder',
    ]);
    file.settings.journeys['buy-policy']!.confirm!.holder = { required: true };
    expect(errorsOf(file)).toEqual([]);
  });

  it('warns about settings and kills for what the bundle lacks', () => {
    const file = settings({ confirm: { 'checkout-email': { required: false } } });
    file.settings.journeys['not-published'] = { enabled: false };
    file.killed.journeys.push('gone');
    expect(warningsOf(file)?.map(({ path }) => path)).toEqual([
      '$.killed.journeys[0]',
      '$.settings.journeys.buy-policy.confirm.checkout-email',
      '$.settings.journeys.not-published',
    ]);
  });

  it('warns when settings expose a journey whose tool has no name or description', () => {
    const observed = toJourneyData(omit(buyPolicy, 'tool', 'expose'));
    const set: JourneySettings = { expose: ['webmcp'], tool: { name: 'buy_policy' } };
    const file = bundle({
      journeys: [observed],
      settings: { journeys: { 'buy-policy': set } },
    });
    expect(warningsOf(file)).toEqual([
      {
        path: '$.settings.journeys.buy-policy',
        message: expect.stringMatching(/exposed, but .* a description, so it is not offered/),
      },
    ]);
    // The journey's own description fills the gap.
    expect(warningsOf(settings(set))).toEqual([]);
  });
});

describe('bundle.v0.json', () => {
  it('matches the source (run `pnpm --filter @stephook/protocol schema:build`)', () => {
    expect(schema).toEqual(buildBundleJsonSchema());
    expect(schema.$id).toBe(BUNDLE_SCHEMA_ID);
  });

  it('accepts a full bundle and rejects an object as text', () => {
    expect(matches(full)).toBe(true);
    expect(matches(tool({ description: { default: 'Buy' } }))).toBe(false);
  });
});
