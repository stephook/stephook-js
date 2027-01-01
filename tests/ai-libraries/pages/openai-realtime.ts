import { RealtimeAgent, RealtimeSession, tool } from '@openai/agents-realtime';
import { z } from 'zod';
import { CODE, NAME, question, type Library } from './library';

export const start: Library = async (work, wrap) => {
  const track = tool({
    name: NAME,
    description: CODE,
    parameters: z.object({ id: z.string() }),
    execute: work,
  });
  const agent = new RealtimeAgent({ name: 'bot', tools: wrap([track]) });
  const session = new RealtimeSession(agent, { transport: 'websocket', model: 'gpt-realtime-2' });
  await session.connect({ apiKey: 'ek_none' });
  return async () => {
    const answered = new Promise<void>((resolve) => {
      session.on('transport_event', (event) => {
        if (event.type === 'response.output_text.done') resolve();
      });
    });
    session.sendMessage(question);
    await answered;
  };
};
