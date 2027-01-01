import { z } from 'zod';
import {
  API_VALUES_MAX,
  apiBodies,
  apiCallPattern,
  apiNamePattern,
  onlyReads,
  pathNames,
  placeKeys,
  type ApiTool,
} from '../api-tool';
import { variableNamePattern } from '../identity';
import { adapters } from '../journey';
import { codeOf, pathOf, problem, reportTo, type ValidationError } from './error';
import { intentSchema, registry, toolDescription, toolName } from './schema';

function described<T extends z.ZodType>(schema: T, description: string): T {
  registry.add(schema, { description });
  return schema;
}

export const apiName = z.string().regex(apiNamePattern);
export const apiCall = z.string().max(512).regex(apiCallPattern);

/** An argument's name, as every model provider takes it. */
const ARG = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/** `body.item.sku`, `body.items[0].sku`, `query.filter[status]` or `path.id`. */
const PLACE =
  /^(?:path\.[A-Za-z0-9_]{1,64}|query\.[A-Za-z0-9_.$:@[\]-]{1,128}|body(?:\.[A-Za-z0-9_$@:-]{1,64}(?:\[\d\])?){1,8})$/;
/** `order.status`, `orders[].id` or `[].id`. */
const FIELD = /^(?:\[\]|[^.[\]\s][^.[\]]{0,63})(?:\[\]|\.[^.[\]\s][^.[\]]{0,63}){0,11}$/;

const text = (max: number) => z.string().min(1).max(max);

const argSchema = z.strictObject({
  type: z.enum(['string', 'number', 'integer', 'boolean']),
  description: text(1_024).optional(),
  enum: z
    .array(z.union([text(256), z.number()]))
    .min(1)
    .max(100)
    .optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  minLength: z.int().nonnegative().optional(),
  maxLength: z.int().positive().optional(),
  pattern: text(512).optional(),
});

/** The schema of one API tool: its shape. `checkApiTool` checks the rest. */
export const apiToolSchema = z.strictObject({
  name: toolName,
  title: described(text(120), 'A short name for people.').optional(),
  description: toolDescription,
  intent: intentSchema,
  api: described(apiName, "Which of the page's apis."),
  call: described(apiCall, 'The call as the page allows it, such as GET /orders/:id.'),
  body: described(z.enum(apiBodies), 'How the body is sent. Defaults to json.').optional(),
  values: z
    .array(
      z.strictObject({
        to: described(z.string().regex(PLACE), 'Where it goes, such as path.id or body.item.sku.'),
        label: described(text(120), 'What the user reads beside it.').optional(),
        arg: described(z.string().regex(ARG), 'The argument a model gives it as.').optional(),
        schema: argSchema.optional(),
        optional: z.boolean().optional(),
        variable: described(
          z.string().regex(variableNamePattern),
          'The variable of the page that gives it.',
        ).optional(),
        fixed: described(
          z.union([z.string().max(1_024), z.number(), z.boolean()]),
          'The same in every call.',
        ).optional(),
      }),
    )
    .max(API_VALUES_MAX),
  returns: z
    .array(
      z.strictObject({
        at: described(z.string().max(512).regex(FIELD), 'Where the field is, such as orders[].id.'),
        description: text(512).optional(),
      }),
    )
    .max(API_VALUES_MAX)
    .optional(),
  expose: z.array(z.enum(adapters)).optional(),
});

/** What is wrong with a field's shape, in words for the person who builds the tool. */
export function explainApiTool(issue: z.core.$ZodIssue): string {
  const field = String(issue.path.at(-1) ?? '');
  const words: Record<string, string> = {
    name: 'Use up to 64 letters, numbers and underscores, starting with a letter.',
    intent: 'Use an intent such as check.quote.',
    api: 'Use the name the service has in the page’s code.',
    call: 'Write a method and a path, such as GET /orders/:id.',
    to: 'Say where the value goes: path, query or body, a dot and its name there.',
    arg: 'Use up to 64 letters, numbers and underscores, starting with a letter.',
    at: 'Write the path of the field, such as order.status or orders[].id.',
  };
  if (issue.code === 'unrecognized_keys') {
    return `Unknown field: ${issue.keys.map((key) => `"${key}"`).join(', ')}.`;
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return `Use at most ${String(issue.maximum)} characters.`;
  }
  return words[field] ?? `${issue.message}.`;
}

