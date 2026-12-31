/**
 * A stand-in for the model providers' APIs, at the network. The "model" calls the first tool it is
 * offered, reads what comes back, and says "ok". So a library runs its own whole loop, and what it
 * really sent is there to look at.
 */

/** A tool as a provider was told of it. */
export interface Offered {
  name: string;
  description: string | undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each provider's own JSON
export type Json = Record<string, any>;

const ARGUMENTS = { id: 'A1' };

const stream = (events: Json[], end = '') =>
  new Response(
    events
      .map(
        (event) =>
          `${event.type ? `event: ${String(event.type)}\n` : ''}data: ${JSON.stringify(event)}\n\n`,
      )
      .join('') + end,
    { headers: { 'content-type': 'text/event-stream' } },
  );

function openaiResponses(body: Json, name: string): Response {
  const done =
    Array.isArray(body.input) &&
    body.input.some((item: Json) => item.type === 'function_call_output');
  const item: Json = done
    ? {
        type: 'message',
        id: 'm1',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'ok', annotations: [] }],
      }
    : {
        type: 'function_call',
        id: 'f1',
        call_id: 'c1',
        name,
        arguments: JSON.stringify(ARGUMENTS),
        status: 'completed',
      };
  const response = {
    id: 'r1',
    object: 'response',
    created_at: 1,
    model: body.model,
    status: 'completed',
    output: [item],
    usage: {
      input_tokens: 1,
      output_tokens: 1,
      total_tokens: 2,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens_details: { reasoning_tokens: 0 },
    },
  };
  if (!body.stream) return Response.json(response);
  return stream([
    { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
    {
      type: 'response.output_item.added',
      output_index: 0,
      item: done ? { ...item, content: [] } : { ...item, arguments: '' },
    },
    done
      ? {
          type: 'response.output_text.delta',
          item_id: 'm1',
          output_index: 0,
          content_index: 0,
          delta: 'ok',
        }
      : {
          type: 'response.function_call_arguments.done',
          item_id: 'f1',
          output_index: 0,
          arguments: item.arguments,
        },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response },
  ]);
}

function openaiChat(body: Json, name: string): Response {
  const done = body.messages.some(({ role }: Json) => role === 'tool');
  const message = done
    ? { role: 'assistant', content: 'ok' }
    : {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            index: 0,
            id: 'c1',
            type: 'function',
            function: { name, arguments: JSON.stringify(ARGUMENTS) },
          },
        ],
      };
  const finish = done ? 'stop' : 'tool_calls';
  if (body.stream) {
    const chunk = (delta: Json, finish_reason: string | null) => ({
      id: 'x',
      object: 'chat.completion.chunk',
      model: body.model,
      choices: [{ index: 0, delta, finish_reason }],
    });
    return stream([chunk(message, null), chunk({}, finish)], 'data: [DONE]\n\n');
  }
  return Response.json({
    id: 'x',
    object: 'chat.completion',
    created: 1,
    model: body.model,
    choices: [{ index: 0, finish_reason: finish, message }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
}

function anthropic(body: Json, name: string): Response {
  const done = body.messages.some(
    ({ content }: Json) =>
      Array.isArray(content) && content.some(({ type }: Json) => type === 'tool_result'),
  );
  return Response.json({
    id: 'm1',
    type: 'message',
    role: 'assistant',
    model: body.model,
    usage: { input_tokens: 1, output_tokens: 1 },
    stop_reason: done ? 'end_turn' : 'tool_use',
    content: [
      done ? { type: 'text', text: 'ok' } : { type: 'tool_use', id: 't1', name, input: ARGUMENTS },
    ],
  });
}

/** Answers for the providers. Records what each request offered the model, and what came back. */
export function createProviders() {
  const offered: Offered[][] = [];
  const bodies: string[] = [];
  return {
    offered,
    bodies,
    answer(url: string, body: Json): Response {
      bodies.push(JSON.stringify(body));
      const tools: Offered[] = (body.tools ?? []).map((tool: Json) => {
        const { name, description } = tool.function ?? tool;
        return { name, description };
      });
      // A request that goes on with a conversation the provider keeps names no tools again.
      if (tools.length > 0) offered.push(tools);
      const name = tools[0]?.name ?? '';
      if (url.includes('api.anthropic.com')) return anthropic(body, name);
      if (url.endsWith('/responses')) return openaiResponses(body, name);
      return openaiChat(body, name);
    },
  };
}
