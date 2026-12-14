/** What JSON Schema cannot say about a journey. */
import type { StepData } from '../journey';
import { reservedStateNames } from '../machine';
import { stepId } from '../walk';

export interface ValidationError {
  /** For example `$.steps[3].branch[1].steps[0]`. */
  path: string;
  message: string;
}

export interface LocatedStep {
  step: StepData;
  path: string;
  isLast: boolean;
}

const AGENT_STEPS = ['fill', 'choose', 'click', 'waitFor'] as const;

/** The types a `read` can turn the page's text into. */
const READ_TYPES = ['string', 'number', 'integer', 'boolean'];

export function checkRules(steps: LocatedStep[]): ValidationError[] {
  const errors: ValidationError[] = [];
  const seen = new Map<string, string>();
  for (const { step, path, isLast } of steps) {
    const id = stepId(step);
    const first = seen.get(id);
    if (first === undefined) seen.set(id, path);
    else {
      errors.push({
        path,
        message: `Two steps have the id "${id}" (the first is at ${first}). Give one its own \`id\`.`,
      });
    }
    if (reservedStateNames.includes(id)) {
      errors.push({
        path,
        message: `"${id}" names a state of every run. Give the step another \`id\`.`,
      });
    }
    const readType = step.read !== undefined ? step.schema?.type : undefined;
    if (readType !== undefined && !READ_TYPES.includes(readType)) {
      errors.push({
        path: `${path}.schema.type`,
        message: `A read returns one of ${READ_TYPES.join(', ')}, not ${readType}.`,
      });
    }
    if (step.takeOver !== undefined && !isLast) {
      errors.push({
        path,
        message: '`takeOver` ends the run, so it must be the last step of its list.',
      });
    }
  }
  if (!steps.some(({ step }) => AGENT_STEPS.some((kind) => step[kind] !== undefined))) {
    errors.push({
      path: '$.steps',
      message: `A journey needs at least one step an agent performs: ${AGENT_STEPS.join(', ')}.`,
    });
  }
  return errors;
}
