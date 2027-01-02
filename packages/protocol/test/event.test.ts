import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { BATCH_MAX_EVENTS, EVENT_SCHEMA_VERSION, eventTypes } from '../src';
import {
  buildEventJsonSchema,
  EVENT_SCHEMA_ID,
  validateEvent,
  validateEventBatch,
} from '../src/validate';

type Json = Record<string, unknown>;

const read = (url: URL) => JSON.parse(readFileSync(url, 'utf8')) as Json;
const current = buildEventJsonSchema();

/** The format as it was last recorded, with the version it had then. */
const recordedFile = new URL('./recorded/event-schema.json', import.meta.url);
const recorded = (): { schemaVersion: number; schema: Json } | undefined =>
  existsSync(recordedFile)
    ? (read(recordedFile) as { schemaVersion: number; schema: Json })
    : undefined;

/** Each type of event in a schema, by name: its fields, and which are required. */
function kindsOf(schema: Json) {
  const defs = (schema.$defs ?? {}) as Record<string, Json>;
  const resolve = (node: Json): Json =>
    typeof node.$ref === 'string' ? resolve(defs[node.$ref.split('/').at(-1)!]!) : node;
  const kinds = new Map<string, { fields: Record<string, unknown>; required: string[] }>();
  for (const each of schema.oneOf as Json[]) {
    const fields = Object.fromEntries(
      Object.entries(each.properties as Record<string, Json>).map(([name, field]) => [
        name,
        resolve(field),
      ]),
    );
    const type = (fields.type as { const: string }).const;
    kinds.set(type, { fields, required: [...(each.required as string[])].sort() });
  }
  return kinds;
}

/**
 * What changed in a way that whoever stores events must know about: a type or a field that went,
 * a field whose shape or description changed, or a field that became required. A new type or a
 * new optional field is not such a change.
 */
function breaks(before: Json, after: Json): string[] {
  const found: string[] = [];
  const now = kindsOf(after);
  for (const [type, old] of kindsOf(before)) {
    const kind = now.get(type);
    if (!kind) {
      found.push(`${type} is gone`);
      continue;
    }
    for (const [name, field] of Object.entries(old.fields)) {
      // The version is the one field that is meant to change.
      if (name === 'schemaVersion') continue;
      if (!(name in kind.fields)) found.push(`${type}.${name} is gone`);
      else if (JSON.stringify(kind.fields[name]) !== JSON.stringify(field)) {
        found.push(`${type}.${name} changed`);
      }
    }
    for (const name of kind.required) {
      if (!old.required.includes(name)) found.push(`${type}.${name} is now required`);
    }
  }
  return found;
}

if (process.env.RECORD_EVENTS) {
  const last = recorded();
  const broken = last ? breaks(last.schema, current) : [];
  if (last && broken.length > 0 && last.schemaVersion === EVENT_SCHEMA_VERSION) {
    throw new Error(
      `Raise EVENT_SCHEMA_VERSION before recording: ${broken.join(', ')}. Stored events keep the meaning they had.`,
    );
  }
  writeFileSync(
    recordedFile,
    `${JSON.stringify({ schemaVersion: EVENT_SCHEMA_VERSION, schema: current }, null, 2)}\n`,
  );
}

const published = read(new URL(`../schema/event.v${EVENT_SCHEMA_VERSION}.json`, import.meta.url));
const check = new Ajv2020({ strict: false }).compile(published);

const envelope = {
  schemaVersion: EVENT_SCHEMA_VERSION,
  eventId: '0b0e1c1e-6f0e-4d5b-9d53-1f3c5a8f2c11',
  at: 1_797_700_000_000,
  source: 'stephook',
  sdkVersion: '0.2.0',
  install: 'npm',
  site: 'us_live_abc123',
  configHash: 'a'.repeat(64),
  bundleVersion: 7,
};
const run = {
  journeyId: 'get-quote',
  intent: 'check.quote',
  runId: '6a8d5c0e-93b1-4b83-a1df-0a4de2f6b7d0',
  journeyVersion: 'f3a9c1',
  channel: 'webmcp',
};

