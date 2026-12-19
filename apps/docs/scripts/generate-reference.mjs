// Writes the format reference pages from the JSON Schemas that @stephook/protocol publishes, so a
// change to a schema changes its page with no hand edit. Run before `dev` and `build`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const schemas = fileURLToPath(new URL('../../../packages/protocol/schema/', import.meta.url));
const out = fileURLToPath(new URL('../src/content/docs/reference/schema/', import.meta.url));

const PAGES = [
  {
    file: 'journey',
    title: 'Journey format',
    description: 'Every field of a journey, generated from the published JSON Schema.',
    order: 1,
  },
  {
    file: 'settings',
    title: 'Settings format',
    description: 'Every field of the settings file, generated from the published JSON Schema.',
    order: 2,
  },
];

const cell = (text = '') => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');

/** Short name of a schema's type. */
function typeOf(schema, defs) {
  if (schema.$ref?.startsWith('#/$defs/'))
    return `[${schema.$ref.slice(8)}](#${schema.$ref.slice(8).toLowerCase()})`;
  if (schema.enum && schema.enum.length > 8) return `one of ${schema.enum.length} values`;
  if (schema.enum) return schema.enum.map((value) => `\`${JSON.stringify(value)}\``).join(' or ');
  if (schema.anyOf) return schema.anyOf.map((each) => typeOf(each, defs)).join(' or ');
  if (schema.type === 'array') return `array of ${typeOf(schema.items ?? {}, defs)}`;
  if (schema.type === 'object' && schema.additionalProperties && !schema.properties)
    return `object of ${typeOf(schema.additionalProperties, defs)}`;
  return schema.type ?? 'any';
}

/** One row per property, nested objects flattened into dotted names. */
function rows(schema, defs, prefix = '') {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).flatMap(([name, property]) => {
    const path = `${prefix}${name}`;
    const row = `| \`${path}\` | ${cell(typeOf(property, defs))} | ${required.has(name) ? 'yes' : ''} | ${cell(property.description)} |`;
    const nested =
      property.type === 'object' && property.properties ? rows(property, defs, `${path}.`) : [];
    return [row, ...nested];
  });
}

function table(schema, defs) {
  const lines = rows(schema, defs);
  if (!lines.length) return '';
  return ['| Field | Type | Required | Description |', '| --- | --- | --- | --- |', ...lines].join(
    '\n',
  );
}

function render({ title, description, order }, schema) {
  const defs = schema.$defs ?? {};
  const parts = [
    '---',
    `title: ${title}`,
    `description: ${description}`,
    'sidebar:',
    `  order: ${order}`,
    '---',
    '',
    `This page is generated from \`${schema.$id}\`. The format is \`v0\` and will change.`,
    '',
    table(schema, defs),
  ];
  for (const [name, def] of Object.entries(defs)) {
    parts.push('', `## ${name}`, '');
    if (def.description) parts.push(def.description, '');
    if (def.anyOf) {
      for (const variant of def.anyOf) {
        const kind = variant.required?.[0];
        if (kind) parts.push(`### \`${kind}\``, '');
        parts.push(table(variant, defs) || `Type: ${typeOf(variant, defs)}`, '');
      }
    } else {
      parts.push(table(def, defs) || `Type: ${typeOf(def, defs)}`);
    }
  }
  return `${parts
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

mkdirSync(out, { recursive: true });
for (const page of PAGES) {
  const schema = JSON.parse(readFileSync(`${schemas}${page.file}.v0.json`, 'utf8'));
  writeFileSync(`${out}${page.file}.md`, render(page, schema));
}
