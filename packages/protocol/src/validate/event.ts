import { z } from 'zod';
import {
  agentClasses,
  agentSignals,
  BATCH_MAX_EVENTS,
  bindings,
  bundleRejections,
  bundleSources,
  callErrorKinds,
  callStatuses,
  confirmAnswers,
  connectionFailures,
  EVENT_SCHEMA_VERSION,
  installs,
  linkIgnoredReasons,
  markerProblems,
  runEndReasons,
  apiErrorKinds,
  apiToolStatuses,
  CALLS_ALLOWED_MAX,
  callUsers,
  toolKinds,
  TOOLS_WRAPPED_MAX,
  TRACE_OPEN_MAX,
  traceStatuses,
  toolRunStatuses,
  transitionCauses,
  variableOutcomes,
  type AnyEvent,
  type EventBatch,
} from '../event';
import { confirmLevels, stepKinds } from '../journey';
import { runChannels, runGoals, runPaths, stepErrorKinds } from '../machine';
import { codeOf, pathOf, problem, type ValidationError } from './error';
import { journeyIdPattern } from '../identity';
import { apiCall, apiName } from './api-tool';
import { traceIdPattern, workflowNamePattern } from '../trace';
import { wrappedToolName } from './server';
import { intentSchema, KEY, markerValue, NAME, registry, toolName } from './schema';

export const EVENT_SCHEMA_ID = `https://stephook.com/schemas/event/v${EVENT_SCHEMA_VERSION}.json`;

function described<T extends z.ZodType>(schema: T, description: string): T {
  registry.add(schema, { description });
  return schema;
}

const journeyId = described(z.string().regex(journeyIdPattern), "The journey's id.");
/** A step id, a path, or the state after the last step. A new one each time, with its own words. */
const state = () => z.string().regex(NAME);
const stepId = described(state(), 'The id of the step.');
const stepKind = described(z.enum(stepKinds), 'The kind of the step.');
const marker = described(z.string().regex(KEY), 'The data-stephook the step looks for.');
const ms = described(z.int().nonnegative(), 'How long it took, in milliseconds.');
const isTrusted = described(
  z.boolean(),
  "Whether the browser says a person's own input did it. Absent where nothing was pressed.",
);
/** An id or a name that somebody else chose: bounded, and no more is known of it. */
const label = (max: number) => z.string().min(1).max(max);
const thrown = described(label(64), 'The name of what was thrown. Never its message.');
/** The names of arguments. Never their values. */
const names = (description: string) =>
  described(z.array(z.string().regex(NAME).max(64)).max(64), description);

/** The piece of work a call belongs to. */
const trace = {
  traceId: described(
    z.string().regex(traceIdPattern),
    "The company's own id of the conversation or the job. Never a person's.",
  ),
  workflow: described(
    z.string().regex(workflowNamePattern),
    'What kind of work it is, such as support-chat.',
  ),
  tracePart: described(
    label(64),
    'Random: one load of a page, or one stephook.trace on a server. traceCall counts within it.',
  ),
};
const ofTrace = {
  traceId: trace.traceId.optional(),
  workflow: trace.workflow.optional(),
  tracePart: trace.tracePart.optional(),
  traceCall: described(
    z.int().positive(),
    'The place of the call in its part, from 1, in the order the calls began.',
  ).optional(),
};

