/**
 * The link adapter: its own chunk, loaded only when a journey is offered by link. It performs the
 * journey with the link's values, as far as the first confirmation and never past it: the user
 * reviews the page and presses the site's own button.
 */
import { walkSteps, type JourneyData } from '@stephook/protocol';
import { isAt } from '../path';
import type { LinkLeft } from '../perform/args';
import type { AgentAdapter, AdapterContext } from '../seams';

/** The intents that change nothing. A journey with one may run to its end from a link. */
export const READ_ONLY = /^(search|view|check)\./;

/** The longest name an agent can give itself in a link. */
const NAME_LENGTH = 64;

/** What a link left for the user, by argument name. Never a value, and never the link. */
const fill = ({ missing, invalid, sensitive, unknown }: LinkLeft, runId?: string) => ({
  type: 'partial_fill',
  ...(runId !== undefined && { runId }),
  missing,
  invalid,
  ignored: sensitive,
  unknown,
});

export function createLinkAdapter(): AgentAdapter {
  const attached = new Map<
    string,
    { journey: JourneyData; context: AdapterContext; detached: AbortController }
  >();

  const adapter: AgentAdapter = {
    name: 'url',
    attach(journey, context) {
      adapter.detach(journey.id);
      attached.set(journey.id, { journey, context, detached: new AbortController() });
    },
    detach(id) {
      attached.get(id)?.detached.abort();
      attached.delete(id);
    },
    open(id, { args, via, resumed }) {
      const entry = attached.get(id);
      if (entry === undefined) return;
      const { journey, context, detached } = entry;
      const ignore = (reason: string) => context.emit({ type: 'link_ignored', reason });
      if (!resumed) {
        const { start, intent, steps } = journey;
        if (start === undefined || !isAt(start)) return ignore('wrong_page');
        // A link never submits. Validation says so first; this holds for a journey it never saw.
        const confirms = [...walkSteps(steps)].some((step) => step.confirm !== undefined);
        if (!confirms && !READ_ONLY.test(intent)) return ignore('no_confirm');
      }

      const from = Date.now();
      const declared = via?.slice(0, NAME_LENGTH);
      let isFirst = !resumed;
      void context
        .perform(args, detached.signal, {
          left(report, runId) {
            if (isFirst) {
              // Told for every link, also one that left nothing out: it is what the others are
              // counted against.
              context.emit({
                ...fill(report, runId),
                ...(declared !== undefined && { via: declared }),
              });
            } else if (report.sensitive.length + report.invalid.length > 0) {
              // Found out at the field: it takes a secret, or the page lists no item with the id.
              context.emit(fill({ ...report, missing: [], unknown: 0 }, runId));
            }
            isFirst = false;
          },
        })
        .then((result) => {
          // Never the message: it can be the site's own, with what the user typed in it.
          const { kind, step } = result.error ?? {};
          const { runId } = result;
          context.emit({
            type: 'link_performed',
            ...(runId !== undefined && { runId }),
            status: result.status,
            ...(result.goal !== undefined && { goal: result.goal }),
            ms: Date.now() - from,
            ...(kind !== undefined && { errorKind: kind }),
            ...(step !== undefined && { stepId: step }),
          });
        });
    },
  };
  return adapter;
}

export const adapter = createLinkAdapter();
