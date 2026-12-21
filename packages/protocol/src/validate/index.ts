import { z } from 'zod';
import { validateBundle as checkBundle, type BundleValidation } from './bundle';
import { toStepData } from '../data';
import { stepKinds, type JourneyData, type Step, type StepData, type StepKind } from '../journey';
import { kindsOf } from '../walk';
import { metaSchema } from './meta';
import {
  adviseLink,
  adviseSteps,
  checkLinkRules,
  checkRules,
  type LocatedStep,
  type ValidationError,
} from './rules';
import { doneByMarker, doneByResponse, journeyShape, KEY, PAGE, stepSchemas } from './schema';

export { buildMachineJsonSchema, MACHINE_SCHEMA_ID, machineSchema } from './machine';
export { buildJsonSchema, intentSchema, journeySchema, SCHEMA_ID } from './schema';
export {
  BRIEF_SCHEMA_ID,
  briefSchema,
  buildBriefJsonSchema,
  buildBundleJsonSchema,
  BUNDLE_SCHEMA_ID,
  bundleSchema,
  settingsSchema,
  validateCatalog,
  type BundleValidation,
  type CatalogValidation,
} from './bundle';
export {
  buildEventJsonSchema,
  EVENT_SCHEMA_ID,
  eventBatchSchema,
  eventSchema,
  validateEvent,
  validateEventBatch,
  type BatchValidation,
  type EventValidation,
} from './event';
export type { ValidationError } from './rules';

export type ValidationResult =
  | {
      ok: true;
      journey: JourneyData;
      /** The journey is valid, but these are worth fixing. */
      warnings: ValidationError[];
    }
  | { ok: false; errors: ValidationError[] };

const shell = journeyShape(z.unknown(), z.unknown());
const shallow = stepSchemas(z.unknown());

type Path = readonly PropertyKey[];

const at = (base: string, path: Path) =>
  path.reduce<string>(
    (out, key) => out + (typeof key === 'number' ? `[${key}]` : `.${String(key)}`),
    base,
  );

const valueAt = (root: unknown, path: Path) =>
  path.reduce<unknown>(
    (value, key) => (value as Record<PropertyKey, unknown> | undefined)?.[key],
    root,
  );

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Turns one Zod issue into a plain-language one. */
function explain(issue: z.core.$ZodIssue, root: unknown, base: string): ValidationError {
  const path = at(base, issue.path);
  const value = valueAt(root, issue.path);
  const field = String(issue.path.at(-1) ?? '');
  const say = (message: string) => ({ path, message });

  if (issue.code === 'unrecognized_keys') {
    const retired = issue.keys.map((key) => removed(base, issue.path, key, value));
    const known = retired.filter((message) => message !== undefined);
    if (known.length > 0) return say(known.join(' '));
    return say(`Unknown field: ${issue.keys.map((key) => `"${key}"`).join(', ')}.`);
  }
  if (value === undefined) return say(`Missing "${field}".`);
  if (field === 'intent') {
    return say(`"${String(value)}" is not an intent. Use a value such as check.quote.`);
  }
  // An argument's schema has a plain `description` and `title`, which fall through to Zod's
  // message.
  const journeyField = base === '$' && issue.path.length === 1;
  const toolField = base === '$' && issue.path.length === 2 && issue.path[0] === 'tool';
  if ((journeyField && field === 'title') || (toolField && field === 'description')) {
    return say('Use a string of text.');
  }
  if (field === 'match') return say('Use { path, exists? } or { path, equals }.');
  if (toolField && field === 'name') {
    return say('Use up to 64 letters, numbers and underscores, starting with a letter.');
  }
  if (field === 'marker' && issue.code === 'invalid_format') return say(BAD_KEY);
  if (issue.code === 'invalid_format') {
    return say(
      base === '$' && field === 'id'
        ? 'Use 2 to 63 lowercase letters, numbers and hyphens, starting with a letter.'
        : 'Use lowercase letters, numbers and hyphens, starting with a letter.',
    );
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return say(`Use at most ${String(issue.maximum)} characters.`);
  }
  if (issue.code === 'too_small') {
    return say(issue.origin === 'array' ? 'Add at least one item.' : 'This value is too small.');
  }
  return say(`${issue.message}.`);
}

