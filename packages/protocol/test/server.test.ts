import { describe, expect, it } from 'vitest';
import {
  PAGE_TOOLS_MAX,
  serverKeyPattern,
  siteOfServerKey,
  TOOL_WORDS_MAX,
  wrappedToolNamePattern,
} from '../src';
import { readServerSync, validateBundle, validateServerBundle } from '../src/validate';

const bundle = {
  for: 'server',
  site: 'us1_abcdefghij0123456789',
  environment: 'production',
  version: 3,
  configHash: 'a'.repeat(64),
  publishedAt: '2027-01-01T00:00:00.000Z',
  expiresAt: '2027-01-08T00:00:00.000Z',
  tools: [{ name: 'track_order', description: 'Finds where an order is.' }],
};
const secret = 'A-_9'.repeat(10) + 'xyz';

describe('a server key', () => {
  it('names its site key, whatever the secret half holds', () => {
    expect(siteOfServerKey(`shk_${bundle.site}_${secret}`)).toBe(bundle.site);
    expect(siteOfServerKey(`shk_${bundle.site}_${'_'.repeat(43)}`)).toBe(bundle.site);
  });

  it.each(['', bundle.site, `shk_${secret}`, `shs_${bundle.site}_${secret}`, `shk_a b_${secret}`])(
    'is not %j',
    (key) => expect(serverKeyPattern.test(key)).toBe(false),
  );
});

describe('the words for servers', () => {
  it('pass as StepHook writes them, with tools or none', () => {
    expect(validateServerBundle(bundle)).toEqual({ ok: true, bundle });
    expect(validateServerBundle({ ...bundle, tools: [] }).ok).toBe(true);
  });

  it('are never taken for a site bundle', () => {
    expect(validateBundle(bundle).ok).toBe(false);
  });

  it.each([
    ['a name no provider takes', { name: 'track order', description: 'x' }],
    ['no words', { name: 'track_order', description: ' ' }],
    ['too many words', { name: 'track_order', description: 'x'.repeat(TOOL_WORDS_MAX + 1) }],
    ['anything else about the tool', { name: 'a', description: 'x', schema: {} }],
  ])('refuse %s', (_, tool) => {
    expect(validateServerBundle({ ...bundle, tools: [tool] }).ok).toBe(false);
  });

  it('refuse one name twice, and say where', () => {
    const [tool] = bundle.tools;
    expect(validateServerBundle({ ...bundle, tools: [tool, tool] })).toMatchObject({
      ok: false,
      errors: [{ path: '$.tools[1].name', code: 'duplicate' }],
    });
  });
});

describe('the words for pages', () => {
  const words = (tools: unknown) =>
    validateBundle({
      site: bundle.site,
      environment: 'production',
      version: 1,
      configHash: 'a'.repeat(64),
      publishedAt: '2026-12-31T00:00:00.000Z',
      journeys: [],
      settings: { journeys: {} },
      killed: { site: false, journeys: [] },
      ...(tools !== undefined && { tools }),
    });
  const many = (length: number) =>
    Array.from({ length }, (_, i) => ({ name: `tool_${i}`, description: 'x' }));

  it('are in the site bundle, or not there at all', () => {
    expect(words(undefined).ok).toBe(true);
    expect(words(many(PAGE_TOOLS_MAX)).ok).toBe(true);
  });

  it('refuse what the server’s refuse, and more than every visitor should load', () => {
    expect(words(many(PAGE_TOOLS_MAX + 1)).ok).toBe(false);
    expect(words([{ name: 'a', description: ' ' }]).ok).toBe(false);
    expect(words([...many(1), ...many(1)])).toMatchObject({
      ok: false,
      errors: [{ path: '$.tools[1].name', code: 'duplicate' }],
    });
  });
});

describe('what a server asks', () => {
  it('is its version and the names of its tools, and leaves out what it does not know', () => {
    expect(readServerSync({ version: 3, tools: ['a.b-c'], newer: 1 })).toEqual({
      version: 3,
      tools: ['a.b-c'],
    });
    expect(readServerSync({})).toEqual({});
  });

  it.each([null, [], { version: 0 }, { tools: ['a b'] }, { tools: Array(201).fill('a') }])(
    'is not %j',
    (value) => expect(readServerSync(value)).toBeUndefined(),
  );
});

it('takes the names that MCP allows', () => {
  expect(wrappedToolNamePattern.test('admin.tools.list')).toBe(true);
  expect(wrappedToolNamePattern.test('x'.repeat(129))).toBe(false);
});