/** Names that reach an object's own machinery instead of its fields. */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

const isPattern = (pattern: string) => {
  try {
    return Boolean(new RegExp(pattern, 'u'));
  } catch {
    return false;
  }
};

/** What the shape can't say: that the values fit the call, and each other. */
export function checkApiTool(tool: ApiTool): ValidationError[] {
  const errors: ValidationError[] = [];
  const fail = reportTo(errors);
  const varies = pathNames(tool.call);
  const places = new Map<string, number>();
  const args = new Set<string>();
  const statusLike = tool.name.endsWith('_status');
  if (statusLike) {
    fail(['name'], 'invalid_value', 'A name can’t end in _status: StepHook makes that one itself.');
  }
  tool.values.forEach((value, index) => {
    const at = ['values', index] as const;
    const { to, arg, variable, fixed, schema } = value;
    const sources = [arg, variable, fixed].filter((each) => each !== undefined);
    if (sources.length !== 1) {
      fail(
        at,
        'invalid_value',
        'Say where the value comes from: the agent, the page or a fixed value.',
      );
    }
    if (arg !== undefined) {
      if (args.has(arg)) fail([...at, 'arg'], 'duplicate', `Two values have the name "${arg}".`);
      args.add(arg);
      if (!schema)
        fail([...at, 'schema'], 'missing_field', 'Say what kind of value the agent gives.');
      else if (schema.pattern !== undefined && !isPattern(schema.pattern)) {
        fail([...at, 'schema', 'pattern'], 'invalid_schema', 'The pattern is not valid.');
      }
    } else if (schema) {
      fail([...at, 'schema'], 'invalid_value', 'Only a value from the agent has a schema.');
    }
    const [root, ...rest] = to.split('.');
    const name = rest.join('.');
    if (places.has(to)) fail([...at, 'to'], 'duplicate', `Two values go to ${to}.`);
    places.set(to, index);
    if (placeKeys(name).some((key) => UNSAFE.has(String(key)))) {
      fail([...at, 'to'], 'invalid_value', `No value can go to ${to}.`);
    }
    if (root === 'path') {
      if (!varies.includes(name)) {
        fail([...at, 'to'], 'unknown_reference', `The call has no :${name} in its path.`);
      }
      if (value.optional) {
        fail([...at, 'optional'], 'invalid_value', 'A value in the path can’t be left out.');
      }
    }
    if (root === 'body' && onlyReads(tool.call)) {
      fail([...at, 'to'], 'invalid_value', 'A GET has no body. Send the value in the query.');
    }
  });
  for (const name of varies) {
    if (places.has(`path.${name}`)) continue;
    fail(['values'], 'missing_field', `Say where :${name} in the path comes from.`);
  }
  // `body.item` and `body.item.sku`: one of them would be lost.
  for (const [to, index] of places) {
    if (!to.startsWith('body.')) continue;
    const inside = [...places.keys()].some(
      (other) => other !== to && (other.startsWith(`${to}.`) || other.startsWith(`${to}[`)),
    );
    if (inside) {
      fail(
        ['values', index, 'to'],
        'invalid_value',
        `Other values go inside ${to}, so it can’t be one value.`,
      );
    }
  }
  const fields = new Set<string>();
  (tool.returns ?? []).forEach(({ at }, index) => {
    if (fields.has(at)) fail(['returns', index, 'at'], 'duplicate', `${at} is there twice.`);
    fields.add(at);
  });
  return errors;
}

export type ApiToolValidation =
  { ok: true; tool: ApiTool } | { ok: false; errors: ValidationError[] };

/** Checks one API tool. The dashboard runs it as a person builds one, and StepHook before it signs. */
export function validateApiTool(value: unknown): ApiToolValidation {
  const parsed = apiToolSchema.safeParse(value);
  const errors = parsed.success
    ? checkApiTool(parsed.data as ApiTool)
    : parsed.error.issues.map((issue) =>
        problem(
          pathOf(issue),
          codeOf(issue, value),
          codeOf(issue, value) === 'missing_field'
            ? `Missing "${String(issue.path.at(-1) ?? '')}".`
            : explainApiTool(issue),
        ),
      );
  return errors.length > 0 ? { ok: false, errors } : { ok: true, tool: value as ApiTool };
}
