import { stephook } from '@stephook/sdk/browser';

await stephook.init({
  siteKey: 'us1_abc123',
  // Your chat's own id for the conversation. Asked at each call.
  trace: () => ({ workflow: 'support-chat', id: chat.conversationId }),
});

// Your own code, as it is today.
declare const chat: { conversationId: string | undefined };
