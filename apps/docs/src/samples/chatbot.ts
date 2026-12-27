import { stephook } from '@stephook/sdk/browser';

interface ToolCall {
  name: string;
  input: Record<string, unknown>;
}

/** Your own request to your model, through your server: the messages and the tools go in. */
declare function askModel(
  messages: unknown[],
  tools: { name: string; description: string; inputSchema: object }[],
): Promise<{ text: string; calls: ToolCall[] }>;

export async function answer(messages: unknown[]): Promise<string> {
  for (;;) {
    // The tools of the page the user is on now. A call can lead to another page, so ask each time.
    const tools = await stephook.tools();
    const reply = await askModel(
      messages,
      tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
    );
    messages.push(reply);
    if (reply.calls.length === 0) return reply.text;

    for (const { name, input } of reply.calls) {
      const tool = tools.find((each) => each.name === name);
      // Plain data that says how it went. Hand it to the model as it is.
      const result = tool ? await tool.call(input) : { status: 'not_run' };
      messages.push({ tool: name, result });
    }
  }
}