/** One of each type, as a page sends it. */
const samples: Record<(typeof eventTypes)[number], Json> = {
  run_started: { ...envelope, ...run, type: 'run_started' },
  transition: {
    ...envelope,
    ...run,
    type: 'transition',
    stepId: 'zip',
    stepKind: 'fill',
    from: 'zip',
    to: 'plan',
    cause: 'done',
    isTrusted: false,
  },
  step_error: {
    ...envelope,
    ...run,
    type: 'step_error',
    stepId: 'plan',
    stepKind: 'choose',
    errorKind: 'not_operable',
    marker: 'quote-plan',
    problem: 'wrong_kind',
    found: '<div>',
  },
  confirm: {
    ...envelope,
    ...run,
    type: 'confirm',
    stepId: 'buy',
    stepKind: 'confirm',
    level: 'ask',
    answer: 'confirmed',
    isTrusted: true,
  },
  run_ended: {
    ...envelope,
    ...run,
    type: 'run_ended',
    path: 'completed',
    goal: 'met',
    ms: 5321,
    report: { plan: 'full' },
  },
  partial_fill: {
    ...envelope,
    type: 'partial_fill',
    journeyId: 'get-quote',
    missing: ['email'],
    invalid: [],
    ignored: ['password'],
    unknown: 1,
    via: 'Example Agent',
  },
  variable: {
    ...envelope,
    type: 'variable',
    journeyId: 'get-quote',
    runId: '5f1c',
    stepId: 'phone',
    outcome: 'used',
  },
  unknown_journey: { ...envelope, type: 'unknown_journey', name: 'invalid' },
  link_ignored: { ...envelope, type: 'link_ignored', journeyId: 'get-quote', reason: 'wrong_page' },
  link_performed: {
    ...envelope,
    type: 'link_performed',
    journeyId: 'get-quote',
    status: 'waiting_for_confirmation',
    ms: 412,
  },
  tool_call: {
    ...envelope,
    type: 'tool_call',
    journeyId: 'get-quote',
    toolName: 'get_quote',
    channel: 'webmcp',
    status: 'rejected',
    errorKind: 'rejected',
    stepId: 'zip',
    ms: 1200,
  },
  tool_ran: {
    ...envelope,
    type: 'tool_ran',
    kind: 'wrapped',
    toolName: 'orders.track-order',
    status: 'completed',
    ms: 80,
    channel: 'bot',
    server: true,
  },
  trace_ran: {
    ...envelope,
    type: 'trace_ran',
    server: true,
    traceId: 'invoice-1042',
    workflow: 'late-invoices',
    tracePart: 'b3c1',
    status: 'completed',
    ms: 4200,
    calls: 3,
    open: [{ call: 3, toolName: 'send_reminder' }],
  },
  tools_wrapped: { ...envelope, type: 'tools_wrapped', tools: ['open_cart', 'orders.track-order'] },
  api_tool_ran: {
    ...envelope,
    type: 'api_tool_ran',
    toolName: 'cancel_order',
    status: 'not_run',
    errorKind: 'signed_out',
    ms: 0,
    channel: 'bot',
  },
  calls_allowed: {
    ...envelope,
    type: 'calls_allowed',
    calls: [{ api: 'shop', call: 'GET /orders/:id', who: 'signed-in', reads: true }],
  },
  connection: {
    ...envelope,
    type: 'connection',
    journeyId: 'get-quote',
    toolName: 'get_quote',
    protocol: 'webmcp',
    ok: false,
    reason: 'connection_error',
    thrown: 'TypeError',
  },
  settings_rejected: { ...envelope, type: 'settings_rejected', reason: 'bad_signature' },
  sdk_error: { ...envelope, type: 'sdk_error', during: 'webmcp.attach', thrown: 'TypeError' },
};

