import { z } from 'zod';
import { intents, type Intent } from '../intent';
import type { StepKind } from '../journey';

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

/** Markers, keys and step ids. No dots, so text keys stay unambiguous. */
export const NAME = /^[a-z][a-z0-9-]*$/;
export const JOURNEY_ID = /^[a-z][a-z0-9-]{1,62}$/;

const name = (description: string) => described(z.string().regex(NAME), description);
const words = z.string().min(1);

export const keyedText = z.union([
  words,
  z.strictObject({ default: words, markup: words.optional(), webmcp: words.optional() }),
]);
registry.add(keyedText, { id: 'keyedText' });

export const intentSchema = z.enum(intents as [Intent, ...Intent[]]);
registry.add(intentSchema, { id: 'intent' });

const argument = z.looseObject({
  title: z.string().optional(),
  description: z.string().optional(),
});
registry.add(argument, { $ref: META_SCHEMA });

const marked = z.strictObject({ marker: name('The value of a data-agent attribute.') });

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
  report: z.array(words).optional(),
});

export const doneByMarker = marked;
export const doneByResponse = z.strictObject({ response });

/** One strict object per step kind. `step` is what a branch holds. */
export function stepSchemas<T extends z.ZodType>(step: T) {
  const base = { id: name('Names the step.').optional(), timeout: z.int().positive().optional() };
  const argumentStep = { schema: argument, optional: z.boolean().optional(), ...base };
  return {
    fill: z.strictObject({ fill: name('Type into the marked field.'), ...argumentStep }),
    choose: z.strictObject({ choose: name('Pick from the marked list.'), ...argumentStep }),
    click: z.strictObject({ click: name('Click the marked element.'), ...base }),
    waitFor: z.strictObject({ waitFor: name('Wait for the marked element.'), ...base }),
    confirm: z.strictObject({
      confirm: name('Ask the person to approve.'),
      text: keyedText,
      required: z.boolean().optional(),
      ...base,
    }),
    takeOver: z.strictObject({
      takeOver: name('Hand control to the person. Ends the run.'),
      text: keyedText,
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
      read: name("Return the marked visible element's value to the agent."),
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
  const targets = z.array(z.enum(['markup', 'webmcp'])).min(1);
  registry.add(targets, { uniqueItems: true });
  return z.strictObject({
    $schema: z.string().optional(),
    id: described(z.string().regex(JOURNEY_ID), 'Never changes once published.'),
    intent: intentSchema,
    description: keyedText,
    title: keyedText.optional(),
    targets: targets.optional(),
    goal: z.strictObject({ start: marked, done }),
    steps: z.array(step).min(1),
  });
}

/** The schema of a stored journey. `journey.v0.json` is generated from it. */
export const journeySchema = journeyShape(anyStep, z.union([doneByMarker, doneByResponse]));

export function buildJsonSchema(): Record<string, unknown> {
  const { $schema, ...schema } = z.toJSONSchema(journeySchema, {
    target: 'draft-2020-12',
    metadata: registry,
  });
  return { $schema, $id: SCHEMA_ID, title: 'StepHook journey', ...schema };
}
