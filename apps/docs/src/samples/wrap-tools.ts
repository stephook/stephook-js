import { stephook } from '@stephook/sdk/server';
import { stepCountIs, streamText, tool, type ModelMessage } from 'ai';
import { z } from 'zod';

const tools = stephook.wrap({
  trackOrder: tool({
    description: 'Look up where an order is.',
    inputSchema: z.object({ orderNumber: z.string() }),
    execute: ({ orderNumber }) => findOrder(orderNumber),
  }),
});

export async function answer(messages: ModelMessage[]) {
  await stephook.init({ serverKey: process.env.STEPHOOK_SERVER_KEY });

  return streamText({
    model: 'google/gemini-3.8-flash',
    messages,
    tools,
    stopWhen: stepCountIs(5),
    // On a serverless host, the counts leave before the function ends.
    onFinish: () => stephook.flush(),
  });
}

// Your own code, as it is today.
declare function findOrder(orderNumber: string): Promise<{ status: string }>;
