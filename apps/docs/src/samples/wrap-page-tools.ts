import { stephook } from '@stephook/sdk/browser';

// Loads what your product team published. Settles in a few seconds at most, and never throws.
await stephook.init({ siteKey: 'us1_abc123' });

export const tools = stephook.wrap([
  {
    name: 'open_cart',
    description: 'Open the cart.',
    parameters: { type: 'object', properties: {} },
    run: async () => openCart(),
  },
]);

// Your own code, as it is today.
declare function openCart(): string;
