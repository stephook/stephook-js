/**
 * Offers journeys to agents over one connection, as one tool each, and answers their calls. A tool
 * is there only while a call of it can do something: on the page its journey starts on, and for as
 * long as a run of it goes on, wherever that leads.
 */
import type { Adapter } from '@stephook/protocol';
import type { RunView } from '../engine';
import type { AgentAdapter } from '../seams';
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
      const tool = createTool(journey, context, name);

      /** The calls that have not been answered. */
      let calls = 0;
      let followed: RunView | undefined;

      const isUseful = () => calls > 0 || tool.isUseful();

      const handle = async (input: unknown, cancelled: AbortSignal) => {
        calls++;
        try {
          return await tool.call(input, AbortSignal.any([cancelled, detached.signal]));
        } finally {
          calls--;
          // In a task of its own, so the agent has its answer before the tool can go.
          setTimeout(() => void offer());
        }
      };

      let offered = '';
      /** What the last `connection` event said, so coming back to a page says nothing new. */
      let told = '';
      let registration = new AbortController();
      /**
       * Offers the tool where it is useful and takes it away where it is not. Offers it again when
       * settings change what agents read.
       */
      const offer = async () => {
        if (detached.signal.aborted) return;
        const run = context.run();
        if (run !== undefined && run !== followed) {
          followed = run;
          run.subscribe(({ status }) => {
            if (status !== 'active') void offer();
          });
        }
        if (!isUseful()) {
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
        const result = await connection.register(described, handle, signal);
        if (signal.aborted) return;
        const outcome = `${result.ok || result.reason} ${next}`;
        if (outcome === told) return;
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
      const stops = [
        context.subscribe(() => void offer()),
        ...(journey.start === undefined ? [] : [onRoute(() => void offer())]),
      ];
      detachers.set(journey.id, () => {
        for (const stop of stops) stop();
        registration.abort();
        detached.abort();
      });
      void offer();
    },
    detach(journeyId) {
      detachers.get(journeyId)?.();
      detachers.delete(journeyId);
    },
  };
  return adapter;
}
