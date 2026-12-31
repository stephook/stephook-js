import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { intentLabel, locatorOf, stepId, stepKinds, type JourneyData } from '@stephook/protocol';
import { buildJsonSchema } from '@stephook/protocol/validate';
import type { PageMarker } from '@stephook/sdk/testing';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_JOURNEY } from '../src/agent-context';
import { idTopic } from '../src/guided';
import type { StepDraft } from '../src/guided/draft';
import { firstVersion, idFrom, intentsFor } from '../src/guided/first';
import { JOURNEY_TOPICS } from '../src/guided/journey';
import { VALUE_TOPICS } from '../src/guided/schema';
import { KIND_WORDS, STEP_TOPICS } from '../src/guided/steps';
import { listFrom, listText } from '../src/guided/values';
import { ESCAPE, FakeStepHook, harness, NOTHING } from './fake';

/** Every field the format has, on every kind of step. No page needs to work like this. */
const EVERYTHING: JourneyData = {
  id: 'everything',
  intent: 'create.appointment',
  title: 'Everything, at once',
  tool: { name: 'do_it_all', description: 'Does everything.' },
  expose: ['webmcp'],
  start: '/all/*',
  goal: {
    start: { marker: 'form' },
    done: {
      response: {
        url: '/api/all',
        method: 'PUT',
        status: 202,
        match: { path: 'state', equals: '3' },
        report: ['id', 'state'],
      },
    },
  },
  steps: [
    {
      fill: 'amount',
      id: 'how-many',
      optional: true,
      timeout: 5000,
      maxGap: 60000,
      schema: {
        type: 'integer',
        title: 'Amount',
        description: 'How many',
        minimum: 1,
        maximum: 9,
        default: 2,
        examples: [3, 4],
      },
    },
    {
      fill: { key: 'note', value: 'first' },
      schema: { type: 'string', minLength: 2, maxLength: 40, pattern: '^[a-z, ]+$' },
    },
    { fill: 'phone', variable: 'phone', override: true, schema: { type: 'string' } },
    { choose: 'size', schema: { type: 'string', enum: ['small, or so', 'large'] } },
    { fill: 'terms', schema: { type: 'boolean', default: false } },
    { fill: 'reference', schema: { type: 'string', format: 'uuid' } },
    { click: { key: 'row', value: 'a-1' } },
    { waitFor: 'price' },
    { waitFor: { url: '/all/*/review' }, id: 'review' },
    {
      branch: [
        {
          when: { marker: 'one' },
          steps: [
            { click: 'one-go' },
            { branch: [{ when: { marker: 'deep' }, steps: [{ click: 'deep-go' }] }], id: 'inner' },
          ],
        },
        { when: { marker: 'two' }, steps: [] },
      ],
    },
    { confirm: 'share', required: false },
    { confirm: 'sign', level: 'passkey' },
    { confirm: 'approve', level: 'out-of-band', approved: 'approved' },
    { read: 'total', optional: true, schema: { type: 'number', description: 'The price' } },
    { read: 'code' },
  ],
};

const samples = join(import.meta.dirname, '../../../apps/docs/src/samples');
const sample = async (name: string) =>
  JSON.parse(await readFile(join(samples, `${name}.journey.json`), 'utf8')) as JourneyData;

const JOURNEYS = [
  EVERYTHING,
  EXAMPLE_JOURNEY,
  ...(await Promise.all(
    ['book-visit', 'get-quote', 'pay-order', 'read-price', 'report-response'].map(sample),
  )),
];

const VALUES = 'What values it can have';
const KIND_OF_VALUE: Record<string, string> = {
  'string/': 'Text',
  'string/date': 'A date',
  'number/': 'A number',
  'integer/': 'A whole number',
  'boolean/': 'Yes or no',
};
/** The page a step waits for, when that is what it waits for. */
const pageOf = ({ waitFor }: StepDraft) =>
  typeof waitFor === 'object' && 'url' in waitFor ? waitFor.url : undefined;
const yes = (is: unknown) => (is ? 'y' : 'n');

/**
 * Answers the questions for a journey as a person would who knows only the lists on the screen. With
 * nothing marked, every element is typed, so nothing is given for free.
 */
