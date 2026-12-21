import type { JourneyData, SiteBundle } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import type { Recognition } from '../src/agent';
import { createResolver } from '../src/resolver';
import { file, killed, omit, quote } from './fakes';

const journey = quote as JourneyData;

function resolver(bundle?: SiteBundle, variants: Record<string, string> = {}) {
  return createResolver(journey, {
    bundle: () => bundle,
    variant: (name) => new Map(Object.entries(variants)).get(name),
  });
}

describe('the resolver', () => {
  const settings = file({ 'get-quote': { tool: { description: 'From settings' } } });

  it('takes the variant, then settings, then the tool text in the journey', () => {
    const variant = { 'get-quote.tool.description': 'From the variant' };
    expect(resolver(settings, variant).tool('description')).toEqual({
      value: 'From the variant',
      source: 'variant',
    });
    expect(resolver(settings).tool('description')).toEqual({
      value: 'From settings',
      source: 'settings',
    });
    expect(resolver().tool('description')).toEqual({ value: 'Get a quote', source: 'default' });
  });

  it('replaces each tool field on its own', () => {
    expect(resolver(settings).tool('name')).toEqual({ value: 'get_quote', source: 'default' });
    const named = file({ 'get-quote': { tool: { name: 'quote_me' } } });
    expect(resolver(named).tool('name')).toEqual({ value: 'quote_me', source: 'settings' });
    expect(resolver(named).tool('description').source).toBe('default');
  });

  // Never made from the id or the title, so neither can rename a tool.
  it('has no tool name or description when neither the journey nor settings give one', () => {
    const layers = { bundle: () => undefined, variant: () => undefined };
    const bare = omit(journey, 'tool');
    const untitled = createResolver({ ...bare, title: 'Get a price' }, layers);
    expect(untitled.tool('name')).toEqual({ value: undefined, source: 'default' });
    expect(untitled.tool('description')).toEqual({ value: undefined, source: 'default' });
  });

  it('exposes what settings say, then what the journey says, else nothing', () => {
    expect(resolver().expose()).toEqual({ value: ['webmcp'], source: 'default' });
    const hidden = file({ 'get-quote': { expose: [] } });
    expect(resolver(hidden).expose()).toEqual({ value: [], source: 'settings' });
    const layers = { bundle: () => undefined, variant: () => undefined };
    const observed = omit(journey, 'expose');
    expect(createResolver(observed, layers).expose()).toEqual({ value: [], source: 'default' });
  });

  it('resolves whether a confirmation is required', () => {
    expect(resolver().confirmRequired('share')).toEqual({ value: true, source: 'default' });
    expect(resolver().confirmRequired('remind')).toEqual({ value: false, source: 'default' });
    const off = file({ 'get-quote': { confirm: { share: { required: false } } } });
    expect(resolver(off).confirmRequired('share')).toEqual({ value: false, source: 'settings' });
  });

  it('never lets settings make a passkey or out-of-band confirmation optional', () => {
    const layers = (bundle: SiteBundle) => ({ bundle: () => bundle, variant: () => undefined });
    for (const level of ['passkey', 'out-of-band'] as const) {
      const held = {
        ...journey,
        steps: [...journey.steps, { confirm: 'holder', level }],
      } as JourneyData;
      const off = file({ 'get-quote': { confirm: { holder: { required: false } } } });
      expect(createResolver(held, layers(off)).confirmRequired('holder')).toEqual({
        value: true,
        source: 'default',
      });
    }
  });

  it('asks for a confirmation it does not know', () => {
    expect(resolver().confirmRequired('missing').value).toBe(true);
  });

  it('is stopped by the site or by the journey', () => {
    expect(resolver().stopped()).toBe(false);
    expect(resolver(file()).stopped()).toBe(false);
    expect(resolver(file({}, killed)).stopped()).toBe(true);
    expect(resolver(file({}, { killed: { site: false, journeys: ['get-quote'] } })).stopped()).toBe(
      true,
    );
    expect(resolver(file({}, { killed: { site: false, journeys: ['other'] } })).stopped()).toBe(
      false,
    );
    expect(resolver(file({ 'get-quote': { enabled: false } })).stopped()).toBe(true);
  });

  it('does not read an inherited property as settings', () => {
    const odd = createResolver(
      { ...journey, id: 'constructor' },
      {
        bundle: () => file(),
        variant: () => undefined,
      },
    );
    expect(odd.stopped()).toBe(false);
    expect(odd.tool('description').source).toBe('default');
  });
});

