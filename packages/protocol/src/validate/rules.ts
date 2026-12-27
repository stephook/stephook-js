/** What JSON Schema cannot say about a journey. */
import { reservedStateNames } from '../machine';
import { pathText, type DocumentPath } from '../path';
import { stepId, type LocatedStep } from '../walk';
import { isSecret } from '../rules';
import { problem, reportTo, type ValidationError } from './error';
import { NAME } from './schema';

/** A step that passed the check of its own kind, and where it is. */
export type CheckedStep = Pick<LocatedStep, 'step' | 'at'>;

const ACTION_STEPS = ['fill', 'choose', 'click', 'waitFor'] as const;

/** The types a `read` can turn the page's text into. */
const READ_TYPES = ['string', 'number', 'integer', 'boolean'];

/** The types a variable can have. Never a boolean: a site doesn't tick a box for its user. */
const VARIABLE_TYPES = ['string', 'number', 'integer'];

/** What is valid but worth fixing in a journey's steps. */
export function adviseSteps(steps: CheckedStep[]): ValidationError[] {
  return steps.flatMap(({ step, at }) => {
    const advice: ValidationError[] = [];
    const warn = reportTo(advice);
    if (step.level === 'out-of-band' && step.approved === undefined) {
      warn(
        at,
        'no_approved_marker',
        "An out-of-band confirm has no `approved` marker, so the run can't tell when the user approved elsewhere: it waits for the site's own control. Name the element the site shows once approval arrives.",
      );
    }
    const pattern = step.schema?.pattern;
    if (pattern !== undefined && !isPattern(pattern)) {
      warn(
        [...at, 'schema', 'pattern'],
        'invalid_schema',
        'The pattern is not a regular expression with the `u` flag, so it checks nothing. Put no `\\` before a character that needs none, such as `-`.',
      );
    }
    return advice;
  });
}

function isPattern(text: string): boolean {
  try {
    new RegExp(text, 'u');
    return true;
  } catch {
    return false;
  }
}

export function checkRules(steps: CheckedStep[]): ValidationError[] {
  const errors: ValidationError[] = [];
  const fail = reportTo(errors);
  const seen = new Map<string, DocumentPath>();
  for (const { step, at } of steps) {
    const id = stepId(step);
    if (step.id === undefined && !NAME.test(id)) {
      fail(
        at,
        'needs_id',
        id === ''
          ? 'Give the step an `id`: a step that waits for a page has no key to be named after.'
          : `Give the step an \`id\`: a step's id starts with a letter, so "${id}" can't name it.`,
      );
    }
    const first = seen.get(id);
    if (first === undefined) seen.set(id, at);
    else {
      fail(
        at,
        'duplicate',
        `Two steps have the id "${id}" (the first is at ${pathText(first)}). Give one its own \`id\`.`,
      );
    }
    if (reservedStateNames.includes(id)) {
      fail(at, 'reserved_id', `"${id}" names a state of every run. Give the step another \`id\`.`);
    }
    if (step.approved !== undefined && step.level !== 'out-of-band') {
      fail(
        [...at, 'approved'],
        'confirm_level',
        "Only an out-of-band confirm waits for an `approved` marker. Set `level: 'out-of-band'`, or remove `approved`.",
      );
    }
    if (step.required === false && step.level !== undefined && step.level !== 'ask') {
      fail(
        [...at, 'required'],
        'confirm_level',
        `Only the account holder can pass a ${step.level} confirmation, so it can't be optional. Remove \`required: false\`, or use \`level: 'ask'\`.`,
      );
    }
    if (step.override && step.variable === undefined) {
      fail(
        [...at, 'override'],
        'invalid_variable',
        '`override` lets an agent replace the value of a variable. Name the `variable`, or remove `override`.',
      );
    }
    if (step.variable !== undefined) {
      const { schema } = step;
      if (isSecret(schema)) {
        fail(
          [...at, 'variable'],
          'invalid_variable',
          'A password, payment detail or one-time code is never filled in from a variable. Remove `variable`: the user types it.',
        );
      } else if (schema.type !== undefined && !VARIABLE_TYPES.includes(schema.type)) {
        fail(
          [...at, 'variable'],
          'invalid_variable',
          `A variable is text or a number, so it can't fill in a ${schema.type}. Remove \`variable\`: the user answers this one.`,
        );
      }
    }
    const readType = step.read !== undefined ? step.schema?.type : undefined;
    if (readType !== undefined && !READ_TYPES.includes(readType)) {
      fail(
        [...at, 'schema', 'type'],
        'invalid_schema',
        `A read returns one of ${READ_TYPES.join(', ')}, not ${readType}.`,
      );
    }
  }
  if (!steps.some(({ step }) => ACTION_STEPS.some((kind) => step[kind] !== undefined))) {
    fail(
      ['steps'],
      'needs_action',
      `A journey needs at least one step that acts on the page: ${ACTION_STEPS.join(', ')}.`,
    );
  }
  return errors;
}

/** Intents that move money or change who can get into an account. */
const SENSITIVE = /^(pay\.|(create|change|cancel)\.account\b)/;

/**
 * What is valid but worth fixing where an agent may replace what the page knows. The page puts the
 * user's own details around the replaced value, which makes a wrong one look right. That matters
 * where money moves or an account changes.
 */
export function adviseOverride(
  journey: { intent?: unknown },
  steps: CheckedStep[],
): ValidationError[] {
  const { intent } = journey;
  if (typeof intent !== 'string' || !SENSITIVE.test(intent)) return [];
  return steps
    .filter(({ step }) => step.variable !== undefined && step.override)
    .map(({ step, at }) =>
      problem(
        [...at, 'override'],
        'sensitive_override',
        `An agent can replace the site's own value of "${stepId(step)}", and it looks right beside the user's own details. For ${intent}, remove \`override\` unless users really need another value here.`,
      ),
    );
}