class Person {
  answers: string[] = [];
  private say = (...answers: string[]) => void this.answers.push(...answers);

  journey(journey: JourneyData): string[] {
    this.say('Go on without the page, with the names in your source');
    this.say(journey.title ?? 'No title', intentLabel(journey.intent));
    this.say(journey.goal.start.marker);
    const { done } = journey.goal;
    if (done.response) {
      const { url, method, status, match, report } = done.response;
      this.say('Your server answers', url, method ?? 'Any', status?.toString() ?? NOTHING);
      if (match === undefined) this.say('No, any answer will do');
      else if (match.equals !== undefined) {
        const { equals } = match;
        this.say(
          'A field has to have one value',
          match.path,
          equals === '3' ? '"3"' : String(equals),
        );
      } else this.say('A field has to be there', match.path);
      this.say(report?.join(', ') ?? NOTHING);
    } else this.say('Something shows on the page, only then', done.marker);
    const start = journey.steps as readonly StepDraft[];
    this.steps(start, '', '', true);
    if (journey.start !== undefined) this.say('The page it starts on', journey.start);
    this.say('Its id', journey.id);
    if (journey.title === undefined) this.say('What it is called', NOTHING);
    if (journey.tool) {
      this.say('What agents read about it', journey.tool.description);
      this.say('The name agents call it by', journey.tool.name);
      if (journey.expose) this.say('Whether agents in the browser have it (WebMCP)', 'y');
    }
    this.say('That is all, go on');
    for (const each of this.undescribed) this.say(each);
    if (!journey.tool) this.say(NOTHING);
    return this.answers;
  }

  private undescribed: string[] = [];
  private count = 0;

  /** Adds the steps of one list, each after the one before it. */
  private steps(steps: readonly StepDraft[], inside: string, pad: string, isTop = false) {
    let after = inside;
    steps.forEach((step, index) => {
      this.say('Add a step');
      this.add(step);
      if (this.count > 0) this.say(isTop && after === '' ? '' : after);
      this.count += 1;
      this.change(step, `${pad}${index + 1}. `);
      after = `@${pad}After ${index + 1}. `;
      for (const each of step.branch ?? []) {
        this.steps(each.steps, `@${pad}   First if ${each.when.marker} shows`, `${pad}     `);
      }
      if (isTop) after = '';
    });
  }

  /** What a new step is asked for. */
  private add(step: StepDraft) {
    const kind = stepKinds.find((each) => step[each] !== undefined)!;
    this.say(KIND_WORDS[kind]);
    if (step.branch) {
      step.branch.forEach(({ when }, at) =>
        this.say(when.marker, yes(at < step.branch!.length - 1)),
      );
      return;
    }
    const page = pageOf(step);
    if (kind === 'waitFor') this.say(page === undefined ? 'Something to show' : 'A page');
    this.say(page ?? locatorOf(step as never)!.key);
    if (page !== undefined) this.say(step.id!);
    const { schema } = step;
    if (kind === 'fill' || kind === 'choose') {
      const of = KIND_OF_VALUE[`${schema!.type}/${schema!.format ?? ''}`];
      if (of) this.say(of);
      else this.say('Text in another format, by its JSON Schema name', schema!.format!);
    }
  }

