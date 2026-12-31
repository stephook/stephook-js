import {
  collectArgs,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
} from '@stephook/protocol';
import { CliError, type Context } from './context';

/** The values a journey is tried with. */

const DAY = 86_400_000;

/** A value to try an argument with, or `undefined` when only a person or the agent can say. */
export function exampleFor(schema: JsonSchema): unknown {
  const {
    examples,
    default: fallback,
    enum: choices,
    type,
    format,
    minimum,
  } = schema as JsonSchema & { examples?: unknown[]; default?: unknown; enum?: unknown[] };
  if (examples?.length) return examples[0];
  if (fallback !== undefined) return fallback;
  if (choices?.length) return choices[0];
  if (type === 'number' || type === 'integer') return minimum ?? 1;
  if (type === 'boolean') return true;
  if (schema.pattern !== undefined) return undefined;
  if (format === 'date') return new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10);
  if (format === 'time') return '10:00';
  if (format === 'email') return 'ada@example.com';
  return undefined;
}

/** The values to run with: those given, then an example for each one that is still needed. */
export function valuesFor(journey: JourneyData, given: string[] = []): Record<string, unknown> {
  const { properties, required } = collectArgs(journey);
  const names = Object.keys(properties);
  const values: Record<string, unknown> = {};
  for (const pair of given) {
    const at = pair.indexOf('=');
    const name = at < 0 ? pair : pair.slice(0, at);
    const schema = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (at < 1 || !schema) {
      throw new CliError(
        at < 1
          ? `--value is written name=value, not "${pair}".`
          : `The journey takes no value named "${name}". ${names.length > 0 ? `It takes ${names.join(', ')}.` : 'It takes none.'}`,
        2,
        'unknown_value',
      );
    }
    const text = pair.slice(at + 1);
    const { type } = schema;
    const number = type === 'number' || type === 'integer';
    if (number && (text.trim() === '' || Number.isNaN(Number(text)))) {
      throw new CliError(`${name} is a number, not "${text}".`, 2, 'wrong_value');
    }
    if (type === 'boolean' && text !== 'true' && text !== 'false') {
      throw new CliError(`${name} is true or false, not "${text}".`, 2, 'wrong_value');
    }
    values[name] = number ? Number(text) : type === 'boolean' ? text === 'true' : text;
  }
  const needed: string[] = [];
  for (const name of required) {
    if (name in values) continue;
    const value = exampleFor(properties[name]!);
    if (value === undefined) needed.push(name);
    else values[name] = value;
  }
  // A step inside a branch is needed only on its own path, and an optional one perhaps never. One the
  // page fills in from a variable is left to the page.
  for (const step of walkSteps(journey.steps)) {
    const name = stepId(step);
    const schema = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (!schema || name in values || required.includes(name) || step.variable !== undefined) {
      continue;
    }
    const value = exampleFor(schema);
    if (value !== undefined) values[name] = value;
  }
  if (needed.length > 0) {
    throw new CliError(
      `Give a value for ${needed.join(', ')}, such as ${needed.map((name) => `--value ${name}=…`).join(' ')}. An \`examples\` list in the step's schema is used when there is one.`,
      2,
      'values_needed',
    );
  }
  return values;
}

/** Asks a person for the values that were not given, with an example to take. As `name=value`. */
export async function askValues(
  ctx: Context,
  journey: JourneyData,
  given: readonly string[] = [],
): Promise<string[]> {
  const { properties, required } = collectArgs(journey);
  const named = new Set(given.map((pair) => pair.split('=', 1)[0]!));
  const asked: string[] = [];
  for (const step of walkSteps(journey.steps)) {
    const name = stepId(step);
    const schema = Object.hasOwn(properties, name) ? properties[name] : undefined;
    // One the page fills in is left to the page. A list or an object is written in the journey.
    if (schema === undefined || named.has(name) || step.variable !== undefined) continue;
    if (schema.type === 'array' || schema.type === 'object' || schema.type === 'null') continue;
    const value = await askValue(ctx, name, schema, required.includes(name));
    if (value !== '') asked.push(`${name}=${value}`);
  }
  return [...given, ...asked];
}

async function askValue(
  { prompt }: Context,
  name: string,
  schema: JsonSchema,
  isNeeded: boolean,
): Promise<string> {
  const example = exampleFor(schema);
  const about = schema.description ? `${name}: ${schema.description}` : name;
  if (schema.type === 'boolean') {
    return String(await prompt.confirm(about, example !== false));
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return prompt.select(
      about,
      [
        ...schema.enum.map((value) => ({ label: String(value), value: String(value) })),
        ...(isNeeded ? [] : [{ label: 'Leave it out', value: '' }]),
      ],
      { initial: String(example) },
    );
  }
  const isNumber = schema.type === 'number' || schema.type === 'integer';
  return prompt.text(isNeeded ? about : `${about} (not always needed)`, {
    ...(example === undefined ? {} : { initial: String(example) }),
    check: (typed) =>
      typed === ''
        ? isNeeded
          ? 'Type a value.'
          : undefined
        : isNumber && Number.isNaN(Number(typed))
          ? 'Type a number.'
          : undefined,
  });
}
