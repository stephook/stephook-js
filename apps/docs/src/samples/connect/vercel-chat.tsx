'use client';

import { useChat } from '@ai-sdk/react';
import { stephook } from '@stephook/sdk/browser';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from 'ai/ui';

/** The names the model was given of this page's tools. */
const pageTools = new Set<string>();

const transport = new DefaultChatTransport({
  api: '/api/chat',
  // Runs for each request: a call can lead to another page, which has other tools.
  body: async () => {
    const tools = await stephook.tools();
    for (const { name } of tools) pageTools.add(name);
    return { tools };
  },
});

export function Chat() {
  const { messages, sendMessage, addToolOutput } = useChat({
    transport,
    // Once the page has run the calls, the model gets the results.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    async onToolCall({ toolCall }) {
      // Also called for your server's own tools, which have run already.
      if (!toolCall.dynamic || !pageTools.has(toolCall.toolName)) return;
      const output = await stephook.callTool(toolCall.toolName, toolCall.input);
      // Don't await this one: the AI SDK would wait for itself.
      void addToolOutput({ tool: toolCall.toolName, toolCallId: toolCall.toolCallId, output });
    },
  });

  return (
    <form action={(form: FormData) => void sendMessage({ text: String(form.get('message')) })}>
      {messages.map(({ id, role, parts }) => (
        <p key={id}>
          {role}: {parts.map((part) => (part.type === 'text' ? part.text : ''))}
        </p>
      ))}
      <input name="message" aria-label="Message" />
      <button>Send</button>
    </form>
  );
}
