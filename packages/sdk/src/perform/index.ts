/**
 * The code that performs a journey: its own chunk, loaded the first time one is performed. It
 * names no protocol: an adapter such as WebMCP and the site's own code both call this.
 */
import { collectArgs, compileJourney, type JourneyData } from '@stephook/protocol';
import type { Performer } from '../seams';
import { defaultLimits, notRun, performCall, type Call, type Limits, type Memory } from './call';

export function createPerformer(limits: Limits = defaultLimits): Performer {
  /** Per journey: what never changes, what calls have put on the page, and whether one is running. */
  const journeys = new WeakMap<
    JourneyData,
    Pick<Call, 'machine' | 'schema' | 'memory'> & { busy: boolean }
  >();
  return {
    async perform({ journey, ...request }, input) {
      let known = journeys.get(journey);
      if (known === undefined) {
        const memory: Memory = { values: {}, told: new Map(), filled: new Map(), typed: new Map() };
        known = {
          machine: compileJourney(journey),
          schema: collectArgs(journey),
          memory,
          busy: false,
        };
        journeys.set(journey, known);
      }
      if (request.signal.aborted) return notRun('cancelled', 'The call was stopped.');
      if (known.busy) return notRun('busy', 'This task is already running. Wait for that call.');
      known.busy = true;
      try {
        const { machine, schema, memory } = known;
        return await performCall({ journey, machine, schema, memory, limits, ...request }, input);
      } finally {
        known.busy = false;
      }
    },
  };
}

export const performer = createPerformer();