describe('the event format', () => {
  it('is published as generated (run `pnpm --filter @stephook/protocol schema:build`)', () => {
    expect(published).toEqual(current);
    expect(published.$id).toBe(EVENT_SCHEMA_ID);
    expect(EVENT_SCHEMA_ID).toContain(`/v${EVENT_SCHEMA_VERSION}.json`);
  });

  it('is recorded (run `pnpm --filter @stephook/protocol events:record`)', () => {
    expect(recorded()).toEqual({ schemaVersion: EVENT_SCHEMA_VERSION, schema: current });
  });

  it('has a type for every name, and no other', () => {
    expect([...kindsOf(current).keys()].sort()).toEqual([...eventTypes].sort());
  });

  it.each(eventTypes)('accepts a %s, by the validator and by the JSON Schema', (type) => {
    expect(validateEvent(samples[type])).toMatchObject({ ok: true });
    check(samples[type]);
    expect(check.errors).toBeNull();
  });

  it.each(eventTypes)('refuses a %s with a field it does not have', (type) => {
    const more = { ...samples[type], typed: 'what the person typed' };
    expect(validateEvent(more)).toEqual({
      ok: false,
      errors: [{ path: '$', at: [], code: 'unknown_field', message: 'Unknown field: "typed".' }],
    });
    expect(check(more)).toBe(false);
  });

  it('refuses an event of another version, an unknown type, and what was thrown itself', () => {
    expect(validateEvent({ ...samples.run_started, schemaVersion: 2 }).ok).toBe(false);
    expect(validateEvent({ ...samples.run_started, type: 'step' }).ok).toBe(false);
    expect(validateEvent({ ...samples.sdk_error, error: new Error('typed text') }).ok).toBe(false);
  });

  it('takes only the name of a journey a link asked for, or `invalid`', () => {
    const named = (name: string) => validateEvent({ ...samples.unknown_journey, name }).ok;
    expect(named('book-room')).toBe(true);
    expect(named('https://shop.example/?card=4111')).toBe(false);
  });

  it(`takes a batch of 1 to ${BATCH_MAX_EVENTS} events`, () => {
    const events = (count: number) => ({ events: Array<Json>(count).fill(samples.run_started) });
    expect(validateEventBatch(events(BATCH_MAX_EVENTS)).ok).toBe(true);
    expect(validateEventBatch(events(0)).ok).toBe(false);
    expect(validateEventBatch(events(BATCH_MAX_EVENTS + 1)).ok).toBe(false);
  });
});

describe('a change to the event format', () => {
  const copy = () => structuredClone(current);
  const fieldsOf = (schema: Json, type: string) =>
    (schema.oneOf as Json[]).find(
      (each) => (each.properties as { type: { const: string } }).type.const === type,
    )!;

  it('needs no new version for a new type or a new optional field', () => {
    const more = copy();
    (fieldsOf(more, 'run_ended').properties as Json).pages = { type: 'integer' };
    (more.oneOf as Json[]).push({
      properties: { type: { const: 'catalog_read' } },
      required: ['type'],
    });
    expect(breaks(current, more)).toEqual([]);
  });

  it('needs one when a field goes, changes, or becomes required, or a type goes', () => {
    const less = copy();
    const ended = fieldsOf(less, 'run_ended');
    delete (ended.properties as Json).ms;
    (ended.properties as Record<string, Json>).path = { type: 'string' };
    (ended.properties as Json).pages = { type: 'integer' };
    (ended.required as string[]).push('pages');
    less.oneOf = (less.oneOf as Json[]).filter((each) => each !== fieldsOf(less, 'sdk_error'));
    expect(breaks(current, less)).toEqual([
      'run_ended.path changed',
      'run_ended.ms is gone',
      'run_ended.pages is now required',
      'sdk_error is gone',
    ]);
  });
});

describe('the trace of a call', () => {
  const trace = {
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    workflow: 'support-chat',
    tracePart: 'p1',
    traceCall: 1,
  };

  it.each(['tool_call', 'tool_ran', 'api_tool_ran'] as const)('is on a %s', (type) => {
    expect(validateEvent({ ...samples[type], ...trace })).toMatchObject({ ok: true });
  });

  it.each([
    ['an email address as its id', { traceId: 'dana@example.com' }],
    ['an id that is too long', { traceId: 'x'.repeat(129) }],
    ['a name with a space', { workflow: 'support chat' }],
    ['a call before the first', { traceCall: 0 }],
  ])('has no %s', (_, wrong) => {
    expect(validateEvent({ ...samples.tool_ran, ...trace, ...wrong }).ok).toBe(false);
  });
});
