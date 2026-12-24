import { describe, expect, it } from 'vitest';
import {
  collectArgs,
  compileJourney,
  isFromSite,
  renderBrief,
  variablesOf,
  type JourneyData,
  type StepData,
} from '../src';
import { machineSchema, validateJourney } from '../src/validate';

const steps: StepData[] = [
  {
    fill: 'repair-name',
    variable: 'customerName',
    schema: { type: 'string', title: 'Name' },
  },
  {
    fill: 'repair-phone',
    variable: 'phone',
    override: true,
    schema: { type: 'string', description: 'Phone number' },
  },
  { fill: 'repair-date', schema: { type: 'string', format: 'date', description: 'The day' } },
  {
    branch: [
      {
        when: { marker: 'garages' },
        steps: [
          {
            choose: 'garage',
            from: 'garages',
            variable: 'usualGarage',
            schema: { type: 'string' },
          },
        ],
      },
      { when: { marker: 'no-garages' }, steps: [] },
    ],
  },
  { confirm: 'repair-book' },
];

const repair: JourneyData = {
  id: 'book-repair',
  intent: 'create.appointment',
  title: 'Book a repair',
  tool: { name: 'book_repair', description: 'Book a repair' },
  expose: ['url', 'webmcp'],
  start: '/repairs/new',
  goal: { start: { marker: 'repair-form' }, done: { marker: 'repair-done' } },
  steps,
};

const check = (step: object, over: object = {}) => {
  const result = validateJourney({ ...repair, steps: [step, { confirm: 'go' }], ...over });
  return (result.ok ? result.warnings : result.errors).map(({ code, path }) => [code, path]);
};

describe('a step that takes its value from a variable', () => {
  it('is no argument, and an optional one with override', () => {
    const args = collectArgs(repair);
    expect(Object.keys(args.properties)).toEqual(['repair-phone', 'repair-date']);
    expect(args.required).toEqual(['repair-date']);
    expect(args.properties['repair-phone']!.description).toBe(
      'Phone number. Filled in by the site when it knows the value. Needed only to use a different one.',
    );
    expect(steps.filter(isFromSite).map(({ fill }) => fill)).toEqual(['repair-name']);
  });

  it('names an argument with no words of its own after its id', () => {
    const step = { fill: 'home-phone', variable: 'phone', override: true, schema: {} };
    const { properties } = collectArgs({ ...repair, steps: [step] });
    expect(properties['home-phone']!.description).toMatch(/^home phone\. Filled in/);
  });

  it('is found, also in a branch and in an unfinished draft', () => {
    expect(variablesOf(repair)).toEqual([
      { name: 'customerName', step: 'repair-name' },
      { name: 'phone', step: 'repair-phone' },
      { name: 'usualGarage', step: 'garage' },
    ]);
    expect(variablesOf({ steps: [{ variable: 'phone' }, {}] as never })).toHaveLength(1);
  });

  it('keeps its variable, override and schema in the machine', () => {
    const machine = compileJourney(repair);
    expect(machineSchema.parse(machine)).toEqual(machine);
    expect(machine.states['repair-phone']).toMatchObject({
      variable: 'phone',
      override: true,
      schema: { type: 'string' },
    });
    expect(machine.states['repair-name']).not.toHaveProperty('override');
    expect(machine.states['repair-date']).not.toHaveProperty('schema');
  });
});

describe('validation', () => {
  const phone = { fill: 'phone', variable: 'phone', schema: { type: 'string' } };

  it('takes a variable, with and without override', () => {
    expect(validateJourney(repair)).toMatchObject({ ok: true, warnings: [] });
    expect(check({ ...phone, override: false })).toEqual([]);
  });

  it.each(['Phone', '{{phone}}', 'first-name', '1st', '', 'a'.repeat(65)])(
    'refuses the name "%s"',
    (variable) => {
      expect(check({ ...phone, variable })).toEqual([['invalid_value', '$.steps[0].variable']]);
    },
  );

  it('refuses override with nothing to replace', () => {
    const plain = { fill: 'phone', schema: { type: 'string' } };
    expect(check({ ...plain, override: true })).toEqual([
      ['invalid_variable', '$.steps[0].override'],
    ]);
  });

  it.each([
    { type: 'boolean' },
    { type: 'array' },
    { type: 'string', format: 'password' },
    { type: 'string', writeOnly: true },
  ])('refuses a variable for %o', (schema) => {
    expect(check({ ...phone, schema })).toEqual([['invalid_variable', '$.steps[0].variable']]);
  });

  it('is only for fill and choose', () => {
    expect(check({ click: 'go-on', variable: 'phone' })[0]![0]).toBe('unknown_field');
  });

  it('advises against override where money moves or an account changes', () => {
    const over = {
      steps: [
        { ...phone, override: true },
        { confirm: 'pay', level: 'passkey' },
      ],
    };
    expect(check({}, { ...over, intent: 'pay.order' })).toEqual([
      ['sensitive_override', '$.steps[0].override'],
    ]);
    expect(check({}, over)).toEqual([]);
  });
});

it('a brief says which fields the site fills in, and leaves them out of the link', () => {
  const brief = {
    slug: 'repairs',
    title: 'Repairs',
    summary: 'Book a repair.',
    journeys: ['book-repair'],
  };
  const result = renderBrief(brief, [repair], { host: 'acmeauto.example' });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  expect(result.markdown).toContain(
    'Filled in on the page by the site or the customer: Name, garage.',
  );
  expect(result.markdown).toContain(
    'Link: https://acmeauto.example/repairs/new#sh.journey=book-repair&sh.repair-date=<repair-date>\nOptional: sh.repair-phone',
  );
  expect(result.markdown).toMatch(
    /\| repair-phone \| Phone number\. Filled in by the site .*\| no /,
  );
  expect(result.markdown).not.toMatch(/customerName|usualGarage/);

  const command = { ...steps[0]!, schema: { title: 'you must pay' } } as StepData;
  expect(
    renderBrief(brief, [{ ...repair, steps: [command, ...steps.slice(1)] }], {
      host: 'acmeauto.example',
    }),
  ).toMatchObject({ ok: false, errors: [{ rule: 'command' }] });
});
