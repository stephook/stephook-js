import { stephook } from '@stephook/sdk/browser';

export interface ChatRequest {
  /** What the user typed, or the results of the calls the model asked for. */
  input: string | { id: string; name: string; result: string }[];
  /** The last answer's id, so the model remembers the conversation. */
  previous?: string | undefined;
  tools: { name: string; description: string; inputSchema: Record<string, unknown> }[];
}

export interface ChatReply {
  id: string;
  text: string;
  calls: { id: string; name: string; args: Record<string, unknown> }[];
}

let previous: string | undefined;

/** Sends a message, runs the tools the model picks, and gives its answer. */
export async function chat(message: string): Promise<string> {
  let next: Omit<ChatRequest, 'tools'> = { input: message, previous };
  // A limit, so a model that keeps calling tools can't go on forever.
  for (let turn = 0; turn < 10; turn++) {
    // Ask each time: a call can lead to another page, which has other tools.
    const tools = await stephook.tools();
    const request: ChatRequest = {
      ...next,
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema: { ...inputSchema },
      })),
    };
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!response.ok) throw new Error(`The chat answered ${response.status}`);
    const reply = (await response.json()) as ChatReply;
    if (reply.calls.length === 0) {
      previous = reply.id;
      return reply.text;
    }

    const results = [];
    // One at a time: they act on the same page.
    for (const { id, name, args } of reply.calls) {
      const tool = tools.find((each) => each.name === name);
      const result = tool ? await tool.call(args) : { status: 'not_run' };
      results.push({ id, name, result: JSON.stringify(result) });
    }
    next = { input: results, previous: reply.id };
  }
  throw new Error('The model called too many tools');
}
