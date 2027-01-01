/** What a model is told of an API tool: its words, and how a call went. */
import {
  apiToolArgs,
  apiToolStatuses,
  fieldTree,
  isField,
  onlyReads,
  statusToolName,
  API_ROWS_MAX,
  type ApiErrorKind,
  type ApiTool,
  type ApiToolStatus,
  type FieldTree,
} from '@stephook/protocol';
import type { AgentTool } from '../adapters/connection';
import type { ToolResult } from '../perform/result';
import type { Ending } from './call';

const UNLESS = 'Try again only if they ask.';

const said: Record<ApiErrorKind, string> = {
  invalid_arguments: 'A value can’t be used here. Nothing was sent.',
  no_value: 'The site has no value for something this needs. Nothing was sent.',
  signed_out: 'The user has to sign in first. Tell them.',
  user_changed:
    'The user of this page changed, so nothing was sent. Ask who is there now before you call again.',
  busy: 'The user still has to answer another question. Nothing was sent. Call again after that.',
  cancelled: 'The call was stopped.',
  refused: `The service did not do it. Tell the user. ${UNLESS}`,
  unreachable: `The service gave no answer. Tell the user. ${UNLESS}`,
  unexpected: `This did not work. Tell the user. ${UNLESS}`,
};

const ends: Partial<Record<ApiToolStatus, string>> = {
  declined:
    'The user said no. Nothing was sent. Do not try again, and make no other change that belonged with it, unless they ask.',
  abandoned: 'The user did not answer, so nothing was sent. Ask whether they still want it.',
  may_have_happened:
    'It was sent, and no answer came. It may have happened or not. Do not call again: look it up first if another tool can, and tell the user.',
};

/** Nothing was done, and why. */
export const refusal = (
  kind: ApiErrorKind,
  message: string = said[kind],
  argument?: string,
): ToolResult => ({
  status: 'not_run',
  error: { kind, message, ...(argument !== undefined && { argument }) },
});

export function resultOf({ status, kind, results, isCut }: Ending): ToolResult {
  const message = isCut ? 'There is more than this answer shows.' : ends[status];
  return {
    status,
    ...(message && { message }),
    ...(results && { results }),
    ...(kind && status !== 'may_have_happened' && { error: { kind, message: said[kind] } }),
  };
}

export const waiting = (name: string): ToolResult => ({
  status: 'waiting_for_confirmation',
  message: `The user is being asked to confirm this on the page. Nothing was sent yet. Tell them. Do not check yet: when they write again, call ${statusToolName(name)} first.`,
});

/** A tree of fields as JSON Schema. What kind of value each one is, only the service knows. */
function schemaOf(tree: FieldTree): object {
  const inside = tree['[]'];
  const of = (each: FieldTree[string]) =>
    isField(each) ? { description: each.description ?? each.at } : schemaOf(each);
  if (inside) return { type: 'array', items: of(inside), maxItems: API_ROWS_MAX };
  return {
    type: 'object',
    properties: Object.fromEntries(Object.entries(tree).map(([key, each]) => [key, of(each)])),
  };
}

function outputOf({ returns = [] }: ApiTool, changes: boolean) {
  const results = returns.length > 0 && schemaOf(fieldTree(returns));
  return {
    type: 'object',
    properties: {
      status: {
        type: 'string',
        enum: changes
          ? [...apiToolStatuses, 'waiting_for_confirmation']
          : apiToolStatuses.filter((each) => !(each in ends)),
        description: changes
          ? 'completed: it is done. waiting_for_confirmation: the user has to answer on the page, so tell them. may_have_happened: do not call again. Any other: it is not done.'
          : 'completed: results has the answer. Any other: there is none.',
      },
      message: { type: 'string', description: 'What to do next.' },
      ...(results && {
        results: 'items' in results ? { type: 'object', properties: { items: results } } : results,
      }),
      error: { type: 'object', description: 'What went wrong.' },
    },
    required: ['status'],
  };
}

export const describeApiTool = (tool: ApiTool, changes = !onlyReads(tool.call)): AgentTool => ({
  name: tool.name,
  ...(tool.title !== undefined && { title: tool.title }),
  description: tool.description,
  inputSchema: apiToolArgs(tool),
  outputSchema: outputOf(tool, changes),
  consequential: changes,
  readOnly: !changes,
  untrustedContent: true,
});

export const describeStatus = (tool: ApiTool): AgentTool => ({
  name: statusToolName(tool.name),
  description: `Says how the last call of ${tool.name} is going. Call it when the user next writes: they may have answered on the page without saying so. It changes nothing.`,
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  outputSchema: outputOf(tool, true),
  consequential: false,
  readOnly: true,
  untrustedContent: true,
});