/** What to use instead of a field the format no longer has. */
function removed(base: string, path: Path, key: string, at: unknown): string | undefined {
  const atJourney = base === '$' && path.length === 0;
  if (atJourney && key === 'description') {
    return 'There is no top-level `description`: put what agents read in `tool.description`.';
  }
  if (atJourney && key === 'toolName') return 'There is no `toolName`: use `tool.name`.';
  if (RETIRED_LOCATORS.includes(key)) return NO_OTHER_LOCATOR;
  if (key === 'text' && isObject(at) && at.confirm !== undefined) {
    return "A `confirm` has no `text`: the site's own control says what the user confirms.";
  }
  return undefined;
}

const BAD_KEY =
  'Use the value of a `data-stephook-key` attribute: 1 to 64 lowercase letters, digits and hyphens.';

/** The ways of finding an element that the format no longer has. */
const RETIRED_LOCATORS = ['role', 'name', 'step', 'data-step', 'agent', 'data-agent', 'selector'];

const NO_OTHER_LOCATOR =
  "An element is found only by its marker: put `data-stephook-key` on the element and use that key here, such as `book-date`. Where a key repeats, use `{ key, value }` with the element's `data-stephook-value`.";

/** What is wrong with the way a step names its element, or nothing. */
function locatorProblem(locator: unknown, kind: StepKind): ValidationError[] {
  const bad = (path: string, message: string) => [{ path, message }];
  if (typeof locator === 'string') return KEY.test(locator) ? [] : bad('', BAD_KEY);
  if (!isObject(locator)) return bad('', NO_OTHER_LOCATOR);
  if (kind === 'waitFor' && Object.keys(locator).join() === 'url') {
    const { url } = locator;
    return typeof url === 'string' && PAGE.test(url) && url.length <= 2048
      ? []
      : bad('.url', "Use the page's path, such as `/book/details`, with no query or fragment.");
  }
  const unknown = Object.keys(locator).filter((field) => field !== 'key' && field !== 'value');
  if (unknown.length > 0) {
    return bad(
      '',
      unknown.some((field) => RETIRED_LOCATORS.includes(field))
        ? NO_OTHER_LOCATOR
        : `Unknown field: ${unknown.map((field) => `"${field}"`).join(', ')}. Use { key, value? }.`,
    );
  }
  if (typeof locator.key !== 'string') return bad('.key', 'Missing "key".');
  if (!KEY.test(locator.key)) return bad('.key', BAD_KEY);
  const { value } = locator;
  if (value !== undefined && (typeof value !== 'string' || value === '' || value.length > 256)) {
    return bad(
      '.value',
      'Use the value of a `data-stephook-value` attribute, at most 256 characters.',
    );
  }
  return [];
}

const NO_TAKE_OVER =
  "There is no `takeOver` step. A step only the account holder can pass is a `confirm` on the site's own control, with a `level`.";

function check(schema: z.ZodType, value: unknown, base: string): ValidationError[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => explain(issue, value, base));
}

/**
 * Checks an argument's schema against the JSON Schema 2020-12 meta-schema: it becomes the
 * agent's input schema.
 */
function checkArgument(schema: unknown, base: string): ValidationError[] {
  const { error } = metaSchema.safeParse(schema);
  return (error?.issues ?? []).map(({ path, message }) => ({
    path: at(base, path),
    message: `Not valid JSON Schema: ${message}.`,
  }));
}

interface Walk {
  errors: ValidationError[];
  steps: LocatedStep[];
}

