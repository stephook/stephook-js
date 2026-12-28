/**
 * How a tool reaches agents, whatever the protocol. Everything that names a protocol's API stays in
 * an implementation of this, such as `webmcp/connection.ts`.
 */

export interface AgentTool {
  name: string;
  /** A short name for people. */
  title?: string;
  description: string;
  /** JSON Schema. */
  inputSchema: object;
  outputSchema: object;
  /** The journey has a step where the user confirms. */
  consequential: boolean;
  /** A call changes nothing. */
  readOnly: boolean;
  /** The result carries text from the page. */
  untrustedContent: boolean;
}

/** Does what the tool says. It answers with a result for every failure, and never throws. */
export type ToolHandler = (input: unknown, signal: AbortSignal) => Promise<object>;

export type Registration =
  /** `binding` says what answers: the browser itself (`native`) or a `polyfill`. */
  | { ok: true; binding: 'native' | 'polyfill' }
  | { ok: false; reason: UnavailableReason; error?: unknown };

/**
 * Why agents are not offered a tool. Events keep these: never rename one.
 *
 * - `insecure_context`: the page is not served over HTTPS.
 * - `blocked_by_permissions_policy`: the site's Permissions Policy turns tools off.
 * - `polyfill_error`: the browser has no WebMCP and the polyfill did not load.
 * - `tool_rejected`: the name or description was refused, such as a name the page already uses.
 * - `invalid_schema`: the input or output schema was refused.
 * - `connection_error`: anything else.
 */
export type UnavailableReason =
  | 'insecure_context'
  | 'blocked_by_permissions_policy'
  | 'polyfill_error'
  | 'tool_rejected'
  | 'invalid_schema'
  | 'connection_error';

export interface AgentConnection {
  /** Offers a tool to agents until `signal` aborts. Never rejects. */
  register(tool: AgentTool, handler: ToolHandler, signal: AbortSignal): Promise<Registration>;
}
