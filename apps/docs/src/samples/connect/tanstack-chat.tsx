'use client';

import { stephook } from '@stephook/sdk/browser';
import { toolDefinition, type AnyClientTool, type JSONSchema } from '@tanstack/ai';
import { fetchServerSentEvents, useChat } from '@tanstack/ai-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';

const connection = fetchServerSentEvents('/api/chat');

export function Chat() {
  const [tools, setTools] = useState<AnyClientTool[]>([]);
  const [threadId] = useState(() => crypto.randomUUID());
  const { messages, sendMessage } = useChat({ connection, threadId, tools });

  async function readTools() {
    const next = (await stephook.tools()).map((tool) =>
      toolDefinition({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema as JSONSchema,
      }).client(async (args) => {
        const result = await tool.call(args as Record<string, unknown>);
        // The call can have led to another page, which has other tools.
        await readTools();
        return result;
      }),
    );
    // At once, so that the next request already has them.
    flushSync(() => setTools(next));
  }

  async function send(form: FormData) {
    await readTools();
    await sendMessage(String(form.get('message')));
  }

  return (
    <form action={(form: FormData) => void send(form)}>
      {messages.map(({ id, role, parts }) => (
        <p key={id}>
          {role}: {parts.map((part) => (part.type === 'text' ? part.content : ''))}
        </p>
      ))}
      <input name="message" aria-label="Message" />
      <button>Send</button>
    </form>
  );
}
