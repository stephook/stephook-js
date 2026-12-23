/** What agents see of a journey: one tool, its texts resolved, and the shape of its answers. */
import {
  collectArgs,
  collectResults,
  stepErrorKinds,
  stepId,
  walkSteps,
  type JourneyData,
  type JsonSchema,
  runGoals,
} from '@stephook/protocol';
import { performErrorKinds, type CallStatus } from '../perform/result';
import type { AdapterContext } from '../seams';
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
