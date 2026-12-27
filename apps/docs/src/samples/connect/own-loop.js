import { stephook } from '@stephook/sdk/browser';

const messages = [];

export async function chat(text) {
  messages.push({ role: 'user', text });
  // A limit, so a model that keeps calling tools can't go on forever.
  for (let turn = 0; turn < 10; turn++) {
    // Ask each time: a call can lead to another page, which has other tools.
    const tools = await stephook.tools();

    // Your server passes both to your model, and answers { text, calls: [{ id, name, args }] }.
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages,
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      }),
    });
    if (!response.ok) throw new Error(`The chat answered ${response.status}`);
    const reply = await response.json();
    messages.push({ role: 'assistant', ...reply });
    if (reply.calls.length === 0) return reply.text;

    // One at a time: they act on the same page.
    for (const { id, name, args } of reply.calls) {
      const tool = tools.find((each) => each.name === name);
      const result = tool ? await tool.call(args) : { status: 'not_run' };
      messages.push({ role: 'tool', id, name, result });
    }
  }
  throw new Error('The model called too many tools');
}
