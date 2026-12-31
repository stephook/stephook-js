// Turns the published event format (`@stephook/protocol/event.v1.json`) into the events reference
// page. The page says nothing the format does not: change the format, then run
// `pnpm --filter @stephook/docs events`.
import { format, resolveConfig } from 'prettier';

/** The fields every event has, in the order the page lists them. */
const forAll = (kinds) => {
  const [first, ...rest] = kinds;
  return Object.keys(first.properties).filter(
    (name) =>
      name !== 'type' &&
      rest.every(
        (kind) =>
          JSON.stringify(kind.properties[name]) === JSON.stringify(first.properties[name]) &&
          kind.required.includes(name) === first.required.includes(name),
      ),
  );
};

/** What the format keeps so that stored events stay valid, and the SDK no longer sends. */
export const retiredTypes = ['partial_fill', 'unknown_journey', 'link_ignored', 'link_performed'];
const retiredChannel = 'url';
export const retiredWords = ', url (a link)';

const code = (value) => `\`${String(value)}\``;
const list = (values) => values.map(code).join(', ');

/** What a field may hold, in words. */
function values(field) {
  if (field.$ref) return field.$ref.endsWith('/intent') ? 'An intent' : 'A tool name';
  if (field.anyOf) return field.anyOf.map(values).join(', or ');
  if (field.const !== undefined) return code(field.const);
  if (field.enum) return list(field.enum.filter((value) => value !== retiredChannel));
  if (field.type === 'boolean') return '`true` or `false`';
  if (field.type === 'integer') return 'A whole number';
  if (field.type === 'array') return 'A list of names';
  if (field.type === 'object') return 'An object';
  if (field.pattern === '^[0-9a-f]{64}$') return '64 hexadecimal characters';
  if (field.pattern) return 'A name';
  return `Text, at most ${field.maxLength} characters`;
}

const cell = (text) => String(text).replaceAll(retiredWords, '').replaceAll('|', '\\|');

function table(schema, properties, required, names) {
  const rows = names.map((name) => {
    const field = properties[name];
    // A field that points at a shared definition says what the definition says.
    const shared = field.$ref ? schema.$defs[field.$ref.split('/').at(-1)] : undefined;
    const says = field.description ?? shared?.description ?? '';
    const always = required.includes(name) ? 'Always' : 'When it applies';
    return `| ${code(name)} | ${always} | ${cell(values(field))} | ${cell(says)} |`;
  });
  return [
    '| Field | Present | Holds | What it says |',
    '| ----- | ------- | ----- | ------------ |',
    ...rows,
  ].join('\n');
}

/** The events reference page for this format, laid out as the repository's other pages are. */
export async function eventsPage(schema, file) {
  const options = await resolveConfig(file);
  return format(page(schema), { ...options, filepath: file });
}

function page(schema) {
  const kinds = schema.oneOf.filter((kind) => !retiredTypes.includes(kind.properties.type.const));
  const shared = forAll(kinds);
  const version = kinds[0].properties.schemaVersion.const;

  const sections = kinds.map((kind) => {
    const type = kind.properties.type.const;
    const own = Object.keys(kind.properties).filter(
      (name) => name !== 'type' && !shared.includes(name),
    );
    return `## ${code(type)}\n\n${kind.description}\n\n${table(schema, kind.properties, kind.required, own)}`;
  });

  return `---
title: Events
description: Every event the SDK raises, and each field it holds.
sidebar:
  order: 5
---

<!-- Generated from the event format by scripts/build-events.mjs. Do not edit this page by hand. -->

A journey raises events on the page as it is walked. Your own code hears them with
\`stephook.on\`. When the SDK has a site key, the same events go to StepHook in batches, so the
product team can learn where a journey goes wrong. Without a site key they go nowhere else.

This page lists version ${version} of the event format. It is generated from the JSON Schema that
\`@stephook/protocol\` publishes as \`event.v${version}.json\`, which is also what StepHook checks each
event against. An event with a field that is not listed here is refused.

No event holds what a person typed or what the page showed. The one exception is
\`report\` on \`run_ended\`: the fields of a response that the journey's goal names.

## Every event

Each event has a \`type\`, which is one of ${list(kinds.map((kind) => kind.properties.type.const))}.
It also has these fields.

${table(schema, kinds[0].properties, kinds[0].required, shared)}

A handler on the page also gets \`error\` on \`sdk_error\` and \`connection\` when something was
thrown. It can hold anything, so it stays on the page. StepHook receives only \`thrown\`.

${sections.join('\n\n')}

## Names that stay

Event types, field names and the values a field may hold are stored with every event. A released
one is never renamed or removed, so the JSON Schema also lists a few that the SDK no longer sends. The version goes up when a field's meaning changes or a field
goes. A new type or a new optional field needs no new version.
`;
}
