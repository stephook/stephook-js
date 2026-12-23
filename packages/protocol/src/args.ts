import type { JourneyData, JsonSchema, StepData } from './journey';
import { stepId, stepsWithBranch } from './walk';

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

/**
 * The journey's arguments: one property per `fill` and `choose` step, named by step id.
 * A step outside any branch is required unless it is `optional`. A step inside a branch is never
 * required, because the run may take another case: the agent cannot know in advance which one.
 */
export function collectArgs(journey: JourneyData): ArgsSchema {
  return collect(journey, (step) =>
    step.fill !== undefined || step.choose !== undefined ? step.schema : undefined,
  );
}

/**
 * What the journey returns to the agent: one property per `read` step, named by step id. A step
 * without a `schema` returns a string. Required on the same terms as an argument: outside any
 * branch and not `optional`.
 */
export function collectResults(journey: JourneyData): ResultsSchema {
  return collect(journey, (step) =>
    step.read !== undefined ? (step.schema ?? { type: 'string' }) : undefined,
  );
}

function collect(
  journey: JourneyData,
  schemaOf: (step: StepData) => JsonSchema | undefined,
): ObjectSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const [step, inBranch] of stepsWithBranch(journey.steps)) {
    const schema = schemaOf(step);
    if (schema === undefined) continue;
    const id = stepId(step);
    properties[id] = schema;
    if (!step.optional && !inBranch) required.push(id);
  }
  return { type: 'object', properties, required, additionalProperties: false };
}
