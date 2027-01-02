import { stephook } from '@stephook/sdk/server';
import { generateText, stepCountIs, tool } from 'ai';
import { z } from 'zod';

const tools = stephook.wrap({
  readClaim: tool({
    description: 'Read a claim and its documents.',
    inputSchema: z.object({ claim: z.string() }),
    execute: ({ claim }) => readClaim(claim),
  }),
  checkPolicy: tool({
    description: 'Check what the customer is covered for.',
    inputSchema: z.object({ claim: z.string() }),
    execute: ({ claim }) => checkPolicy(claim),
  }),
});

export async function reviewClaims(claims: { id: string }[]) {
  await stephook.init({ serverKey: process.env.STEPHOOK_SERVER_KEY });

  for (const claim of claims) {
    await stephook.trace('nightly-claims', { id: claim.id }, () =>
      generateText({
        model: 'google/gemini-3.8-flash',
        system: stephook.prompt('claims-agent', {
          default: 'You review claims. Today is {{today}}. Check the policy before you decide.',
          upload: true,
          values: { today: new Date().toDateString() },
        }),
        prompt: `Review claim ${claim.id}.`,
        tools,
        stopWhen: stepCountIs(10),
      }),
    );
  }
  await stephook.flush();
}

// Your own code, as it is today.
declare function readClaim(claim: string): Promise<unknown>;
declare function checkPolicy(claim: string): Promise<unknown>;
