import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { compileJourney, defineJourney } from '../src';
import { validateJourney } from '../src/validate';
import { demos, getQuote, invalid, said } from './fixtures';

const errorsOf = (value: unknown) => {
  const result = validateJourney(value);
  return result.ok ? [] : said(result.errors);
};

const journey = (over: object) => ({ ...getQuote, ...over });

describe('validateJourney', () => {
  it('accepts a key, and a key with a value where the key repeats', () => {
    const steps = [
      { click: { key: 'service-row', value: 'haircut' } },
      { id: 'lives', click: '9-lives' },
      { id: 'again', click: { key: 'service-row' } },
      { fill: 'a'.repeat(64), schema: { type: 'string' } },
    ];
    expect(errorsOf(journey({ steps }))).toEqual([]);
  });

  it('warns of a pattern that is no regular expression', () => {
    const steps = [{ fill: 'phone', schema: { type: 'string', pattern: '^\\d{3}\\-\\d{4}$' } }];
    const result = validateJourney(journey({ steps }));
    expect(result.ok && result.warnings).toMatchObject([
      { code: 'invalid_schema', path: '$.steps[0].schema.pattern' },
    ]);
  });

  // JSON can hold an object that has no text form: its `toString` is not a function.
  it('answers when a name is an object without a text form', () => {
    const odd = JSON.parse('{ "toString": 1, "valueOf": 1 }') as unknown;
    expect(errorsOf(journey({ intent: odd }))).toEqual([
      { path: '$.intent', message: 'This is not an intent. Use a value such as check.quote.' },
    ]);
    const paths = errorsOf(journey({ expose: [odd], tool: undefined })).map(({ path }) => path);
    expect(paths).toEqual(['$.expose[0]', '$.tool']);
  });

  it('says how to write a start page and a variable', () => {
    expect(errorsOf(journey({ start: 'book' }))).toEqual([
      {
        path: '$.start',
        message: "Use the page's path, such as `/book/details`, with no query or fragment.",
      },
    ]);
    const steps = [{ fill: 'phone', schema: { type: 'string' }, variable: 'phone_number' }];
    expect(errorsOf(journey({ steps }))).toEqual([
      {
        path: '$.steps[0].variable',
        message: 'Use up to 64 letters and digits, starting with a lowercase letter.',
      },
    ]);
  });

  it.each(demos)('accepts $id', (demo) => {
    expect(errorsOf(demo)).toEqual([]);
  });

  it.each([
    ['unknown-kind', '$.steps[1]', /Unknown step kind: use one of fill, choose/],
    ['mixed-kinds', '$.steps[0]', /one kind, not click and waitFor/],
    ['duplicate-id', '$.steps[1]', /Two steps have the id "next"/],
    ['only-confirm', '$.steps', /at least one step that acts on the page/],
    ['take-over-step', '$.steps[1]', /no `takeOver` step.*a `confirm`.*with a `level`/],
    // There is no code step: a tool can do only what the page does.
    [
      'run-step',
      '$.steps[0]',
      /Unknown step kind: use one of fill, choose, click, waitFor, confirm, branch, read\./,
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
    ['an adapter listed twice', { expose: ['webmcp', 'webmcp'] }, '$.expose', /once/],
    ['an unknown adapter', { expose: ['markup'] }, '$.expose[0]', /webmcp/],
    // There are no targets any more: the observer always runs.
    ['targets', { targets: ['webmcp'] }, '$', /Unknown field: "targets"/],
    // Tool text is a plain string, written once: there is no per-target wording.
    [
      'per-target text',
      { tool: { name: 'get_quote', description: { default: 'x', webmcp: 'y' } } },
      '$.tool.description',
      /a string of text/,
    ],
    [
      'empty text',
      { tool: { name: 'get_quote', description: '' } },
      '$.tool.description',
      /a string of text/,
    ],
    ['an empty title', { title: '' }, '$.title', /a string of text/],
    [
      'a tool without a description',
      { tool: { name: 'get_quote' } },
      '$.tool.description',
      /Missing "description"/,
    ],
    [
      'a tool without a name',
      { tool: { description: 'Get a quote' } },
      '$.tool.name',
      /Missing "name"/,
    ],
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
    // Elements are found by marker only.
    [
      'a role and name',
      { steps: [{ click: { role: 'button', name: 'Send' } }] },
      '$.steps[0].click',
      /found only by its marker.*data-stephook-key/,
    ],
    [
      'a data-step fallback',
      { steps: [{ click: { 'data-step': 'send' } }] },
      '$.steps[0].click',
      /found only by its marker/,
    ],
    [
      'a role in the goal',
      { goal: { start: { role: 'form' }, done: { marker: 'a' } } },
      '$.goal.start',
      /found only by its marker/,
    ],
    ['an upper-case key', { steps: [{ click: 'Send' }] }, '$.steps[0].click', /1 to 64 lowercase/],
    ['a key with a dot', { steps: [{ click: 'a.b' }] }, '$.steps[0].click', /1 to 64 lowercase/],
    ['an empty key', { steps: [{ click: '' }] }, '$.steps[0].click', /1 to 64 lowercase/],
    [
      'a key of 65 characters',
      { steps: [{ click: 'a'.repeat(65) }] },
      '$.steps[0].click',
      /1 to 64 lowercase/,
    ],
    [
      'a bad key beside a value',
      { steps: [{ click: { key: 'Row', value: 'haircut' } }] },
      '$.steps[0].click.key',
      /1 to 64 lowercase/,
    ],
    [
      'a value without a key',
      { steps: [{ click: { value: 'x' } }] },
      '$.steps[0].click.key',
      /Missing "key"/,
    ],
    [
      'an empty value',
      { steps: [{ click: { key: 'row', value: '' } }] },
      '$.steps[0].click.value',
      /data-stephook-value/,
    ],
    [
      'an unknown locator field',
      { steps: [{ click: { key: 'row', nth: 2 } }] },
      '$.steps[0].click',
      /Unknown field: "nth"/,
    ],
    [
      'a bad goal marker',
      { goal: { start: { marker: 'A' }, done: { marker: 'a' } } },
      '$.goal.start.marker',
      /1 to 64 lowercase/,
    ],
    [
      'a key that cannot name its step',
      { steps: [{ click: '9-lives' }] },
      '$.steps[0]',
      /Give the step an `id`/,
    ],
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
      'a confirm with text',
      { steps: [{ click: 'a' }, { confirm: 'b', text: 'x' }] },
      '$.steps[1]',
      /A `confirm` has no `text`/,
    ],
    [
      'a confirm with text inside a branch',
      {
        steps: [
          { click: 'a' },
          { branch: [{ when: { marker: 'b' }, steps: [{ confirm: 'c', text: 'x' }] }] },
        ],
      },
      '$.steps[1].branch[0].steps[0]',
      /A `confirm` has no `text`/,
    ],
    [
      'a takeOver inside a branch',
      {
        steps: [
          { click: 'a' },
          { branch: [{ when: { marker: 'b' }, steps: [{ takeOver: 'c', text: 'x' }] }] },
        ],
      },
      '$.steps[1].branch[0].steps[0]',
      /no `takeOver` step/,
    ],
    [
      'a top-level description',
      { description: 'Get a quote' },
      '$',
      /no top-level `description`.*`tool.description`/,
    ],
    ['a toolName', { toolName: 'get_quote' }, '$', /no `toolName`: use `tool.name`/],
    [
      'expose: webmcp without a tool',
      { tool: undefined, expose: ['webmcp'] },
      '$.tool',
      /offered through WebMCP, so it needs `tool: \{ name, description \}`/,
    ],
    [
      'a confirm level that is not one of ask, passkey or out-of-band',
      { steps: [{ click: 'a' }, { confirm: 'b', level: 'sms' }] },
      '$.steps[1].level',
      /ask.*passkey.*out-of-band/,
    ],
    [
      'a confirm that names a selector, not the marker of the site control',
      { steps: [{ click: 'a' }, { confirm: '#approve' }] },
      '$.steps[1].confirm',
      /lowercase letters/,
    ],
    [
      'reads alone, which change nothing on the page',
      { steps: [{ read: 'a' }, { read: 'b' }] },
      '$.steps',
      /at least one step that acts on the page/,
    ],
    [
      'a step id that names a path',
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

  it.each([[[]], [['webmcp']]])('accepts expose: %j', (expose) => {
    expect(errorsOf(journey({ expose }))).toEqual([]);
  });

  it('accepts a journey with neither expose nor tool: it is observed only', () => {
    expect(validateJourney(journey({ tool: undefined, expose: undefined }))).toMatchObject({
      ok: true,
      warnings: [],
    });
  });

  it('accepts a tool on a journey that is not exposed, for settings to expose later', () => {
    expect(errorsOf(journey({ expose: undefined }))).toEqual([]);
  });

  it.each(['ask', 'passkey', 'out-of-band'])('accepts a confirm at level %s', (level) => {
    expect(errorsOf(journey({ steps: [{ click: 'a' }, { confirm: 'approve', level }] }))).toEqual(
      [],
    );
  });

  it.each(['passkey', 'out-of-band'])('refuses an optional confirm at level %s', (level) => {
    expect(
      errorsOf(
        journey({ steps: [{ click: 'a' }, { confirm: 'approve', level, required: false }] }),
      ),
    ).toEqual([expect.objectContaining({ path: '$.steps[1].required' })]);
  });

  it('warns when a link prefills a payment that only an ask confirmation guards', () => {
    const paying = (level?: string) =>
      validateJourney(
        journey({
          intent: 'pay.order',
          expose: ['url'],
          start: '/pay',
          steps: [
            { fill: 'amount', schema: { type: 'string' } },
            { click: 'review' },
            { confirm: 'approve', ...(level !== undefined && { level }) },
          ],
        }),
      );
    expect(paying()).toMatchObject({
      ok: true,
      warnings: [{ path: '$.steps', message: expect.stringMatching(/passkey/) as string }],
    });
    expect(paying('passkey')).toMatchObject({ ok: true, warnings: [] });
  });

  it('takes a gap on a step, and no timeout for the whole journey', () => {
    const [first, ...rest] = getQuote.steps;
    const withGap = { ...getQuote, steps: [{ ...first, maxGap: 60_000 }, ...rest] };
    expect(validateJourney(withGap).ok).toBe(true);
    for (const maxGap of [0, -5, 1.5, '60s']) {
      const bad = { ...getQuote, steps: [{ ...first, maxGap }, ...rest] };
      expect(validateJourney(bad).ok).toBe(false);
    }
    for (const field of ['timeout', 'maxGap']) {
      expect(validateJourney({ ...getQuote, [field]: 60_000 }).ok).toBe(false);
    }
  });

  it('takes a step that waits for a page, which needs an id', () => {
    const [first, ...rest] = getQuote.steps;
    const withPage = (step: object) => ({ ...getQuote, steps: [first, step, ...rest] });
    const page = { id: 'details-page', waitFor: { url: '/book/details' } };
    const good = validateJourney(withPage(page));
    expect(good.ok).toBe(true);
    expect(compileJourney(withPage(page) as never).states['details-page']).toMatchObject({
      kind: 'waitFor',
      url: '/book/details',
    });
    expect(compileJourney(withPage(page) as never).states['details-page']).not.toHaveProperty(
      'marker',
    );
    expect(validateJourney(withPage({ ...page, waitFor: { url: '/orders/*' } })).ok).toBe(true);

    const unnamed = validateJourney(withPage({ waitFor: { url: '/book/details' } }));
    expect(unnamed.ok).toBe(false);
    expect(JSON.stringify(unnamed)).toContain('waits for a page');
    for (const url of ['book/details', '/book?step=2', '/book#details', 'https://a.example/b', 7]) {
      expect(validateJourney(withPage({ ...page, waitFor: { url } })).ok).toBe(false);
    }
    // Only a waitFor can wait for a page.
    expect(validateJourney(withPage({ id: 'go', click: { url: '/book/details' } })).ok).toBe(false);
  });

  it('takes an approved marker on an out-of-band confirm, and compiles it', () => {
    const steps = [
      { fill: 'zip', schema: { type: 'string' } },
      { confirm: 'pay', level: 'out-of-band', approved: 'pay-approved' },
    ];
    const result = validateJourney(journey({ steps }));
    expect(result).toMatchObject({ ok: true, warnings: [] });
    const machine = compileJourney(journey({ steps }) as never);
    expect(machine.states.pay).toMatchObject({ level: 'out-of-band', approved: 'pay-approved' });
  });

  it('refuses an approved marker on any other level', () => {
    const steps = [
      { fill: 'zip', schema: { type: 'string' } },
      { confirm: 'pay', level: 'passkey', approved: 'pay-approved' },
    ];
    expect(errorsOf(journey({ steps }))).toEqual([
      {
        path: '$.steps[1].approved',
        message: expect.stringMatching(/Only an out-of-band confirm/),
      },
    ]);
  });

  it('advises an approved marker on an out-of-band confirm that has none', () => {
    const steps = [
      { fill: 'zip', schema: { type: 'string' } },
      { confirm: 'pay', level: 'out-of-band' },
    ];
    expect(validateJourney(journey({ steps }))).toMatchObject({
      ok: true,
      warnings: [{ path: '$.steps[1]', message: expect.stringMatching(/no `approved` marker/) }],
    });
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

  describe('a journey offered by link', () => {
    const tool = { name: 'book_table', description: 'Book a table.' };
    const linked = (over: object = {}) => ({
      id: 'book-table',
      intent: 'create.reservation',
      tool,
      expose: ['url'],
      start: '/book',
      goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
      steps: [
        { fill: 'date', schema: { type: 'string' } },
        { click: 'review' },
        { confirm: 'book' },
      ],
      ...over,
    });

    it('is valid with a page to start on and a confirmation', () => {
      expect(errorsOf(linked())).toEqual([]);
      expect(errorsOf(linked({ start: '/shops/*/book' }))).toEqual([]);
    });

    it('needs the page it starts on', () => {
      expect(errorsOf(linked({ start: undefined }))).toEqual([
        {
          path: '$.start',
          message: expect.stringMatching(
            /offered by link \(`url` in `expose`\), so it needs `start`/,
          ),
        },
      ]);
      // Only a link needs it.
      expect(errorsOf(linked({ start: undefined, expose: ['webmcp'] }))).toEqual([]);
    });

    it.each(['book', '/book?table=2', '/book#top', 'https://shop.example/book'])(
      'rejects %s as the page it starts on',
      (start) => {
        expect(errorsOf(linked({ start }))).toMatchObject([{ path: '$.start' }]);
      },
    );

    it('cannot change something without a confirmation on every way through', () => {
      const none = [{ fill: 'date', schema: { type: 'string' } }, { click: 'review' }];
      expect(errorsOf(linked({ steps: none }))).toEqual([
        { path: '$.steps', message: expect.stringMatching(/A link never submits/) },
      ]);
      const oneWay = [
        { fill: 'date', schema: { type: 'string' } },
        {
          branch: [
            { when: { marker: 'member' }, steps: [{ confirm: 'book' }] },
            { when: { marker: 'guest' }, steps: [{ click: 'review' }] },
          ],
        },
      ];
      expect(errorsOf(linked({ steps: oneWay }))).toMatchObject([{ path: '$.steps' }]);
      const everyWay = [
        { fill: 'date', schema: { type: 'string' } },
        {
          branch: [
            { when: { marker: 'member' }, steps: [{ confirm: 'book' }] },
            {
              when: { marker: 'guest' },
              steps: [{ click: 'review' }, { id: 'pay', confirm: 'pay' }],
            },
          ],
        },
      ];
      expect(errorsOf(linked({ steps: everyWay }))).toEqual([]);
      // The same journey over WebMCP stops at confirmations by itself, so it is not held to this.
      expect(errorsOf(linked({ steps: none, expose: ['webmcp'], start: undefined }))).toEqual([]);
    });

    it('may run to its end when it changes nothing', () => {
      const steps = [{ fill: 'date', schema: { type: 'string' } }, { click: 'review' }];
      expect(errorsOf(linked({ intent: 'search.reservation', steps }))).toEqual([]);
      expect(errorsOf(linked({ intent: 'check.reservation', steps }))).toEqual([]);
    });

    it.each(['journey', 'via'])('has no argument named %s', (name) => {
      const steps = [{ id: name, fill: 'date', schema: { type: 'string' } }, { confirm: 'book' }];
      expect(errorsOf(linked({ steps }))).toEqual([
        { path: '$.steps[0]', message: expect.stringContaining(`"sh.${name}"`) },
      ]);
      // A step that takes no value can have the name, and so can any step without a link.
      expect(
        errorsOf(linked({ steps: [{ id: name, click: 'review' }, { confirm: 'book' }] })),
      ).toEqual([]);
      expect(errorsOf(linked({ steps, expose: [], start: undefined }))).toEqual([]);
    });
  });
});
