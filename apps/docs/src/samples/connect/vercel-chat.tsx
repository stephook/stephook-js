'use client';

import { useChat } from '@ai-sdk/react';
import { stephook } from '@stephook/sdk/browser';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from 'ai/ui';

const transport = new DefaultChatTransport({
  api: '/api/chat',
  // Runs for each request: a call can lead to another page, which has other tools.
  body: async () => ({
    tools: (await stephook.tools()).map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    })),
  }),
});

export function Chat() {
  const { messages, sendMessage, addToolOutput } = useChat({
    transport,
    // Once the page has run the calls, the model gets the results.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    async onToolCall({ toolCall }) {
      const tool = (await stephook.tools()).find(({ name }) => name === toolCall.toolName);
      const output = tool
        ? await tool.call(toolCall.input as Record<string, unknown>)
        : { status: 'not_run' };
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