  /** Everything else there is to say of it. */
  private change(step: StepDraft, line: string) {
    const topic = (label: string, ...answers: string[]) => this.say(`@${line}`, label, ...answers);
    const { schema, variable, override } = step;
    const value = locatorOf(step as never)?.value;
    if (value !== undefined) {
      topic(
        'Which one, where several have that name',
        'Another one, by its data-stephook-id',
        value,
      );
    }
    if (step.id !== undefined && pageOf(step) === undefined) topic('Its name', step.id);
    if (step.timeout) topic('How long to wait for it', String(step.timeout));
    if (step.maxGap) topic('How long the page can stand still at it', String(step.maxGap));
    if (step.optional) topic('Whether it can be left out', 'y');
    if (variable) {
      topic(
        'Where its value comes from',
        'Your site knows it, under another name',
        variable,
        yes(override),
      );
    }
    if (step.required === false) topic('Whether it has to stop there', 'n');
    if (step.level === 'passkey') {
      topic('How the visitor confirms', 'They press it and use a passkey');
    }
    if (step.level === 'out-of-band') {
      topic(
        'How the visitor confirms',
        'They approve somewhere else, such as in an app',
        'y',
        step.approved!,
      );
    }
    if (!schema) {
      if (step.read !== undefined) this.undescribed.push(NOTHING);
      return;
    }
    const isRead = step.read !== undefined;
    const said: string[] = [];
    if (isRead && schema.type !== 'string') {
      said.push('What kind of value it is', KIND_OF_VALUE[`${schema.type}/`]!);
    }
    const limits = {
      enum: ['The choices there are', listText(schema.enum, schema.type)],
      examples: ['An example', listText(schema.examples as unknown[], schema.type)],
      default: ['The usual value', schema.default === false ? 'no' : String(schema.default)],
      minLength: ['The fewest characters', String(schema.minLength)],
      maxLength: ['The most characters', String(schema.maxLength)],
      minimum: ['The smallest number', String(schema.minimum)],
      maximum: ['The largest number', String(schema.maximum)],
      pattern: ['A pattern it has to fit', String(schema.pattern), NOTHING],
      title: ['A short name for it', String(schema.title)],
    };
    for (const [field, answers] of Object.entries(limits)) {
      if (schema[field] !== undefined) said.push(...answers);
    }
    if (said.length > 0) topic(VALUES, ...said, 'Done');
    if (schema.description !== undefined) {
      topic('What an agent should know about it', schema.description);
    } else if (!variable || override) this.undescribed.push(NOTHING);
  }
}

const terminal = async () => {
  const h = await harness(new FakeStepHook(), { interactive: true });
  const saved = async (id: string) =>
    JSON.parse((await h.run('drafts', 'show', id, '--json')).out) as JourneyData;
  return { h, saved };
};

