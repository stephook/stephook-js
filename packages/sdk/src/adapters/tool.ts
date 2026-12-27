/**
 * A journey as one tool: what an agent reads of it, whether it can do something here, and the call.
 * The page's own code gets it from `stephook.tools()`, and an adapter such as WebMCP registers the
 * same one, so both read the same words and get the same answers.
 */
import {
  collectArgs,
  collectResults,
  stepErrorKinds,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
  type PerformChannel,
  runGoals,
} from '@stephook/protocol';
import { performErrorKinds, type CallStatus } from '../perform/result';
import { isAt } from '../path';
import type { AdapterContext, JourneyTool } from '../seams';
import type { AgentTool } from './connection';

const statuses: readonly CallStatus[] = [
  'completed',
  'waiting_for_confirmation',
  'rejected',
  'failed',
  'declined',
  'abandoned',
  'not_run',
];

const text = { type: 'string' };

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
  return {
    name: context.toolName,
    ...(journey.title !== undefined && { title: journey.title }),
    description: context.toolDescription(),
    inputSchema: { ...args, properties: describe(args.properties) },
    outputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: statuses,
          description:
            'completed: the steps are done, and goal says whether the task succeeded. waiting_for_confirmation: the page waits for the user to confirm or to fill something in, so tell them, then call again. rejected: correct the value the message names, then call again. Any other: the task is not done.',
        },
        goal: {
          type: 'string',
          enum: runGoals,
          description:
            'Once the task is over. met: the site confirmed it. not_met: the site refused it. unknown: the site gave no sign.',
        },
        message: {
          ...text,
          description: 'What to do next, or what the user has to do on the page.',
        },
        results: {
          type: 'object',
          description: 'What the page showed.',
          properties: describe(results.properties),
        },
        report: { type: 'object', description: "Details of the site's answer." },
        error: {
          type: 'object',
          description: 'What went wrong.',
          properties: {
            kind: { type: 'string', enum: [...stepErrorKinds, ...performErrorKinds] },
            step: text,
            argument: text,
            message: text,
          },
          required: ['kind', 'message'],
        },
        fields: {
          type: 'array',
          description: 'Each argument the site refused, with its message.',
          items: {
            type: 'object',
            properties: { argument: text, message: text },
            required: ['argument', 'message'],
          },
        },
      },
      required: ['status'],
    },
    consequential: steps.some(
      (step) => step.confirm !== undefined && context.confirmRequired(stepId(step)).value,
    ),
    untrustedContent: true,
  };
}

export function createTool(
  journey: JourneyData,
  context: AdapterContext,
  channel: PerformChannel,
): JourneyTool {
  return {
    describe: () => describeTool(journey, context),
    isUseful: () =>
      journey.start === undefined ||
      isAt(journey.start) ||
      context.run()?.snapshot().status === 'active' ||
      // An agent told to call again once the user has confirmed must find the tool.
      context.keep().owed === true,
    async call(input, signal) {
      const from = Date.now();
      const { toolName } = context;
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
      });
      return result;
    },
  };
}
