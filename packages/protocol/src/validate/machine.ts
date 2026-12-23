import { z } from 'zod';
import { confirmLevels, stepKinds, type StepKind } from '../journey';
import { MACHINE_FORMAT, runPaths, type StepErrorKind } from '../machine';
import { journeyIdPattern, variableNamePattern } from '../identity';
import { argument, KEY, markerValue, registry, toPublished } from './schema';

export const MACHINE_SCHEMA_ID = 'https://stephook.com/schemas/machine/v0.json';

const marker = z.string().regex(KEY);
const value = markerValue.optional();
/** A state's name: a step id, the waiting state or a path. */
const target = z.string().regex(/^[a-z][a-z0-9_-]*$/);
registry.add(target, { id: 'stateName', description: 'The name of a state in `states`.' });

const milliseconds = z.int().positive();

const errors = z.strictObject({
  not_found: target,
  not_operable: target,
  rejected: target,
  timeout: target,
  unexpected: target,
} satisfies Record<StepErrorKind, z.ZodType>);
registry.add(errors, {
  id: 'errors',
  description: 'Where each kind of step error leads. `rejected` leads back to the same step.',
});

const base = {
  type: z.literal('step'),
  timeout: milliseconds,
  maxGap: milliseconds.optional(),
  errors,
};
const optional = z.literal(true).optional();
const done = z.strictObject({ done: target });
/** Where a step takes its value from the page. */
const fromVariable = {
  variable: z.string().regex(variableNamePattern).optional(),
  override: z.literal(true).optional(),
  schema: argument.optional(),
};

/** One strict object per step kind, so a state has exactly its kind's fields. */
const stepStates = {
  fill: z.strictObject({
    kind: z.literal('fill'),
    marker,
    value,
    optional,
    ...fromVariable,
    on: done,
    ...base,
  }),
  choose: z.strictObject({
    kind: z.literal('choose'),
    marker,
    value,
    optional,
    from: z.string().optional(),
    ...fromVariable,
    on: done,
    ...base,
  }),
  click: z.strictObject({ kind: z.literal('click'), marker, value, on: done, ...base }),
  waitFor: z.strictObject({
    kind: z.literal('waitFor'),
    marker: marker.optional(),
    url: z.string().optional(),
    value,
    on: done,
    ...base,
  }),
  confirm: z.strictObject({
    kind: z.literal('confirm'),
    marker,
    value,
    required: z.literal(false).optional(),
    level: z.enum(confirmLevels),
    approved: marker.optional(),
    on: z.strictObject({ approve: target, decline: target }),
    ...base,
  }),
  branch: z.strictObject({
    kind: z.literal('branch'),
    cases: z.array(z.strictObject({ marker, to: target })).min(1),
    ...base,
  }),
  read: z.strictObject({
    kind: z.literal('read'),
    marker,
    value,
    optional,
    schema: argument.optional(),
    on: done,
    ...base,
  }),
} satisfies Record<StepKind, z.ZodType>;

const runExits = {
  'goal.met': target,
  'goal.failed': target,
  abandon: target,
};

const final = z.strictObject({ type: z.literal('final') });

const state = z.union([
  ...stepKinds.map((kind) => stepStates[kind]),
  z.strictObject({
    type: z.literal('wait'),
    timeout: milliseconds,
    expired: target,
    on: z.strictObject(runExits).partial().optional(),
  }),
  final,
]);
registry.add(state, { id: 'state' });

/** The schema of a compiled machine. `machine.v0.json` is generated from it. */
export const machineSchema = z.strictObject({
  format: z.literal(MACHINE_FORMAT),
  journey: z.string().regex(journeyIdPattern),
  hash: z.string().min(1),
  initial: target,
  on: z.strictObject({ abandon: target }),
  states: z.object(Object.fromEntries(runPaths.map((path) => [path, final]))).catchall(state),
});

export function buildMachineJsonSchema(): Record<string, unknown> {
  return toPublished(machineSchema, MACHINE_SCHEMA_ID, 'StepHook machine');
}