/** Checks each step against its own kind, so an error names the kind's fields. */
function walk(list: unknown[], base: string, out: Walk): unknown[] {
  return list.map((input, index) => {
    const path = `${base}[${index}]`;
    const fail = (message: string) => {
      out.errors.push({ path, message });
      return input;
    };
    if (!isObject(input)) return fail('A step is an object.');
    if ('takeOver' in input) return fail(NO_TAKE_OVER);

    const kinds = kindsOf(input);
    const [kind] = kinds;
    if (!kind) return fail(`Unknown step kind: use one of ${stepKinds.join(', ')}.`);
    if (kinds.length > 1) return fail(`A step has one kind, not ${kinds.join(' and ')}.`);

    let step: Record<string, unknown>;
    try {
      step = toStepData(input as unknown as Step) as unknown as Record<string, unknown>;
    } catch (error) {
      return fail((error as Error).message);
    }

    const named =
      kind === 'branch'
        ? []
        : locatorProblem(step[kind], kind).map((each) => ({
            path: `${path}.${kind}${each.path}`,
            message: each.message,
          }));
    if (named.length > 0) {
      out.errors.push(...named);
      return step;
    }

    const issues = check(shallow[kind], step, path);
    const hasSchema = kind === 'fill' || kind === 'choose' || (kind === 'read' && 'schema' in step);
    if (issues.length === 0 && hasSchema) {
      issues.push(...checkArgument(step.schema, `${path}.schema`));
    }
    out.errors.push(...issues);
    if (issues.length === 0) {
      out.steps.push({
        step: step as unknown as StepData,
        path,
      });
    }
    if (kind !== 'branch' || !Array.isArray(step.branch)) return step;
    return {
      ...step,
      branch: step.branch.map((each: unknown, i) =>
        isObject(each) && Array.isArray(each.steps)
          ? { ...each, steps: walk(each.steps, `${path}.branch[${i}].steps`, out) }
          : each,
      ),
    };
  });
}

/**
 * Checks a journey, written in TypeScript or read from JSON, and returns its stored form.
 * For tools and tests: the runtime does not validate.
 */
export function validateJourney(value: unknown): ValidationResult {
  const errors = check(shell, value, '$');
  if (!isObject(value)) return { ok: false, errors };

  const done = isObject(value.goal) ? value.goal.done : undefined;
  if (done !== undefined) {
    if (isObject(done) && 'response' in done) {
      errors.push(...check(doneByResponse, done, '$.goal.done'));
    } else if (isObject(done) && 'marker' in done) {
      errors.push(...check(doneByMarker, done, '$.goal.done'));
    } else {
      errors.push({ path: '$.goal.done', message: 'Use { marker } or { response }.' });
    }
  } else if (isObject(value.goal)) {
    errors.push({ path: '$.goal.done', message: 'Missing "done".' });
  }

  if (Array.isArray(value.expose) && new Set(value.expose).size !== value.expose.length) {
    errors.push({ path: '$.expose', message: 'List each adapter once.' });
  }
  if (Array.isArray(value.expose) && value.expose.length > 0 && value.tool === undefined) {
    errors.push({
      path: '$.tool',
      message: `The journey is exposed to ${value.expose.join(', ')}, so it needs \`tool: { name, description }\` for agents to find and call it.`,
    });
  }

  const out: Walk = { errors, steps: [] };
  let journey = value;
  if (Array.isArray(value.steps)) {
    journey = { ...value, steps: walk(value.steps, '$.steps', out) };
    // The rules need every step to be readable; report shape errors first.
    if (errors.length === 0) errors.push(...checkRules(out.steps));
    if (errors.length === 0 && Array.isArray(value.expose) && value.expose.includes('url')) {
      const steps = (journey as unknown as JourneyData).steps;
      errors.push(...checkLinkRules({ ...value, steps }, out.steps));
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  const linked = Array.isArray(value.expose) && value.expose.includes('url');
  const warnings = [...adviseSteps(out.steps), ...(linked ? adviseLink(value, out.steps) : [])];
  return { ok: true, journey: journey as unknown as JourneyData, warnings };
}

/**
 * Checks a whole site bundle: its shape, each of its journeys, and that what names a journey names
 * one the bundle has. For tools and tests: a page uses a smaller check.
 */
export function validateBundle(value: unknown): BundleValidation {
  return checkBundle(value, validateJourney);
}
