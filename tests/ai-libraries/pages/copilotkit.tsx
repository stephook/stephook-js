import {
  CopilotKitProvider,
  HttpAgent,
  useCopilotKit,
  useFrontendTool,
} from '@copilotkit/react-core/v2';
import { createRoot } from 'react-dom/client';
import { z } from 'zod';
import { CODE, NAME, question, until, type Library } from './library';

export const start: Library = async (work, wrap) => {
  const track = wrap({
    name: NAME,
    description: CODE,
    parameters: z.object({ id: z.string() }),
    handler: work,
  });
  const agent = new HttpAgent({ url: '/api/ag-ui' });
  let core: ReturnType<typeof useCopilotKit>['copilotkit'] | undefined;
  const Chat = () => {
    useFrontendTool(track);
    core = useCopilotKit().copilotkit;
    return null;
  };
  createRoot(document.body.appendChild(document.createElement('div'))).render(
    <CopilotKitProvider selfManagedAgents={{ default: agent }}>
      <Chat />
    </CopilotKitProvider>,
  );
  await until(() => core?.getTool({ toolName: NAME }));
  return async () => {
    const its = core!.getAgent('default')!;
    its.addMessage({ id: crypto.randomUUID(), role: 'user', content: question });
    await core!.runAgent({ agent: its });
  };
};