describe('targeting by agent', () => {
  const targeting = file({
    'get-quote': {
      variants: { short: { description: 'Quote, short' } },
      targeting: [
        { id: 'named', agent: 'declared', name: 'Some-Agent', enabled: true, variant: 'short' },
        { id: 'declared', agent: 'declared', enabled: false },
        { id: 'signed', agent: 'signed', enabled: true },
        { id: 'unknown', agent: 'likely_agent', enabled: false },
      ],
    },
  });
  const off = file({
    'get-quote': { enabled: false, targeting: [{ id: 'signed', agent: 'signed', enabled: true }] },
  });
  const both = file(targeting.settings.journeys, killed);

  function as(
    bundle: SiteBundle | undefined,
    visitor?: Recognition,
    variants: Record<string, string> = {},
  ) {
    const it = createResolver(journey, {
      bundle: () => bundle,
      variant: (name) => variants[name],
      visitor: () => visitor,
    });
    return {
      rule: it.rule()?.id,
      offered: it.offered(),
      stopped: it.stopped(),
      description: it.tool('description'),
    };
  }
  const visitor = (agent: Recognition['agent'], name?: string): Recognition => ({
    agent,
    ...(name && { name }),
    signals: [],
  });
  const plain = { value: 'Get a quote', source: 'default' };
  const short = { value: 'Quote, short', source: 'rule' };

  it.each<[string, SiteBundle | undefined, Recognition | undefined, object]>([
    [
      'a named agent: the first rule, and its variant',
      targeting,
      visitor('declared', 'Some-Agent'),
      { rule: 'named', offered: true, stopped: false, description: short },
    ],
    [
      'another declared agent: the next rule',
      targeting,
      visitor('declared', 'Other'),
      { rule: 'declared', offered: false, stopped: false, description: plain },
    ],
    [
      'a declared agent with no name',
      targeting,
      visitor('declared'),
      { rule: 'declared', offered: false, stopped: false, description: plain },
    ],
    [
      'a signed agent',
      targeting,
      visitor('signed'),
      { rule: 'signed', offered: true, stopped: false, description: plain },
    ],
    [
      'a likely agent',
      targeting,
      visitor('likely_agent'),
      { rule: 'unknown', offered: false, stopped: false, description: plain },
    ],
    [
      'a person: no rule matches',
      targeting,
      visitor('human'),
      { rule: undefined, offered: true, stopped: false, description: plain },
    ],
    [
      'a visitor not yet told: no rule matches',
      targeting,
      undefined,
      { rule: undefined, offered: true, stopped: false, description: plain },
    ],
    [
      'a killed journey: no rule turns it on',
      both,
      visitor('signed'),
      { rule: 'signed', offered: false, stopped: true, description: plain },
    ],
    [
      'switched off, with a rule that turns it on',
      off,
      visitor('signed'),
      { rule: 'signed', offered: true, stopped: false, description: plain },
    ],
    [
      'switched off, with no rule that matches',
      off,
      visitor('human'),
      { rule: undefined, offered: false, stopped: true, description: plain },
    ],
    [
      'no settings',
      undefined,
      visitor('likely_agent'),
      { rule: undefined, offered: true, stopped: false, description: plain },
    ],
  ])('%s', (_, bundle, who, expected) => {
    expect(as(bundle, who)).toEqual(expected);
  });

  it("puts an experiment's variant before the rule's, and never varies the name", () => {
    const experiment = { 'get-quote.tool.description': 'From the experiment' };
    expect(as(targeting, visitor('declared', 'Some-Agent'), experiment).description).toEqual({
      value: 'From the experiment',
      source: 'variant',
    });
    const it = createResolver(journey, {
      bundle: () => targeting,
      variant: () => undefined,
      visitor: () => visitor('declared', 'Some-Agent'),
    });
    expect(it.tool('name')).toEqual({ value: 'get_quote', source: 'default' });
  });

  it('never changes whether a confirmation is required', () => {
    const it = createResolver(journey, {
      bundle: () => targeting,
      variant: () => undefined,
      visitor: () => visitor('likely_agent'),
    });
    expect(it.confirmRequired('share')).toEqual({ value: true, source: 'default' });
  });
});