describe('the guided questions', () => {
  it.each(JOURNEYS.map((journey) => [journey.id, journey] as const))(
    'can make %s, through the questions alone',
    async (id, journey) => {
      const { h, saved } = await terminal();
      h.answers.push('http://localhost:1/', ...new Person().journey(journey));
      const result = await h.run('drafts', 'new');
      expect(result.err).toBe('');
      expect(h.answers).toEqual([]);
      const made = await saved(id);
      // The questions write out that a read gives text, and leave out that a confirm only asks.
      const same = (_: string, value: StepDraft) => {
        if (value?.read !== undefined) value.schema ??= { type: 'string' };
        if (value?.level === 'ask') delete value.level;
        return value;
      };
      expect(made).toEqual(JSON.parse(JSON.stringify(journey), same));
    },
  );

  it.each(JOURNEYS.map((journey) => [journey.id, journey] as const))(
    'changes one thing of %s and moves nothing else',
    async (id, journey) => {
      const { h, saved } = await terminal();
      h.type(JSON.stringify(journey));
      await h.run('drafts', 'save', '-');
      h.answers.push('What it is called', 'Another name', 'Save it');
      expect((await h.run('drafts', 'edit', id)).code).toBe(0);
      expect(await saved(id)).toEqual({ ...journey, title: 'Another name' });

      const first = stepId(journey.steps[0]!);
      h.answers.push('@1. ', 'How long to wait for it', '1234', 'Save it');
      expect((await h.run('drafts', 'edit', id)).code).toBe(0);
      const [step, ...rest] = (await saved(id)).steps;
      expect(stepId(step!)).toBe(first);
      expect(step).toEqual({ ...journey.steps[0], timeout: 1234 });
      expect(rest).toEqual(journey.steps.slice(1));
    },
  );

  it('has a question for every field of the format', () => {
    type Node = Record<string, unknown> & { $ref?: string; properties?: Record<string, Node> };
    const published = buildJsonSchema() as Node & { $defs: Record<string, Node> };
    /** The fields of an object and of what is in it, but not of a step inside a branch. */
    const fieldsOf = (node: unknown): string[] => {
      if (typeof node !== 'object' || node === null) return [];
      if (Array.isArray(node)) return node.flatMap(fieldsOf);
      const { properties = {}, items, anyOf, oneOf } = node as Node;
      return [
        ...Object.entries(properties).flatMap(([field, inside]) =>
          // A value's schema has questions of its own, below.
          field === 'schema' ? [field] : [field, ...fieldsOf(inside)],
        ),
        ...[items, anyOf, oneOf].flatMap(fieldsOf),
      ];
    };
    const asked = (topics: readonly { covers: readonly string[] }[]) =>
      new Set(topics.flatMap(({ covers }) => covers));

    const ofJourney = asked([...JOURNEY_TOPICS, idTopic(new Set())]);
    // `$schema` is for an editor, and the steps have questions of their own.
    const journey = new Set(fieldsOf(published));
    for (const field of ['$schema', 'steps']) expect(journey.delete(field)).toBe(true);
    expect([...journey].filter((field) => !ofJourney.has(field))).toEqual([]);

    const step =
      published.$defs.step ??
      published.$defs[Object.keys(published.$defs).find((name) => /step/i.test(name))!];
    const ofStep = asked(STEP_TOPICS);
    const fields = new Set(fieldsOf(step));
    // A case holds steps, which `Add a step` puts there. A page is one thing `waitFor` can wait for.
    for (const field of ['steps', 'url']) expect(fields.delete(field)).toBe(true);
    expect(fields.size).toBeGreaterThan(15);
    expect([...fields].filter((field) => !ofStep.has(field))).toEqual([]);
    expect(Object.keys(KIND_WORDS).sort()).toEqual([...stepKinds].sort());

    // What the format's own type of a value names.
    const ofValue = asked([...VALUE_TOPICS, { covers: ['description'] }]);
    const named = [
      'type',
      'title',
      'description',
      'enum',
      'format',
      'pattern',
      'minLength',
      'maxLength',
      'minimum',
      'maximum',
      'default',
      'examples',
    ];
    expect(named.filter((field) => !ofValue.has(field))).toEqual([]);
  });

  it('moves, removes and changes steps, and goes back on Escape', async () => {
    const { h, saved } = await terminal();
    h.type(JSON.stringify({ ...EVERYTHING, goal: EXAMPLE_JOURNEY.goal }));
    await h.run('drafts', 'save', '-');
    h.answers.push(
      ...['Move a step', '@2. ', 'First'],
      ...['Remove a step', '@15. '],
      // Given up halfway: nothing changes.
      ...['@1. ', 'Whether it can be left out', ESCAPE],
      ...['@7. ', 'What it does', KIND_WORDS.confirm],
      ...['@   If two shows:', 'Look for it before the one above'],
      ...['@   If one shows:', 'Remove it, with its steps'],
      'Save it',
    );
    const result = await h.run('drafts', 'edit', 'everything');
    expect(result.err).toBe('');
    const { steps } = await saved('everything');
    const was = EVERYTHING.steps;
    expect(steps).toEqual([
      was[1],
      was[0],
      ...was.slice(2, 6),
      { confirm: { key: 'row', value: 'a-1' } },
      ...was.slice(7, 9),
      { branch: [{ when: { marker: 'two' }, steps: [] }] },
      ...was.slice(10, 14),
    ]);
  });

  it('says what is wrong when it saves, and lets you put it right', async () => {
    const { h, saved } = await terminal();
    h.type(JSON.stringify(EVERYTHING));
    await h.run('drafts', 'save', '-');
    h.answers.push(
      ...['@4. ', 'Its name', 'how-many', 'Save it'],
      ...['@4. ', 'Its name', 'Bad Name', 'how-big', 'Save it'],
    );
    const { out } = await h.run('drafts', 'edit', 'everything');
    expect(out).toContain("It can't be saved yet:");
    expect(out).toContain('Two steps have the id "how-many"');
    expect(out).toContain('! Use lowercase letters, digits and hyphens');
    expect((await saved('everything')).steps[3]!.id).toBe('how-big');
  });

  it('opens the document in your editor, and takes only what is a journey', async () => {
    const { h, saved } = await terminal();
    h.type(JSON.stringify(EVERYTHING));
    await h.run('drafts', 'save', '-');
    const next = [
      '{',
      JSON.stringify({ ...EVERYTHING, steps: [{ hover: 'x' }] }),
      JSON.stringify({
        ...EVERYTHING,
        steps: [{ fill: 'x', schema: { type: 'array', items: { type: 'string' } } }],
      }),
    ];
    h.env.EDITOR = 'code --wait';
    h.ctx.exec = async (command, args) => {
      expect([command, args[0]]).toEqual(['code', '--wait']);
      await writeFile(args[1]!, next.shift()!);
      return { code: 0, output: '' };
    };
    h.answers.push('Edit it as JSON', 'y', 'y', 'Save it');
    const { out } = await h.run('drafts', 'edit', 'everything');
    expect(out).toContain('Unknown step kind');
    expect((await saved('everything')).steps).toEqual([
      { fill: 'x', schema: { type: 'array', items: { type: 'string' } } },
    ]);
  });

  it('never waits for a person who is not there, and leaves a linked site to the dashboard', async () => {
    const h = await harness(new FakeStepHook());
    for (const action of ['new', 'edit']) {
      const { code, out } = await h.run('drafts', action, '--json');
      expect(code).toBe(2);
      expect(JSON.parse(out).error.code).toBe('needs_terminal');
    }
    const { h: linked } = await terminal();
    await writeFile(
      join(linked.cwd, 'stephook.config.ts'),
      "export default { siteKey: 'us1_abc' };\n",
    );
    for (const action of ['new', 'edit']) {
      const { code, err } = await linked.run('drafts', action);
      expect(code).toBe(1);
      expect(err).toContain('https://app.stephook.com');
    }
  });
});

