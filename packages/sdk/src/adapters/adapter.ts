/**
 * Offers journeys to agents over one connection, as one tool each and one that says how a call of it
 * is going, and answers their calls. A tool is there only while a call of it can do something: on the page its journey starts on, and for as
 * long as a run of it goes on, wherever that leads.
 */
import type { Adapter } from '@stephook/protocol';
import type { RunView } from '../engine';
import type { AgentAdapter } from '../seams';
import type { AgentConnection } from './connection';
import { createOffers } from './offer';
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
      let followed: RunView | undefined;

      const offers = createOffers({
        connection,
        tools: createTool(journey, context, name),
        ended: detached.signal,
        answered: () => offer(),
        told: (result) =>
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
          ),
      });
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
        offers();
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
