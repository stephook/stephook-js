import {
  AssistantRuntimeProvider,
  AuiConfig,
  Tools,
  type AssistantRuntime,
  type Toolkit,
} from '@assistant-ui/react';
import { AssistantChatTransport, useChatRuntime } from '@assistant-ui/react-ai-sdk';
import { lastAssistantMessageIsCompleteWithToolCalls } from 'ai';
import { createRoot } from 'react-dom/client';
import { z } from 'zod';
import { CODE, NAME, question, until, type Library } from './library';

export const start: Library = async (work, wrap) => {
  const toolkit: Toolkit = wrap({
    [NAME]: {
      type: 'frontend' as const,
      description: CODE,
      parameters: z.object({ id: z.string() }),
      execute: work,
      render: () => null,
    },
  });
  let runtime: AssistantRuntime | undefined;
  const Chat = () => {
    const its = useChatRuntime({
      transport: new AssistantChatTransport({ api: '/api/ui-messages' }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    });
    runtime = its;
    return (
      <AssistantRuntimeProvider runtime={its} config={AuiConfig({ tools: Tools({ toolkit }) })}>
        <span />
      </AssistantRuntimeProvider>
    );
  };
  createRoot(document.body.appendChild(document.createElement('div'))).render(<Chat />);
  await until(() => runtime?.thread.getModelContext().tools?.[NAME]);
  return async () => {
    const before = runtime!.thread.getState().messages.length;
    runtime!.thread.append(question);
    await until(() => {
      const { messages, isRunning } = runtime!.thread.getState();
      const last = messages.at(-1);
      return (
        messages.length > before &&
        !isRunning &&
        last?.content.some((part) => part.type === 'text' && part.text === 'ok')
      );
    });
  };
};
