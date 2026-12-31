import type { JsonSchema } from '@stephook/protocol';

/** Values as a person types them, and as a journey stores them. */

export type ValueType = NonNullable<JsonSchema['type']>;

/** Reads what was typed as a value of this type. Throws a sentence when it is none. */
export function valueFrom(typed: string, type: ValueType | undefined): unknown {
  switch (type) {
    case 'number':
    case 'integer': {
      const value = Number(typed);
      if (typed.trim() === '' || !Number.isFinite(value)) {
        throw new Error(`"${typed}" is not a number.`);
      }
      if (type === 'integer' && !Number.isInteger(value)) {
        throw new Error(`"${typed}" is not a whole number.`);
      }
      return value;
    }
    case 'boolean':
      if (/^(true|yes)$/i.test(typed)) return true;
      if (/^(false|no)$/i.test(typed)) return false;
      throw new Error('Type yes or no.');
    case 'null':
      return null;
    case 'array':
    case 'object':
      return parsed(typed);
    default:
      return typed;
  }
}

function parsed(typed: string): unknown {
  try {
    return JSON.parse(typed);
  } catch {
    throw new Error('That is not valid JSON.');
  }
}

const isPlain = (value: unknown, type: ValueType | undefined) =>
  type === 'number' || type === 'integer'
    ? typeof value === 'number'
    : typeof value === 'string' && value !== '' && value === value.trim() && !/^\[|,/.test(value);

/** One value as a line to change. Text that is stored as something else is written as JSON. */
export const textOf = (value: unknown): string =>
  value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);

/** Several values on one line: with commas, or as a JSON list where commas can't say it. */
export const listText = (values: readonly unknown[] = [], type?: ValueType): string =>
  values.every((value) => isPlain(value, type)) ? values.join(', ') : JSON.stringify(values);

/** Reads such a line back. */
export function listFrom(typed: string, type?: ValueType): unknown[] {
  if (typed.startsWith('[')) return parsed(typed) as unknown[];
  return typed
    .split(',')
    .map((each) => each.trim())
    .filter((each) => each !== '')
    .map((each) => valueFrom(each, type));
}

/** What is wrong with an answer, from a function that reads it. */
export const wrongWith =
  (read: (typed: string) => unknown) =>
  (typed: string): string | undefined => {
    if (typed === '') return undefined;
    try {
      read(typed);
      return undefined;
    } catch (error) {
      return (error as Error).message;
    }
  };