/** What every event carries. */
const envelope = {
  schemaVersion: described(
    z.literal(EVENT_SCHEMA_VERSION),
    "The version of this format. It goes up when a field's meaning changes or a field goes.",
  ),
  eventId: described(label(64), 'Random, one per event: an event received twice is counted once.'),
  at: described(
    z.int().nonnegative(),
    "When it happened by the page's clock, in milliseconds since 1970. For order within a run.",
  ),
  site: described(label(128), 'The site key.').optional(),
  configHash: described(
    z.string().regex(/^[0-9a-f]{64}$/),
    'Names the content of the bundle in use.',
  ).optional(),
  bundleVersion: described(z.int().positive(), 'The release of the bundle in use.').optional(),
  source: described(
    z.enum(bundleSources),
    'Where the bundle in use came from: StepHook on this page, the copy saved on an earlier page, a local file in development, or none.',
  ),
  sdkVersion: described(label(32), 'The version of the SDK on the page.'),
  install: described(z.enum(installs), 'How the SDK got onto the page.'),
  pageVisitId: described(
    label(64),
    'Random, one per load of a page and the same on every event from that load. It is not kept in the browser and names nobody.',
  ).optional(),
  sessionId: described(
    label(128),
    "The page's own analytics id for the visit, when its code gives one.",
  ).optional(),
  personId: described(
    label(128),
    "The page's own analytics id for the person, when its code gives one.",
  ).optional(),
  intent: described(intentSchema.optional(), "The journey's intent, on an event about a journey."),
  variant: described(
    label(64),
    'The variant of an experiment the visit is in, when there is one.',
  ).optional(),
  rule: described(
    label(64),
    'On an event about a journey: the id of the targeting rule that matched the visitor.',
  ).optional(),
  agent: described(
    z.enum(agentClasses),
    'Who the SDK takes the visitor to be: signed, declared, likely_agent or human. An estimate.',
  ).optional(),
  agentName: described(
    label(64),
    "The agent's own name for itself, from its user agent, when it gives one.",
  ).optional(),
};

/** What an event of a run carries. */
const run = {
  journeyId,
  runId: described(label(64), 'The run. One for the whole journey, over every page it crosses.'),
  journeyVersion: described(label(128), 'Names the journey as it was when the run started.'),
  channel: described(
    z.enum(runChannels),
    "What drove the run: page (nobody performed it), webmcp (an agent called its tool), url (a link), bot (the site's own code) or test.",
  ),
};

const kind = <Type extends string, Shape extends z.ZodRawShape>(
  type: Type,
  description: string,
  shape: Shape,
) => described(z.strictObject({ type: z.literal(type), ...envelope, ...shape }), description);

const call = {
  runId: run.runId.optional(),
  journeyId,
  status: described(
    z.enum(callStatuses),
    'How the call ended: a path, rejected (the site refused a value), not_run, or waiting_for_confirmation at a confirmation.',
  ),
  goal: described(z.enum(runGoals), 'Whether the goal was met, once the run is over.').optional(),
  ms,
  errorKind: described(z.enum(callErrorKinds), 'What stopped the call.').optional(),
  stepId: stepId.optional(),
};

