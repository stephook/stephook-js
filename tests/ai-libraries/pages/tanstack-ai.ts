import { toolDefinition } from '@tanstack/ai';
import { ChatClient, fetchServerSentEvents } from '@tanstack/ai-client';
import { z } from 'zod';
import { CODE, NAME, question, type Library } from './library';

export const start: Library = async (work, wrap) => {
  const track = toolDefinition({
    name: NAME,
    description: CODE,
    inputSchema: z.object({ id: z.string() }),
    outputSchema: z.string(),
  }).client(work);
  const client = new ChatClient({
    threadId: 't1',
    connection: fetchServerSentEvents('/api/ag-ui'),
    tools: wrap([track]),
  });
  return () => client.sendMessage(question);
};
