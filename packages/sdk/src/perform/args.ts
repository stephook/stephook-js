/** Checks a call's arguments before anything on the page is touched. The site checks them again. */
import { fitsPattern, isSecret, type ArgsSchema, type JsonSchema } from '@stephook/protocol';
import type { CallError } from './result';

const wrong = (argument: string, message: string): CallError => ({
  kind: 'invalid_arguments',
  argument,
  message,
});

/** What is wrong with one value, or nothing. Only the keywords an input field can have. */
export function problem(value: unknown, schema: JsonSchema): string | undefined {
  if (typeof value === 'object') return 'must be one value, not a list or an object';
  const text = String(value);
  if (schema.enum && !schema.enum.some((each) => String(each) === text)) {
    return `must be one of: ${schema.enum.join(', ')}`;
  }
  const { type, pattern, minLength = 0, maxLength = Infinity } = schema;
  if (type === 'boolean' && !/^(true|false)$/.test(text)) return 'must be true or false';
  if (type === 'number' || type === 'integer') {
    const { minimum = -Infinity, maximum = Infinity } = schema;
    const number = text.trim() === '' ? NaN : Number(text);
    if (!Number.isFinite(number)) return 'must be a number';
    if (type === 'integer' && !Number.isInteger(number)) return 'must be a whole number';
    if (number < minimum) return `must be at least ${minimum}`;
    if (number > maximum) return `must be at most ${maximum}`;
  }
  // A pattern typed in the dashboard runs on what a link or an agent sends: never on a long text,
  // so a pattern that backtracks badly can't hang the page.
  if (pattern !== undefined && text.length > PATTERN_INPUT_MAX) {
    return `must have at most ${PATTERN_INPUT_MAX} characters`;
  }
  if (pattern !== undefined && !fitsPattern(text, pattern)) {
    return `must match the pattern ${pattern}`;
  }
  if (text.length < minLength) return `must have at least ${minLength} characters`;
  if (text.length > maxLength) return `must have at most ${maxLength} characters`;
  return undefined;
}

/** The longest value a schema's `pattern` is tried on. */
export const PATTERN_INPUT_MAX = 1024;

export type Args = Record<string, unknown>;

/**
 * `isPast` says whether a step is behind the run already, so its argument may be left out.
 * `isFromSite` says whether only the page or the user fills a step in, so nobody else may.
 */
export function checkArgs(
  input: unknown,
  schema: ArgsSchema,
  isPast: (step: string) => boolean,
  isFromSite: (step: string) => boolean = () => false,
): { args: Args } | { error: CallError } {
  const args: Args = {};
  if (typeof input === 'object' && input !== null) {
    for (const [name, value] of Object.entries(input)) {
      if (!Object.hasOwn(schema.properties, name)) {
        return {
          error: wrong(
            name,
            isFromSite(name)
              ? `The site fills in "${name}". Call again without it.`
              : `There is no argument "${name}".`,
          ),
        };
      }
      // Some agents send null for an argument they leave out.
      if (value === undefined || value === null) continue;
      const why = problem(value, schema.properties[name]!);
      if (why !== undefined) return { error: wrong(name, `"${name}" ${why}.`) };
      args[name] = value;
    }
  }
  for (const name of schema.required) {
    if (args[name] === undefined && !isPast(name)) {
      return { error: wrong(name, `"${name}" is required.`) };
    }
  }
  return { args };
}

/** What a link's values could not be used for. Names only: never a value. */
export interface LinkLeft {
  /** Required arguments the link did not give. */
  missing: string[];
  /** Arguments whose value the journey does not take. */
  invalid: string[];
  /**
   * What a link never fills: a password, payment or one-time-code field, or one that only the page
   * fills in from a variable.
   */
  sensitive: string[];
  /** How many names the journey has no argument for. */
  unknown: number;
}

/**
 * A link's arguments: every value that is right is used, and the rest is left for the user. Unlike
 * `checkArgs`, nothing here stops the call.
 */
export function sortArgs(
  input: Record<string, unknown>,
  schema: ArgsSchema,
  isPast: (step: string) => boolean,
  isFromSite: (step: string) => boolean = () => false,
): { args: Args; left: LinkLeft } {
  const args: Args = {};
  const left: LinkLeft = { missing: [], invalid: [], sensitive: [], unknown: 0 };
  for (const [name, value] of Object.entries(input)) {
    const property = Object.hasOwn(schema.properties, name) ? schema.properties[name]! : undefined;
    if (isFromSite(name)) left.sensitive.push(name);
    else if (property === undefined) left.unknown++;
    // A schema can say so itself. The page says so too, once the field is there.
    else if (isSecret(property)) left.sensitive.push(name);
    else if (problem(value, property) !== undefined) left.invalid.push(name);
    else args[name] = value;
  }
  left.missing = schema.required.filter((name) => !Object.hasOwn(input, name) && !isPast(name));
  return { args, left };
}
