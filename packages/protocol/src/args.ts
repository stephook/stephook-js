import { toJourneyData } from './data';
import type { BranchStep, Journey, JsonSchema, StepData } from './journey';
import { stepId } from './walk';

export interface ObjectSchema {
  type: 'object';
  properties: Record<string, JsonSchema>;
  required: string[];
  additionalProperties: false;
}

/** The input schema of a journey's tool. */
export type ArgsSchema = ObjectSchema;

/** The schema of the values a journey's `read` steps return. */
export type ResultsSchema = ObjectSchema;

/** Every step in document order, and whether it sits inside a branch that may not run. */
function* stepsWithBranch(
  steps: readonly StepData[],
  inBranch = false,
): Generator<[step: StepData, inBranch: boolean]> {
  for (const step of steps) {
    yield [step, inBranch];
    if (step.branch !== undefined) {
      for (const each of (step as BranchStep<JsonSchema>).branch) {
        yield* stepsWithBranch(each.steps, true);
      }
    }
  }
}

/**
 * The journey's arguments: one property per `fill` and `choose` step, named by step id.
 * A step outside any branch is required unless it is `optional`. A step inside a branch is never
 * required, because the run may take another case: the agent cannot know in advance which one.
 */
export function collectArgs(journey: Journey): ArgsSchema {
  return collect(journey, (step) =>
    step.fill !== undefined || step.choose !== undefined ? step.schema : undefined,
  );
}

/**
 * What the journey returns to the agent: one property per `read` step, named by step id. A step
 * without a `schema` returns a string. Required on the same terms as an argument: outside any
 * branch and not `optional`.
 */
export function collectResults(journey: Journey): ResultsSchema {
  return collect(journey, (step) =>
    step.read !== undefined ? (step.schema ?? { type: 'string' }) : undefined,
  );
}

function collect(
  journey: Journey,
  schemaOf: (step: StepData) => JsonSchema | undefined,
): ObjectSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const [step, inBranch] of stepsWithBranch(toJourneyData(journey).steps)) {
    const schema = schemaOf(step);
    if (schema === undefined) continue;
    const id = stepId(step);
    properties[id] = schema;
    if (!step.optional && !inBranch) required.push(id);
  }
  return { type: 'object', properties, required, additionalProperties: false };
}
