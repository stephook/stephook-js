import { z } from 'zod';
import { journeyIdPattern, toolNamePattern, variableNamePattern } from '../identity';
import { intents, type Intent } from '../intent';
import { adapters, confirmLevels, type StepKind } from '../journey';

export const SCHEMA_ID = 'https://stephook.com/schemas/journey/v0.json';

// A registry of our own: Zod's global one is shared with whoever else uses the same Zod.
export const registry = z.registry<{
  id?: string;
  description?: string;
  uniqueItems?: boolean;
  $ref?: string;
}>();

/** An argument's schema is itself JSON Schema, and the published schema checks it as one. */
export const META_SCHEMA = 'https://json-schema.org/draft/2020-12/schema';

function described<T extends z.ZodType>(schema: T, description: string): T {
  registry.add(schema, { description });
  return schema;
}

/** Step ids. No dots, so text keys stay unambiguous. */
export const NAME = /^[a-z][a-z0-9-]*$/;
/** The value of a `data-stephook-key` attribute. */
export const KEY = /^[a-z0-9-]{1,64}$/;

const name = (description: string) => described(z.string().regex(NAME), description);
const key = () => z.string().regex(KEY);
/** A `data-stephook-value`: the public id of one item. */
export const markerValue = z.string().min(1).max(256);
/** A key, or a key and the value that picks one element among those that share it. */
const locator = (description: string) =>
  described(
    z.union([key(), z.strictObject({ key: key(), value: markerValue.optional() })]),
    description,
  );
const words = z.string().min(1);
/** A page's path: no query, no fragment, `*` for one segment. */
export const PAGE = /^\/[^?#\s]*$/;
const pageRef = z.strictObject({
  url: described(
    z.string().regex(PAGE).max(2048),
    "The page's path, such as /book/details. A * stands for one segment.",
  ),
});

export const intentSchema = z.enum(intents as [Intent, ...Intent[]]);
registry.add(intentSchema, { id: 'intent' });

/** A tool's name, as agents call it. */
export const toolName = z.string().regex(toolNamePattern);
registry.add(toolName, {
  id: 'toolName',
  description: 'Letters, digits and underscores, starting with a letter, at most 64.',
});

/** What a tool does, in the user's words. Agents read it to decide when to use it. */
export const toolDescription = z.string().min(1).max(1024);
registry.add(toolDescription, { id: 'toolDescription' });

export const argument = z.looseObject({
  title: z.string().optional(),
  description: z.string().optional(),
});
registry.add(argument, { $ref: META_SCHEMA });

const marked = z.strictObject({
  marker: described(key(), 'The value of a data-stephook-key attribute.'),
});

const response = z.strictObject({
  url: words,
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).optional(),
  status: z.int().min(100).max(599).optional(),
  match: z
    .union([
      z.strictObject({ path: words, exists: z.boolean().optional() }),
      z.strictObject({
        path: words,
        equals: z.union([z.string(), z.number(), z.boolean(), z.null()]),
      }),
    ])
    .optional(),
  report: described(
    z.array(words).max(8),
    'Fields of the response to send with the run: each a single value, such as an id. At most 8.',
  ).optional(),
});

export const doneByMarker = marked;
export const doneByResponse = z.strictObject({ response });

