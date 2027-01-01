import { stephook } from '@stephook/sdk/browser';

void stephook.init({
  siteKey: 'us1_abc123',
  user: () => session.user?.id,
  confirm: ({ text }) => window.confirm(text),
  apis: {
    shop: {
      url: 'https://api.shop.example',
      headers: async () => ({ Authorization: `Bearer ${await session.getToken()}` }),
      calls: {
        'GET /stores': 'anyone',
        'GET /orders': 'signed-in',
        'POST /orders/:id/cancel': 'signed-in',
      },
    },
  },
});

// Your own code, as it is today.
declare const session: { user?: { id: string }; getToken(): Promise<string> };
