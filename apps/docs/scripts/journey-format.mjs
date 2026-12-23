// Turns the published journey format (`@stephook/protocol/journey.v0.json`) into the journey format
// reference page. The page says nothing the format does not: change the format, then run
// `pnpm --filter @stephook/docs journey-format`.
import { format, resolveConfig } from 'prettier';

const code = (value) => `\`${String(value)}\``;
const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');

/** The definition a `$ref` of this document points at. */
const resolve = (schema, field) =>
  field.$ref?.startsWith('#/$defs/') ? schema.$defs[field.$ref.split('/').at(-1)] : undefined;

/** The first branch of a choice that is an object, or the schema itself. */
const objectOf = (field) => (field.anyOf ? field.anyOf.find((each) => each.properties) : field);

/** What a field may hold, in words. */
function holds(schema, field) {
  const shared = resolve(schema, field);
  if (field.$ref?.endsWith('/intent')) return 'An intent';
  if (shared) return field.$ref.endsWith('/step') ? 'A step' : holds(schema, shared);
  if (field.anyOf) {
    const words = field.anyOf.map((each) => holds(schema, each));
    return [...new Set(words)].join(', or ');
  }
  if (field.$ref) return 'A JSON Schema';
  if (field.const !== undefined) return code(field.const);
  if (field.enum) return field.enum.map(code).join(', ');
  if (field.type === 'boolean') return '`true` or `false`';
  if (field.type === 'integer') return 'A whole number';
  if (field.type === 'array') {
    const item = field.items ? holds(schema, field.items) : 'values';
    return `A list of: ${item}`;
  }
  if (field.type === 'object') {
    const keys = Object.keys(field.properties ?? {});
    return keys.length > 0 ? `An object with ${keys.map(code).join(', ')}` : 'An object';
  }
  if (field.type === 'string') {
    if (field.pattern) return 'A name';
    return field.maxLength ? `Text, at most ${field.maxLength} characters` : 'Text';
  }
  return 'Any value';
}

/** The fields of an object schema, as a table. */
function table(schema, object, skip = []) {
  const required = object.required ?? [];
  const rows = Object.entries(object.properties)
    .filter(([name]) => !skip.includes(name))
    .map(([name, field]) => {
      const says = field.description ?? resolve(schema, field)?.description ?? '';
      return `| ${code(name)} | ${required.includes(name) ? 'Required' : 'Optional'} | ${cell(holds(schema, field))} | ${cell(says)} |`;
    });
  return [
    '| Field | | Holds | What it says |',
    '| ----- | - | ----- | ------------ |',
    ...rows,
  ].join('\n');
}

/** The journey format reference page for this format, laid out as the other pages are. */
export async function journeyFormatPage(schema, file) {
  const options = await resolveConfig(file);
  return format(page(schema), { ...options, filepath: file });
}

function page(schema) {
  const version = schema.$id.match(/v(\d+)\.json$/)[1];
  const steps = schema.$defs.step.anyOf.map((step) => {
    const [kind] = Object.keys(step.properties);
    return { kind, step, says: step.properties[kind].description ?? '' };
  });
  const goal = schema.properties.goal;
  const done = goal.properties.done.anyOf;

  const stepSections = steps.map(
    ({ kind, step, says }) => `### ${code(kind)}\n\n${says}\n\n${table(schema, step, [])}`,
  );

  return `---
title: Journey format
description: Every field of a journey, and of each kind of step.
sidebar:
  order: 1
---

<!-- Generated from the journey format by scripts/build-journey-format.mjs. Do not edit this page by hand. -->

A journey is data: a JSON file that says what a task on your site is, step by step. It holds no
code. The product team builds it in StepHook, and your pages carry the markers it points at.

This page lists version ${version} of the journey format. It is generated from the JSON Schema that
\`@stephook/protocol\` publishes as \`journey.v${version}.json\`, which is also what StepHook checks a
journey against. A journey with a field that is not listed here is refused.

## A journey

${table(schema, schema, ['$schema'])}

## The goal

${goal.description ?? 'What the journey is for, and how a run is told to have met it.'}

${table(schema, goal, [])}

\`done\` is one of two shapes. A marker that appears on the page:

${table(schema, objectOf({ anyOf: done.filter((each) => each.properties.marker) }), [])}

Or a response the site's server gives:

${table(schema, done.find((each) => each.properties.response).properties.response, [])}

## Steps

A step has exactly one of these kinds, and the fields beside it.

${stepSections.join('\n\n')}

## Names that stay

A released field name, and the values a field may hold, are never renamed or removed. The format
is \`v${version}\` and will change before 1.0.
`;
}
