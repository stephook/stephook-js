import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { compileJourney, defineJourney, toJourneyData, type MachineDefinition } from '../src';
import {
  buildJsonSchema,
  buildMachineJsonSchema,
  MACHINE_SCHEMA_ID,
  machineSchema,
  SCHEMA_ID,
} from '../src/validate';
import { demos, invalid, omit } from './fixtures';

const published = (file: string) =>
  JSON.parse(readFileSync(new URL(`../schema/${file}`, import.meta.url), 'utf8'));

const committed = published('journey.v0.json');
const validate = new Ajv2020({ strict: false }).compile(committed);

describe('journey.v0.json', () => {
  it('matches the source (run `pnpm --filter @stephook/protocol schema:build`)', () => {
    expect(committed).toEqual(buildJsonSchema());
    expect(committed.$id).toBe(SCHEMA_ID);
  });

  it.each(demos)('accepts $id', (demo) => {
    validate(toJourneyData(demo));
    expect(validate.errors).toBeNull();
  });

  // Duplicate ids and "only confirm" are beyond JSON Schema.
  it.each([
    'take-over-step',
    'unknown-kind',
    'mixed-kinds',
    'run-step',
    'bad-argument-schema',
    'bad-intent',
    'selector-marker',
  ])('rejects %s', (name) => {
    expect(validate(invalid(name))).toBe(false);
  });

  it('needs a tool when an adapter exposes the journey, and only then', () => {
    const observed = omit(toJourneyData(demos[0]!), 'tool');
    expect(validate(observed)).toBe(true);
    expect(validate({ ...observed, expose: [] })).toBe(true);
    expect(validate({ ...observed, expose: ['webmcp'] })).toBe(false);
  });

  it('takes a path as the page a journey starts on', () => {
    const journey = toJourneyData(demos[0]!);
    expect(validate({ ...journey, start: '/quote' })).toBe(true);
    expect(validate({ ...journey, start: 'quote' })).toBe(false);
  });
});

describe('machine.v0.json', () => {
  const schema = published('machine.v0.json');

  it('names the four paths as its final states, and no handover', () => {
    const text = JSON.stringify(schema);
    expect(text).not.toMatch(/handover|handed_over|succeeded|wrong_outcome|person_declined/);
    expect(Object.keys(schema.properties.states.properties)).toEqual([
      'completed',
      'declined',
      'abandoned',
      'failed',
    ]);
  });
  const validateMachine = new Ajv2020({ strict: false }).compile(schema);

  it('matches the source (run `pnpm --filter @stephook/protocol schema:build`)', () => {
    expect(schema).toEqual(buildMachineJsonSchema());
    expect(schema.$id).toBe(MACHINE_SCHEMA_ID);
  });

  const everyKind = defineJourney({
    ...demos[0]!,
    steps: [
      { fill: 'a', schema: { type: 'string' }, optional: true },
      { choose: 'b', schema: { type: 'string' } },
      { click: 'c' },
      { waitFor: 'd' },
      { confirm: 'e', level: 'out-of-band', required: false },
      { read: 'f', optional: true },
      { branch: [{ when: { marker: 'g' }, steps: [{ confirm: 'h' }] }] },
    ],
  });

  it.each([...demos, everyKind])('accepts $id compiled, as the Zod schema does', (journey) => {
    const machine = compileJourney(journey);
    validateMachine(machine);
    expect(validateMachine.errors).toBeNull();
    expect(machineSchema.safeParse(machine).error).toBeUndefined();
  });

  it.each<[string, (machine: MachineDefinition) => unknown]>([
    ['another format version', (machine) => ({ ...machine, format: 'stephook.machine/v1' })],
    ['an unknown field', (machine) => ({ ...machine, context: {} })],
    [
      'a goal that leads out of a step',
      (machine) => ({ ...machine, on: { ...machine.on, 'goal.met': 'completed' } }),
    ],
    [
      'a step without one of its error exits',
      (machine) => {
        delete (machine.states.c as { errors: { rejected?: string } }).errors.rejected;
        return machine;
      },
    ],
    [
      'an error kind outside the set',
      (machine) => {
        Object.assign((machine.states.c as { errors: object }).errors, { odd: 'failed' });
        return machine;
      },
    ],
    [
      'a branch without cases',
      (machine) => {
        delete (machine.states['branch-g'] as { cases?: unknown }).cases;
        return machine;
      },
    ],
    [
      'a path that is not final',
      (machine) => {
        machine.states.declined = { type: 'wait', timeout: 1, expired: 'failed' };
        return machine;
      },
    ],
  ])('rejects %s', (_, change) => {
    expect(validateMachine(change(compileJourney(everyKind)))).toBe(false);
  });
});
