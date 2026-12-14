import type {
  BranchStep,
  Journey,
  JourneyData,
  JsonSchema,
  SchemaInput,
  StandardSchema,
  Step,
  StepData,
} from './journey';

function isStandardSchema(schema: unknown): schema is StandardSchema {
  return (
    (typeof schema === 'object' || typeof schema === 'function') &&
    schema !== null &&
    '~standard' in schema
  );
}

function toJsonSchema(schema: SchemaInput): JsonSchema {
  if (!isStandardSchema(schema)) return schema;
  const { jsonSchema, vendor } = schema['~standard'];
  if (!jsonSchema) {
    throw new Error(
      `This ${vendor} schema cannot be converted to JSON Schema. Use a library version that implements Standard JSON Schema, or write the JSON Schema.`,
    );
  }
  const data: Record<string, unknown> = { ...jsonSchema.input({ target: 'draft-2020-12' }) };
  delete data.$schema;
  return data;
}

/** One step in its stored form. The steps inside a branch are left as they are. */
export function toStepData(step: Step): Step {
  if (step.fill !== undefined || step.choose !== undefined) {
    return { ...step, schema: toJsonSchema(step.schema) };
  }
  if (step.read !== undefined && step.schema !== undefined) {
    return { ...step, schema: toJsonSchema(step.schema) };
  }
  return step;
}

function toData(step: Step): StepData {
  const data = toStepData(step);
  if (data.branch === undefined) return data as StepData;
  const { branch } = data as BranchStep;
  return {
    ...(data as BranchStep),
    branch: branch.map((each) => ({ ...each, steps: each.steps.map(toData) })),
  } as StepData;
}

/**
 * The plain JSON form of a journey written in TypeScript: library schemas become JSON Schema.
 */
export function toJourneyData(journey: Journey): JourneyData {
  return { ...journey, steps: journey.steps.map(toData) };
}