const kinds = [
  kind('run_started', 'A run started.', run),
  kind('transition', 'A step was done, and the run moved from one state to another.', {
    ...run,
    stepId,
    stepKind: stepKind.optional(),
    from: described(state(), 'The state the run was in: a step id.'),
    to: described(state(), 'The state it is in now: a step id, goal, or the path it ended on.'),
    cause: described(z.enum(transitionCauses), 'Why the run moved.'),
    isTrusted: isTrusted.optional(),
    offPath: described(
      z.literal(true),
      'The run was not at this step, so nothing moved.',
    ).optional(),
  }),
  kind(
    'step_error',
    'A step went wrong. rejected is the site refusing an input: the run stays at the step. Any other kind ends the run.',
    {
      journeyId,
      runId: run.runId.optional(),
      journeyVersion: run.journeyVersion.optional(),
      channel: run.channel.optional(),
      stepId,
      stepKind: stepKind.optional(),
      errorKind: described(z.enum(stepErrorKinds), 'What went wrong.'),
      marker: marker.optional(),
      value: described(
        markerValue,
        'The data-stephook-id that narrows the marker: a public id.',
      ).optional(),
      problem: described(
        z.enum(markerProblems),
        'What is wrong with the marker on the page.',
      ).optional(),
      found: described(
        label(128),
        'What was there instead: the kind of element, or how many.',
      ).optional(),
      isTrusted: isTrusted.optional(),
    },
  ),
  kind('confirm', 'The user answered a confirmation, or left it until the run went stale.', {
    ...run,
    stepId,
    stepKind: stepKind.optional(),
    level: described(z.enum(confirmLevels), 'The level the journey declares for the step.'),
    answer: described(
      z.enum(confirmAnswers),
      'What the user did. stale: nobody answered before the run went stale.',
    ),
    isTrusted: isTrusted.optional(),
  }),
  kind(
    'run_ended',
    'A run is over. Two facts: how the journey went (path), and whether its goal was met (goal).',
    {
      ...run,
      path: described(z.enum(runPaths), 'How the journey went.'),
      goal: described(z.enum(runGoals), 'Whether its goal was met.'),
      stepId: described(state(), 'The step the run ended at.').optional(),
      reason: described(z.enum(runEndReasons), 'Why an abandoned run ended.').optional(),
      errorKind: described(z.enum(stepErrorKinds), 'What failed the run.').optional(),
      marker: marker.optional(),
      ms: described(
        z.int().nonnegative(),
        'How long the run took, over every page it crossed, in milliseconds.',
      ),
      report: described(
        z.record(z.string().max(128), z.unknown()),
        "The fields the journey's goal names, from the response that met it. Nothing else of the response.",
      ).optional(),
      agentSignals: described(
        z.array(z.enum(agentSignals)).max(agentSignals.length),
        'The signals that had fired in the visit by the end of the run.',
      ).optional(),
    },
  ),
  kind(
    'partial_fill',
    'No longer sent. A link was opened. The names of the arguments it left for the user. Never a value, never the link.',
    {
      journeyId,
      runId: run.runId.optional(),
      missing: names('Required arguments the link left out.'),
      invalid: names('Arguments whose value the journey does not take.'),
      ignored: names('Arguments no link may fill, such as a password.'),
      unknown: described(z.int().nonnegative(), 'How many names the journey does not have.'),
      via: described(label(64), 'What the link says sent it. Checked by nobody.').optional(),
    },
  ),
  kind(
    'variable',
    'A call came to a step that takes its value from a variable of the page. Never the value. The last one of a run stands.',
    {
      journeyId,
      runId: run.runId.optional(),
      stepId,
      outcome: described(
        z.enum(variableOutcomes),
        "What came of it: used, not_needed (the field had a value, or the caller gave one), not_set, invalid (the step can't take the value) or refused (by the site).",
      ),
    },
  ),
  kind('unknown_journey', 'No longer sent. A link named a journey the site does not have.', {
    name: described(
      z.union([journeyId, z.literal('invalid')]),
      "The id the link named if it could be a journey's, or invalid.",
    ),
  }),
  kind('link_ignored', 'No longer sent. A link was read and not acted on.', {
    journeyId: journeyId.optional(),
    reason: described(z.enum(linkIgnoredReasons), 'Why the link was left alone.'),
  }),
  kind(
    'link_performed',
    'No longer sent. A link did what it could, up to the first confirmation.',
    call,
  ),
  kind('tool_call', "An agent called a journey's tool, and the call answered.", {
    ...call,
    toolName,
    channel: run.channel,
    ...ofTrace,
  }),
  kind(
    'tool_ran',
    'A tool that is no journey ran. Never what went in, what came out or what was thrown.',
    {
      kind: described(
        z.enum(toolKinds),
        "What the tool is made of: wrapped is a function of the company's own.",
      ),
      toolName: described(wrappedToolName, "Its name in the company's code."),
      status: described(z.enum(toolRunStatuses), 'Whether its function returned or threw.'),
      ms: described(z.int().nonnegative(), 'How long it took, in milliseconds.'),
      channel: run.channel,
      server: described(
        z.literal(true),
        "It ran on the company's server. Taken only with the server key.",
      ).optional(),
      ...ofTrace,
    },
  ),
  kind(
    'tools_wrapped',
    "A page wraps the company's own tools that have no words in StepHook yet. Names only.",
    {
      tools: described(
        z.array(wrappedToolName).min(1).max(TOOLS_WRAPPED_MAX),
        "Their names in the company's code.",
      ),
    },
  ),
  kind('api_tool_ran', 'A call of an API tool ended. Never what was sent or what came back.', {
    toolName,
    status: described(
      z.enum(apiToolStatuses),
      'How it ended. may_have_happened: it was sent, and no answer came.',
    ),
    errorKind: described(z.enum(apiErrorKinds), 'What stopped it.').optional(),
    ms: described(
      z.int().nonnegative(),
      'How long the service took, in milliseconds. 0 when nothing was sent.',
    ),
    channel: run.channel,
    ...ofTrace,
  }),
  kind(
    'trace_ran',
    'The work inside one stephook.trace on a server is over. Sent again when a call begins or answers later: the newest stands.',
    {
      ...trace,
      server: described(z.literal(true), 'Only a server sends it, with its server key.'),
      status: described(z.enum(traceStatuses), 'Whether its function returned or threw.'),
      ms: described(z.int().nonnegative(), 'How long it took, in milliseconds.'),
      calls: described(z.int().nonnegative(), 'How many calls of tools began.'),
      open: described(
        z
          .array(z.strictObject({ call: z.int().positive(), toolName: wrappedToolName }))
          .max(TRACE_OPEN_MAX),
        'The calls that have not answered, by their traceCall.',
      ).optional(),
    },
  ),
  kind(
    'calls_allowed',
    'The calls to the company’s own service that a page lets tools make. Never a value.',
    {
      calls: z
        .array(
          z.strictObject({
            api: described(apiName, "The service's name in the page's code."),
            call: described(apiCall, 'The method and the path, with a name for what varies.'),
            who: described(z.enum(callUsers), 'Who may make it.'),
            reads: described(z.boolean(), 'It changes nothing.'),
          }),
        )
        .min(1)
        .max(CALLS_ALLOWED_MAX),
    },
  ),
  kind('connection', "A journey's tool was offered through an agent interface, or could not be.", {
    journeyId,
    toolName,
    protocol: described(label(32), 'The interface, such as webmcp.'),
    protocolVersion: described(label(32), 'Its version, where it has one.').optional(),
    ok: described(z.boolean(), 'Whether the tool is offered.'),
    binding: described(
      z.enum(bindings),
      'What answers: the browser itself, a polyfill, or something else.',
    ).optional(),
    reason: described(z.enum(connectionFailures), 'Why the tool could not be offered.').optional(),
    thrown: thrown.optional(),
  }),
  kind('settings_rejected', 'A site bundle failed a check. The bundle in use stays.', {
    reason: described(z.enum(bundleRejections), 'The check that failed.'),
  }),
  kind('sdk_error', 'Something went wrong inside the SDK. The page carries on.', {
    journeyId: journeyId.optional(),
    during: described(label(64), 'What the SDK was doing, such as webmcp.attach.'),
    thrown,
  }),
] as const;

