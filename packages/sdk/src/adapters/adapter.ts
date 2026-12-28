/**
 * Offers journeys to agents over one connection, as one tool each and one that says how a call of it
 * is going, and answers their calls. A tool is there only while a call of it can do something: on the page its journey starts on, and for as
 * long as a run of it goes on, wherever that leads.
 */
import type { Adapter } from '@stephook/protocol';
import type { RunView } from '../engine';
import type { AgentAdapter, JourneyTool } from '../seams';
import type { AgentConnection } from './connection';
import { onRoute } from './route';
import { createTool } from './tool';

export function createAdapter(name: Adapter, connection: AgentConnection): AgentAdapter {
  const detachers = new Map<string, () => void>();

  const adapter: AgentAdapter = {
    name,
    attach(journey, context) {
      adapter.detach(journey.id);
      const detached = new AbortController();
      const { toolName } = context;
      /** The calls that have not been answered. */
      let calls = 0;
      let followed: RunView | undefined;

      /** Offers one tool. What this returns looks again whether it is useful here. */
      const offerer = (tool: JourneyTool, isStatus: boolean) => {
        const handle = async (input: unknown, cancelled: AbortSignal) => {
          calls++;
          try {
            return await tool.call(input, AbortSignal.any([cancelled, detached.signal]));
          } finally {
            calls--;
            // In a task of its own, so the agent has its answer before the tool can go.
            setTimeout(offer);
          }
        };

        let offered = '';
        /** What the last `connection` event said, so coming back to a page says nothing new. */
        let told = '';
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
          detached.signal.addEventListener('abort', () => registration.abort(), { signal });
          const result = await connection.register(described, handle, signal);
          // Settings change what a tool says, and so does a run: only the first is news.
          const { name: tells, description } = described;
          const outcome = `${result.ok || result.reason} ${tells} ${description}`;
          if (signal.aborted || isStatus || outcome === told) return;
          told = outcome;
          context.emit(
            result.ok
              ? {
                  type: 'connection',
                  toolName,
                  protocol: name,
                  ok: true,
                  binding: result.binding,
                }
              : {
                  type: 'connection',
                  toolName,
                  protocol: name,
                  ok: false,
                  reason: result.reason,
                  ...(result.error !== undefined && { error: result.error }),
                },
          );
        };
      };
      const { tool, status } = createTool(journey, context, name);
      const offers = [offerer(tool, false), offerer(status, true)];
      /**
       * Offers each tool where it is useful and takes it away where it is not. Offers it again when
       * settings, or a run that waits for the user, change what agents read.
       */
      const offer = () => {
        if (detached.signal.aborted) return;
        const run = context.run();
        if (run !== undefined && run !== followed) {
          followed = run;
          run.subscribe(({ status }) => {
            if (status !== 'active') offer();
          });
        }
        for (const each of offers) void each();
      };
      const stops = [
        context.subscribe(offer),
        ...(journey.start === undefined ? [] : [onRoute(offer)]),
      ];
      detachers.set(journey.id, () => {
        for (const stop of stops) stop();
        detached.abort();
      });
      offer();
    },
    detach(journeyId) {
      detachers.get(journeyId)?.();
      detachers.delete(journeyId);
    },
  };
  return adapter;
}
