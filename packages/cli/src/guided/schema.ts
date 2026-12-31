import type { JsonSchema } from '@stephook/protocol';
import type { PageMarker } from '@stephook/sdk/testing';
import { put } from './draft';
import { askNumber, topicChoices, type Session, type Topic } from './session';
import { listFrom, listText, textOf, valueFrom, wrongWith, type ValueType } from './values';

/** The questions on a value: what it is, what it may be, and what an agent reads about it. */

type Kind = Pick<JsonSchema, 'type' | 'format'>;

const KINDS: readonly { label: string; is: Kind }[] = [
  { label: 'Text', is: { type: 'string' } },
  { label: 'A date', is: { type: 'string', format: 'date' } },
  { label: 'A time', is: { type: 'string', format: 'time' } },
  { label: 'A date and time', is: { type: 'string', format: 'date-time' } },
  { label: 'An email address', is: { type: 'string', format: 'email' } },
  { label: 'A web address', is: { type: 'string', format: 'uri' } },
  { label: 'A number', is: { type: 'number' } },
  { label: 'A whole number', is: { type: 'integer' } },
  { label: 'Yes or no', is: { type: 'boolean' } },
  { label: 'A secret, such as a password', is: { type: 'string', format: 'password' } },
  { label: 'A list, as JSON', is: { type: 'array' } },
  { label: 'An object, as JSON', is: { type: 'object' } },
  { label: 'Nothing (null)', is: { type: 'null' } },
];

const kindOf = ({ type, format }: JsonSchema) =>
  KINDS.find(({ is }) => is.type === type && is.format === format);

/** What a page's field takes, as far as its element says. */
export function schemaFor(marker: PageMarker | undefined): JsonSchema | undefined {
  if (marker === undefined) return undefined;
  const { element, options = [], moreOptions, ids } = marker;
  const type = /type="([^"]*)"/.exec(element)?.[1];
  if (options.length > 0) {
    // A list that was cut short, or an option that was, is no list to hold an agent to.
    const isWhole = moreOptions === undefined && !options.some((each) => each.endsWith('…'));
    return { type: 'string', ...(isWhole ? { enum: options } : { examples: [options[0]] }) };
  }
  if (ids !== undefined && ids.length > 0) return { type: 'string', examples: [ids[0]] };
  if (marker.secret) return { type: 'string', format: 'password' };
  switch (type) {
    case 'number':
    case 'range':
      return { type: 'number' };
    case 'checkbox':
      return { type: 'boolean' };
    case 'date':
    case 'time':
    case 'email':
      return { type: 'string', format: type };
    case 'url':
      return { type: 'string', format: 'uri' };
    default:
      return { type: 'string' };
  }
}

export async function askKind({ ctx }: Session, schema: JsonSchema): Promise<void> {
  const other = 'other';
  const now = kindOf(schema);
  const picked = await ctx.prompt.select<(typeof KINDS)[number] | typeof other>(
    'What kind of value is it?',
    [
      ...KINDS.map((kind) => ({ label: kind.label, value: kind })),
      { label: 'Text in another format, by its JSON Schema name', value: other },
    ],
    { initial: now ?? (schema.format === undefined ? undefined : other) },
  );
  if (picked === other) {
    schema.type = 'string';
    put(
      schema,
      'format',
      await ctx.prompt.text('The name of the format', {
        value: schema.format,
        hint: 'such as uuid',
      }),
    );
    return;
  }
  if (picked === now) return;
  if (picked.is.type !== schema.type) {
    // What was said of another type of value says nothing of this one.
    for (const said of ['enum', 'examples', 'default', ...LIMITS]) delete schema[said];
  }
  schema.type = picked.is.type!;
  put(schema, 'format', picked.is.format);
}

const LIMITS = ['pattern', 'minLength', 'maxLength', 'minimum', 'maximum'] as const;

const isText = ({ type }: JsonSchema) => type === 'string' || type === undefined;
const isNumber = ({ type }: JsonSchema) => type === 'number' || type === 'integer';
const isPattern = (typed: string) => new RegExp(typed, 'u');
const examplesOf = (schema: JsonSchema) => schema.examples as unknown[] | undefined;

/** A limit that is a number. */
const limit = (
  label: string,
  field: 'minLength' | 'maxLength' | 'minimum' | 'maximum',
): Topic<JsonSchema> => ({
  label,
  covers: [field],
  when: field.endsWith('Length') ? isText : isNumber,
  now: (schema) => schema[field]?.toString(),
  ask: async (session, schema) =>
    put(
      schema,
      field,
      await askNumber(session, `${label}?`, schema[field], {
        ...(field.endsWith('Length') ? { min: 0 } : { whole: schema.type === 'integer' }),
        empty: 'for no limit',
      }),
    ),
});

