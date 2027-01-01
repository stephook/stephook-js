import { CODE, NAME, question, type Library } from './library';

export const start: Library = async (work, wrap) => {
  const tools = wrap([
    { name: NAME, description: CODE, parameters: { type: 'object' }, run: work },
  ]);
  return async () => {
    const messages: unknown[] = [{ role: 'user', content: question }];
    for (;;) {
      const response = await fetch('/api/own-loop', {
        method: 'POST',
        body: JSON.stringify({ messages, tools }),
      });
      const answer = (await response.json()) as { call?: { name: string; input: unknown } };
      if (!answer.call) return;
      const { name, input } = answer.call;
      const content = await tools.find((tool) => tool.name === name)!.run(input);
      messages.push({ role: 'tool', content });
    }
  };
};
