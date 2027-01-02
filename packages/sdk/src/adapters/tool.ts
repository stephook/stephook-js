/**
 * A journey as one tool: what an agent reads of it, whether it can do something here, and the call.
 * The page's own code gets it from `stephook.tools()`, and an adapter such as WebMCP registers the
 * same one, so both read the same words and get the same answers.
 */
import {
  collectArgs,
  collectResults,
  statusToolName,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
  type PerformChannel,
  runGoals,
} from '@stephook/protocol';
import type { CallStatus } from '../perform/result';
import { isAt } from '../path';
import type { AdapterContext, JourneyTools } from '../seams';
import type { AgentTool } from './connection';

const statuses: readonly CallStatus[] = [
  'completed',
  'waiting_for_confirmation',
  'ready_to_continue',
  'rejected',
  'failed',
  'declined',
  'abandoned',
  'not_run',
];

/** A schema as written in the journey. Agents need a description of everything: the id is the last resort. */
function describe(properties: Record<string, JsonSchema>): Record<string, JsonSchema> {
  return Object.fromEntries(
    Object.entries(properties).map(([id, schema]) => [
      id,
      { ...schema, description: schema.description ?? schema.title ?? id.replaceAll('-', ' ') },
    ]),
  );
}

export function describeTool(journey: JourneyData, context: AdapterContext): AgentTool {
  const args = collectArgs(journey);
  const results = collectResults(journey);
  const steps = [...walkSteps(journey.steps)];
  const properties = describe(args.properties);
  let { required } = args;
  // While a run waits for the user, a call only says what changes. Not after a refusal: an agent tries
  // again at once, with the tool as it knows it.
  const run = context.run()?.snapshot();
  if (run?.status === 'active' && context.keep().owed && !run.context.rejected) {
    const order = steps.map(stepId);
    const at = order.indexOf(run.value);
    const isPast = (id: string) => at < 0 || order.indexOf(id) < at;
    required = required.filter((id) => !isPast(id));
    if (Object.keys(args.properties).some(isPast)) {
      properties.replace ??= {
        type: 'array',
        items: { type: 'string', enum: Object.keys(args.properties) },
        description:
          'Arguments to put in place of what the user typed on the page. Only when the user asks you to.',
      } as JsonSchema;
    }
  }
  return {
    name: context.toolName,
    ...(journey.title !== undefined && { title: journey.title }),
    description: context.toolDescription(),
    inputSchema: { ...args, properties, required },
    outputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: statuses,
          description:
            'completed: the steps are done, and goal says whether the task succeeded. waiting_for_confirmation: the user has to confirm or fill something in on the page, so tell them. ready_to_continue: call the tool to go on. rejected: correct the value the message names, then call again. Any other: the task is not done.',
        },
        goal: {
          type: 'string',
          enum: runGoals,
          description: 'What the site said of the task. unknown: it gave no sign.',
        },
        message: { type: 'string', description: 'What to do next.' },
        changedByUser: {
          type: 'array',
          items: { type: 'string' },
          description: 'Arguments the user changed on the page. Theirs stands.',
        },
        results: {
          type: 'object',
          description: 'What the page showed.',
          properties: describe(results.properties),
        },
        report: { type: 'object', description: "Details of the site's answer." },
        error: { type: 'object', description: 'What went wrong, and at which argument.' },
        fields: { type: 'array', description: 'Each argument the site refused, and why.' },
      },
      required: ['status'],
    },
    consequential: steps.some(
      (step) => step.confirm !== undefined && context.confirmRequired(stepId(step)).value,
    ),
    readOnly: false,
    untrustedContent: true,
  };
}

export function createTool(
  journey: JourneyData,
  context: AdapterContext,
  channel: PerformChannel,
): JourneyTools {
  const tool = {
    describe: () => describeTool(journey, context),
    isUseful: () =>
      journey.start === undefined ||
      isAt(journey.start) ||
      context.run()?.snapshot().status === 'active' ||
      // An agent that has not heard how it went must find the tool.
      context.keep().owed === true,
    async call(input: unknown, signal: AbortSignal) {
      const from = Date.now();
      const { toolName } = context;
      // An agent from outside is no part of the site's own conversation.
      const of = channel === 'bot' ? context.trace?.()() : undefined;
      // The run's id is for the event. The agent has no use for it.
      const { runId, ...result } = await context.perform(input, signal);
      // Never the message: it can be the site's own, with what the user typed in it.
      const { kind, step } = result.error ?? {};
      context.emit({
        type: 'tool_call',
        ...(runId !== undefined && { runId }),
        toolName,
        channel,
        status: result.status,
        ...(result.goal !== undefined && { goal: result.goal }),
        ms: Date.now() - from,
        ...(kind !== undefined && { errorKind: kind }),
        ...(step !== undefined && { stepId: step }),
        ...of,
      });
      return result;
    },
  };
  return {
    tool,
    status: {
      describe: () => ({
        name: statusToolName(context.toolName),
        description: `Says how ${context.toolName} is going, and what the user changed on the page. Call it when the user next writes: they may be done there, or have changed something, without saying so. It changes nothing. Calling ${context.toolName} once it is done starts a new one.`,
        inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
        outputSchema: tool.describe().outputSchema,
        consequential: false,
        readOnly: true,
        untrustedContent: true,
      }),
      // While there is something to ask: a call's run goes on, or is over and this is still the page
      // where the agent heard so.
      isUseful() {
        const { channel, told } = context.keep();
        return (
          channel !== 'page' &&
          context.run() !== undefined &&
          (told === undefined || told === location.href)
        );
      },
      // No event: asking is no work on the page.
      async call(_input, signal) {
        const result = await context.check(signal);
        delete result.runId;
        return result;
      },
    },
  };
}