export const DESCRIPTION: Topic<JsonSchema> = {
  label: 'What an agent should know about it',
  covers: ['description'],
  now: ({ description }) => description,
  ask: async ({ ctx }, schema) =>
    put(
      schema,
      'description',
      await ctx.prompt.text('What should an agent know about it?', { value: schema.description }),
    ),
};

export const VALUE_TOPICS: readonly Topic<JsonSchema>[] = [
  {
    label: 'What kind of value it is',
    covers: ['type', 'format'],
    now: (schema) => kindOf(schema)?.label ?? schema.format ?? schema.type,
    ask: askKind,
  },
  {
    label: 'The choices there are',
    covers: ['enum'],
    now: (schema) => schema.enum && listText(schema.enum, schema.type),
    ask: ({ ctx }, schema) =>
      askList(
        'Which values can it be? Put commas between them, or leave it empty for any value.',
        schema.enum,
        schema.type,
        (values) => put(schema, 'enum', values),
        ctx,
      ),
  },
  {
    label: 'An example',
    covers: ['examples'],
    now: (schema) => examplesOf(schema) && listText(examplesOf(schema), schema.type),
    ask: ({ ctx }, schema) =>
      askList(
        'What is an example? `stephook try` uses the first one. Put commas between several.',
        examplesOf(schema),
        schema.type,
        (values) => put(schema, 'examples', values),
        ctx,
      ),
  },
  {
    label: 'The usual value',
    covers: ['default'],
    now: (schema) => textOf(schema.default) || undefined,
    ask: async ({ ctx }, schema) => {
      const read = (typed: string) => valueFrom(typed, schema.type);
      const typed = await ctx.prompt.text(
        'Which value is usual? Agents read it. Leave it empty for none.',
        { value: textOf(schema.default), check: wrongWith(read) },
      );
      // `false` is a usual value too, which `put` would take out.
      if (typed === '') delete schema.default;
      else schema.default = read(typed);
    },
  },
  limit('The fewest characters', 'minLength'),
  limit('The most characters', 'maxLength'),
  limit('The smallest number', 'minimum'),
  limit('The largest number', 'maximum'),
  {
    label: 'A pattern it has to fit',
    covers: ['pattern'],
    when: isText,
    now: ({ pattern }) => pattern,
    ask: async ({ ctx }, schema) => {
      const pattern = await ctx.prompt.text(
        'Which regular expression does it have to fit? Leave it empty for none.',
        {
          value: schema.pattern,
          hint: 'such as ^\\d{5}$',
          check: (typed) =>
            wrongWith(isPattern)(typed) && 'That is not a regular expression with the `u` flag.',
        },
      );
      put(schema, 'pattern', pattern);
      if (pattern === '') return;
      const tried = await ctx.prompt.text(
        'Type a value to see if it fits. Leave it empty to skip.',
      );
      if (tried !== '') {
        ctx.out(
          isPattern(pattern).test(tried)
            ? `"${tried}" fits.`
            : `"${tried}" does not fit ${pattern}.`,
        );
      }
    },
  },
  {
    label: 'A short name for it',
    covers: ['title'],
    now: ({ title }) => title,
    ask: async ({ ctx }, schema) =>
      put(
        schema,
        'title',
        await ctx.prompt.text('A short name for the value, for agents. Leave it empty for none.', {
          value: schema.title,
        }),
      ),
  },
];

async function askList(
  message: string,
  now: readonly unknown[] | undefined,
  type: ValueType | undefined,
  set: (values: unknown[] | undefined) => void,
  ctx: Session['ctx'],
): Promise<void> {
  const read = (typed: string) => listFrom(typed, type);
  const typed = await ctx.prompt.text(message, {
    value: listText(now, type),
    check: wrongWith(read),
  });
  set(typed === '' ? undefined : read(typed));
}

/** Asks about the values, one thing after another, until the person is done. */
export async function askValues(session: Session, schema: JsonSchema): Promise<void> {
  for (;;) {
    const topic = await session.ctx.prompt.select<Topic<JsonSchema> | undefined>(
      'What about the value?',
      [...topicChoices(VALUE_TOPICS, schema), { label: 'Done', value: undefined }],
    );
    if (topic === undefined) return;
    await topic.ask(session, schema);
  }
}
