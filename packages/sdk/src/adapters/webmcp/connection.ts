/**
 * The only file that names WebMCP's API. It reads and calls `document.modelContext` and never
 * writes to it. Where the browser has none, it loads the official polyfill, unmodified.
 */
import type { AgentConnection, Registration, UnavailableReason } from '../connection';

/** The part of the WebMCP draft this uses. */
interface ModelContext {
  registerTool(
    tool: {
      name: string;
      title?: string;
      description: string;
      inputSchema: object;
      outputSchema: object;
      annotations: {
        readOnlyHint: boolean;
        consequentialHint: boolean;
        untrustedContentHint: boolean;
      };
      execute(input: unknown, options?: { signal?: AbortSignal }): Promise<unknown>;
    },
    options: { signal: AbortSignal },
  ): Promise<unknown>;
  waitForToolsUntil?(ready: Promise<unknown>): void;
}

const context = () => (document as { modelContext?: ModelContext }).modelContext;

const reasons: Record<string, UnavailableReason> = {
  NotAllowedError: 'blocked_by_permissions_policy',
  InvalidStateError: 'tool_rejected',
  TypeError: 'invalid_schema',
};

/** The browser's own getter prints as native code; a polyfill's, whoever loaded it, does not. */
const isNative = () => {
  const getter = Object.getOwnPropertyDescriptor(Document.prototype, 'modelContext')?.get;
  return getter !== undefined && /\[native code\]/.test(Function.prototype.toString.call(getter));
};

const loadPolyfill = () => import('@w3c/webmcp-polyfill/auto');

export function createWebMcpConnection(polyfill: () => Promise<unknown> = loadPolyfill) {
  let loading: Promise<unknown> | undefined;

  const connection: AgentConnection = {
    async register(tool, handler, signal): Promise<Registration> {
      if (!globalThis.isSecureContext) return { ok: false, reason: 'insecure_context' };
      if (context() === undefined) {
        try {
          await (loading ??= polyfill());
        } catch (error) {
          return { ok: false, reason: 'polyfill_error', error };
        }
      }
      const modelContext = context();
      if (modelContext === undefined) return { ok: false, reason: 'polyfill_error' };
      try {
        signal.throwIfAborted();
        const registered = modelContext.registerTool(
          {
            name: tool.name,
            ...(tool.title !== undefined && { title: tool.title }),
            description: tool.description,
            inputSchema: tool.inputSchema,
            outputSchema: tool.outputSchema,
            annotations: {
              readOnlyHint: tool.readOnly,
              consequentialHint: tool.consequential,
              untrustedContentHint: tool.untrustedContent,
            },
            // Browsers before Chrome 153 pass no signal.
            execute: (input, options) =>
              handler(input, options?.signal ?? new AbortController().signal),
          },
          { signal },
        );
        // Agents that read the page meanwhile wait for the tool.
        modelContext.waitForToolsUntil?.(Promise.resolve(registered).catch(() => {}));
        await registered;
        return { ok: true, binding: isNative() ? 'native' : 'polyfill' };
      } catch (error) {
        const name = (error as { name?: string } | undefined)?.name ?? '';
        return { ok: false, reason: reasons[name] ?? 'connection_error', error };
      }
    },
  };
  return connection;
}