/** One strict object per step kind. `step` is what a branch holds. */
export function stepSchemas<T extends z.ZodType>(step: T) {
  const base = {
    id: name('Names the step.').optional(),
    timeout: z.int().positive().optional(),
    maxGap: described(
      z.int().positive(),
      'Milliseconds with nothing happening on the page, at this step, before the run is abandoned as stale. Defaults by kind.',
    ).optional(),
  };
  const argumentStep = {
    schema: argument,
    optional: z.boolean().optional(),
    variable: described(
      z.string().regex(variableNamePattern),
      "The name of a variable the page sets with stephook.setVariable. The step takes its value and is not an argument: a link's value for it is left out.",
    ).optional(),
    override: described(
      z.boolean(),
      'With variable: a link or an agent may give another value, and theirs is then used.',
    ).optional(),
    ...base,
  };
  return {
    fill: z.strictObject({ fill: locator('Type into the marked field.'), ...argumentStep }),
    choose: z.strictObject({
      choose: locator('Pick from the marked list.'),
      from: described(
        z.string().regex(NAME).max(63),
        'The id of a catalog. The argument is the public id of one of its items, and the option picked is the one whose data-stephook-value is that id.',
      ).optional(),
      ...argumentStep,
    }),
    click: z.strictObject({ click: locator('Click the marked element.'), ...base }),
    waitFor: z.strictObject({
      waitFor: z.union([locator('Wait for the marked element.'), pageRef]),
      ...base,
    }),
    confirm: z.strictObject({
      confirm: locator("The user approves on the site's own control with this marker."),
      required: z.boolean().optional(),
      level: described(
        z.enum(confirmLevels),
        "How the site's control confirms. Defaults to ask.",
      ).optional(),
      approved: described(
        key(),
        'With level out-of-band: the marker of the element the site shows once the user has approved elsewhere. The step is approved when it appears.',
      ).optional(),
      ...base,
    }),
    branch: z.strictObject({
      branch: described(
        z.array(z.strictObject({ when: marked, steps: z.array(step) })).min(1),
        'Run the steps of the first marker to appear.',
      ),
      ...base,
    }),
    read: z.strictObject({
      read: locator("Return the marked visible element's value to the caller."),
      schema: argument.optional(),
      optional: z.boolean().optional(),
      ...base,
    }),
  } satisfies Record<StepKind, z.ZodType>;
}

const anyStep: z.ZodType = z.lazy(() => z.union(Object.values(stepSchemas(anyStep))));
registry.add(anyStep, { id: 'step' });

/** The whole journey but for its steps and its goal's done condition, checked one by one. */
export function journeyShape<S extends z.ZodType, D extends z.ZodType>(step: S, done: D) {
  const expose = z.array(z.enum(adapters));
  registry.add(expose, {
    uniqueItems: true,
    description:
      'The adapters that offer the journey as a tool. Defaults to none: the journey is observed only.',
  });
  return z.strictObject({
    $schema: z.string().optional(),
    id: described(z.string().regex(journeyIdPattern), 'Never changes once published.'),
    intent: intentSchema,
    title: described(z.string().min(1), 'A short name for people. Never the tool name.').optional(),
    tool: described(
      z.strictObject({ name: toolName, description: toolDescription }),
      'How agents find and call the journey as a tool. Needed when expose lists an adapter.',
    ).optional(),
    expose: expose.optional(),
    start: described(
      z.string().regex(PAGE).max(2048),
      'The path of the page the journey starts on, such as /book. A * stands for one segment. Needed when expose lists url. With it, agents are offered the tool only on this page and while a run goes on.',
    ).optional(),
    goal: z.strictObject({ start: marked, done }),
    steps: z.array(step).min(1),
  });
}

/** The schema of a stored journey. `journey.v0.json` is generated from it. */
export const journeySchema = journeyShape(anyStep, z.union([doneByMarker, doneByResponse]));

/** A published schema: JSON Schema 2020-12 generated from a Zod one. */
export function toPublished(source: z.ZodType, id: string, title: string): Record<string, unknown> {
  const { $schema, ...schema } = z.toJSONSchema(source, {
    target: 'draft-2020-12',
    metadata: registry,
  });
  return { $schema, $id: id, title, ...schema };
}

export function buildJsonSchema(): Record<string, unknown> {
  return {
    ...toPublished(journeySchema, SCHEMA_ID, 'StepHook journey'),
    // What Zod can't say: a journey offered as a tool has to say what the tool is.
    if: { required: ['expose'], properties: { expose: { contains: { enum: [...adapters] } } } },
    then: { required: ['tool'] },
    // And one offered by link has to say which page it starts on.
    allOf: [
      {
        if: { required: ['expose'], properties: { expose: { contains: { const: 'url' } } } },
        then: { required: ['start'] },
      },
    ],
  };
}