describe('the first version', () => {
  const marker = (key: string, element: string, more: Partial<PageMarker> = {}): PageMarker => ({
    key,
    element,
    state: 'visible',
    steps: [],
    ...more,
  });
  const PAGE = [
    marker('visit-form', '<form>', { steps: ['choose'] }),
    marker('day', '<input type="date">', { steps: ['fill'] }),
    marker('service', '<select>', { steps: ['fill', 'choose'], options: ['tyres', 'service'] }),
    marker('news', '<input type="checkbox">', { steps: ['fill', 'choose', 'click', 'confirm'] }),
    marker('pin', '<input type="password">', { steps: ['fill'], secret: true }),
    marker('help', '<a>', { steps: ['click', 'confirm'] }),
    marker('find', '<button>', { steps: ['click', 'confirm'] }),
    marker('book', '<button>', { steps: ['click', 'confirm'], state: 'hidden' }),
    marker('booked', '<p>', { state: 'hidden' }),
  ];

  it('is made of what the elements are', () => {
    expect(firstVersion(PAGE, 'create.appointment')).toEqual({
      start: 'visit-form',
      done: 'booked',
      steps: [
        { fill: 'day', schema: { type: 'string', format: 'date' } },
        { choose: 'service', schema: { type: 'string', enum: ['tyres', 'service'] } },
        { fill: 'news', schema: { type: 'boolean' } },
        { click: 'find' },
        { confirm: 'book' },
      ],
      leftOut: [
        { key: 'pin', why: 'a secret is for the visitor to type' },
        { key: 'help', why: 'it is a link' },
      ],
    });
    // One that changes nothing has nothing to confirm, and an answer to read.
    expect(firstVersion(PAGE, 'check.quote').steps.slice(-2)).toEqual([
      { click: 'book' },
      { read: 'booked', schema: { type: 'string' } },
    ]);
    expect(firstVersion([], 'check.quote')).toEqual({ steps: [], leftOut: [] });
  });

  it('puts the likely kinds of task first, and names the journey after what it does', () => {
    expect(intentsFor('Book a visit')[0]!.value).toBe('create.appointment');
    expect(intentsFor('Get a price')[0]!.value).toBe('check.quote');
    expect(intentsFor('Cancel my subscription')[0]!.value).toBe('cancel.subscription');
    expect(idFrom('Réserver une table !')).toBe('reserver-une-table');
    expect(idFrom('2 for 1')).toBe('for-1');
    expect(idFrom('予約')).toBe('my-journey');
  });

  it('writes values on one line and reads the same ones back', () => {
    for (const [values, type] of [
      [['a', 'b c'], 'string'],
      [['a, b', '[c'], 'string'],
      [[' a', ''], 'string'],
      [[1, 2.5], 'number'],
      [['1', 2, null], undefined],
    ] as const) {
      expect(listFrom(listText(values, type), type)).toEqual(values);
    }
  });
});
