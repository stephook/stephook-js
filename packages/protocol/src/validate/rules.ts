/** What JSON Schema cannot say about a journey. */
import { intentWrites, type Intent } from '../intent';
import { reservedLinkNames, type BranchStep, type JsonSchema, type StepData } from '../journey';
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
        '`override` lets a link or an agent replace the value of a variable. Name the `variable`, or remove `override`.',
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

/** Whether every way through these steps comes to a `confirm`. */
function alwaysConfirms(steps: readonly StepData[]): boolean {
  return steps.some(
    (step) =>
      step.confirm !== undefined ||
      (step.branch !== undefined &&
        (step as BranchStep<JsonSchema>).branch.every((each) => alwaysConfirms(each.steps))),
  );
}

/** What a journey offered by link has to have. `steps` are the journey's own, already checked. */
export function checkLinkRules(
  journey: { intent?: unknown; start?: unknown; steps: readonly StepData[] },
  steps: CheckedStep[],
): ValidationError[] {
  const errors: ValidationError[] = [];
  const fail = reportTo(errors);
  if (journey.start === undefined) {
    fail(
      ['start'],
      'needs_start',
      'The journey is offered by link (`url` in `expose`), so it needs `start`: the path of the page it starts on, such as `/book`.',
    );
  }
  for (const { step, at } of steps) {
    const id = stepId(step);
    const isArgument = step.fill !== undefined || step.choose !== undefined;
    if (isArgument && (reservedLinkNames as readonly string[]).includes(id)) {
      fail(
        at,
        'reserved_id',
        `A link uses "sh.${id}" for itself, so a journey offered by link can't have an argument named "${id}". Give the step another \`id\`.`,
      );
    }
  }
  let writes = false;
  try {
    writes = intentWrites(journey.intent as Intent);
  } catch {
    // Not an intent: reported already.
  }
  if (writes && !alwaysConfirms(journey.steps)) {
    fail(
      ['steps'],
      'needs_confirm',
      "The journey changes something and is offered by link, but there is a way through it with no `confirm`. A link never submits: add a `confirm` on the site's own button to every path, so the user reviews the page and presses it.",
    );
  }
  return errors;
}

/** Intents that move money or change who can get into an account: a prefilled link is risky. */
const SENSITIVE = /^(pay\.|(create|change|cancel)\.account\b)/;

/**
 * What is valid but worth fixing in a journey offered by link. A link fills a form for the user to
 * submit, so a link someone else wrote can prefill a payee, an amount or an address, and count on
 * the user pressing the familiar button. A journey that moves money or changes an account should
 * ask for more than a glance.
 */
export function adviseLink(journey: { intent?: unknown }, steps: CheckedStep[]): ValidationError[] {
  if (typeof journey.intent !== 'string' || !SENSITIVE.test(journey.intent)) return [];
  const fills = steps.some(({ step }) => step.fill !== undefined || step.choose !== undefined);
  const strong = steps.some(
    ({ step }) => step.confirm !== undefined && step.level !== undefined && step.level !== 'ask',
  );
  if (!fills || strong) return [];
  return [
    problem(
      ['steps'],
      'sensitive_link',
      `A link fills this journey's form for the user to submit, and a link can come from anyone. For ${journey.intent}, give the confirmation \`level: 'passkey'\` or \`'out-of-band'\`, or offer it without a link.`,
    ),
  ];
}

/**
 * What is valid but worth fixing where a link or an agent may replace what the page knows. The page
 * puts the user's own details around the replaced value, which makes a form from somebody else's
 * link look right. That matters where money moves or an account changes.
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
        `A link can replace the site's own value of "${stepId(step)}", and a link can come from anyone. For ${intent}, remove \`override\` unless users really need another value here.`,
      ),
    );
}