/** The schema of one event. `event.v1.json` is generated from it. */
export const eventSchema = z.discriminatedUnion('type', kinds);

/** The schema of what a page sends. */
export const eventBatchSchema = z.strictObject({
  events: z.array(eventSchema).min(1).max(BATCH_MAX_EVENTS),
});

export function buildEventJsonSchema(): Record<string, unknown> {
  const { $schema, ...schema } = z.toJSONSchema(eventSchema, {
    target: 'draft-2020-12',
    metadata: registry,
  });
  return { $schema, $id: EVENT_SCHEMA_ID, title: 'StepHook event', ...schema };
}

export type EventValidation =
  { ok: true; event: AnyEvent } | { ok: false; errors: ValidationError[] };

export type BatchValidation =
  { ok: true; batch: EventBatch } | { ok: false; errors: ValidationError[] };

const errorsOf = (error: z.ZodError, root: unknown): ValidationError[] =>
  error.issues.map((issue) =>
    problem(
      pathOf(issue),
      codeOf(issue, root),
      issue.code === 'unrecognized_keys'
        ? `Unknown field: ${issue.keys.map((key) => `"${key}"`).join(', ')}.`
        : `${issue.message}.`,
    ),
  );

/** Checks one event as StepHook receives it. An unknown field is an error: nothing rides along. */
export function validateEvent(value: unknown): EventValidation {
  const parsed = eventSchema.safeParse(value);
  if (parsed.success) return { ok: true, event: parsed.data as unknown as AnyEvent };
  return { ok: false, errors: errorsOf(parsed.error, value) };
}

/** Checks what a page sends: its events, and how many. Its size in bytes is for the receiver. */
export function validateEventBatch(value: unknown): BatchValidation {
  const parsed = eventBatchSchema.safeParse(value);
  if (parsed.success) return { ok: true, batch: parsed.data as unknown as EventBatch };
  return { ok: false, errors: errorsOf(parsed.error, value) };
}
