/**
 * Offers one tool over a connection, and the one that says how a call of it is going, each while a
 * call of it can do something on this page.
 */
import type { JourneyTool, JourneyTools } from '../seams';
import type { AgentConnection, Registration } from './connection';

interface Offering {
  connection: AgentConnection;
  tools: JourneyTools;
  /** Aborts when the tool is gone. */
  ended: AbortSignal;
  /** A call was answered, so a tool may be useful now that wasn't, or the other way around. */
  answered: () => void;
  /** What came of offering the tool, whenever that is news. */
  told?: (result: Registration) => void;
}

/** What this returns looks at both again: it offers a tool, takes it away or changes its words. */
export function createOffers({ connection, tools, ended, answered, told }: Offering): () => void {
  /** The calls that have not been answered. */
  let calls = 0;

  const offerer = (tool: JourneyTool, isStatus: boolean) => {
    const handle = async (input: unknown, cancelled: AbortSignal) => {
      calls++;
      try {
        return await tool.call(input, AbortSignal.any([cancelled, ended]));
      } finally {
        calls--;
        // In a task of its own, so the agent has its answer before the tool can go.
        setTimeout(answered);
      }
    };

    let offered = '';
    /** What was last told, so coming back to a page says nothing new. */
    let last = '';
    let registration = new AbortController();
    return async () => {
      // An agent that is waiting for an answer holds the tools as they are.
      if (calls > 0 && (offered || isStatus)) return;
      if (!tool.isUseful()) {
        offered = '';
        registration.abort();
        return;
      }
      const described = tool.describe();
      const next = JSON.stringify(described);
      if (next === offered) return;
      offered = next;
      registration.abort();
      registration = new AbortController();
      const { signal } = registration;
      ended.addEventListener('abort', () => registration.abort(), { signal });
      const result = await connection.register(described, handle, signal);
      // Settings change what a tool says, and so does a run: only the first is news.
      const outcome = `${result.ok || result.reason} ${described.name} ${described.description}`;
      if (signal.aborted || isStatus || outcome === last) return;
      last = outcome;
      told?.(result);
    };
  };

  const offers = [offerer(tools.tool, false), offerer(tools.status, true)];
  return () => {
    if (ended.aborted) return;
    for (const each of offers) void each();
  };
}
