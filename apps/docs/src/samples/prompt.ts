import { stephook } from '@stephook/sdk/server';

await stephook.init({ serverKey: process.env.STEPHOOK_SERVER_KEY });

export const system = () =>
  stephook.prompt('claims-agent', {
    default: 'You review claims. Today is {{today}}. Check the policy before you decide.',
    upload: true,
    values: { today: new Date().toDateString() },
  });
