/** The other two sides of an adapter: an agent's connection, and an observer of a page in jsdom. */
import { compileJourney, type JourneyData, type StepState } from '@stephook/protocol';
import type { Run } from '../src/engine';
import type { AgentConnection, AgentTool, ToolHandler } from '../src/adapters/connection';
import type { CallResult } from '../src/perform/result';
import type { Observer, ObserverContext } from '../src/seams';

/** A connection whose tools the test calls as an agent would. */
export function fakeConnection() {
  const tools = new Map<string, { tool: AgentTool; handler: ToolHandler }>();
  const connection: AgentConnection = {
    async register(tool, handler, signal) {
      if (tools.has(tool.name)) return { ok: false, reason: 'tool_rejected' };
      tools.set(tool.name, { tool, handler });
      signal.addEventListener('abort', () => tools.delete(tool.name));
      return { ok: true, binding: 'native' };
    },
  };
  const call = (name: string, input: unknown, signal = new AbortController().signal) =>
    tools.get(name)!.handler(input, signal) as Promise<CallResult>;
  return { connection, tools, call };
}

const marked = (marker: string) =>
  document.querySelector<HTMLElement>(`[data-stephook="${marker}"]`);

/**
 * As much of an observer as an adapter needs: it starts a run at the first step's element, sends the
 * events after the page has settled, and answers for the adapter with nobody's help.
 */
export function pageObserver() {
  const detachers = new Map<string, () => void>();
  const log: string[] = [];
  let goal: (() => void) | undefined;

  const observer: Observer = {
    attach(journey: JourneyData, context: ObserverContext) {
      const { states, initial } = compileJourney(journey);
      let run: Run | undefined;
      const isActive = () => run?.snapshot().status === 'active';

      const look = () => {
        if (!run || !isActive()) return;
        const { value } = run.snapshot();
        const state = states[value] as StepState;
        const { kind, marker } = state;
        if (kind === 'waitFor' && marked(marker!)) run.send({ type: 'done', step: value });
        else if (kind === 'read' && marked(marker!)) {
          const value_ = marked(marker!)!.textContent;
          const caller = context.caller();
          run.send({ type: 'done', step: value, ...(caller && { value: value_ }) });
        } else if (kind === 'branch') {
          const markers = state.cases!.map((each) => each.marker).filter(marked);
          if (markers.length > 0) run.send({ type: 'seen', step: value, markers });
        }
      };

      const heard = (event: Event) => {
        const target = event.target as Element;
        const actor = context.actor();
        const isFor = (id: string) => {
          const { kind, marker } = states[id] as StepState;
          if (kind !== (event.type === 'click' ? 'click' : kind)) return false;
          if (event.type === 'change' && kind !== 'fill' && kind !== 'choose') return false;
          return marker !== undefined && marked(marker)?.contains(target) === true;
        };
        if (!isActive() && isFor(initial)) run = context.startRun();
        if (!run || !isActive()) return;
        // Passes over what was skipped, up to the step that the event is for.
        let { value } = run.snapshot();
        const skipped: string[] = [];
        while (!isFor(value)) {
          const state = states[value] as StepState;
          if (!state.optional && state.required !== false) return;
          skipped.push(value);
          value = (state.on!.done ?? state.on!.approve)!;
        }
        for (const id of skipped) {
          run.send({ type: (states[id] as StepState).on!.done ? 'done' : 'approve', step: id });
        }
        const step = value;
        log.push(`${actor ?? 'someone'} ${event.type} ${step}`);
        setTimeout(() => {
          const invalid = document.querySelector('[aria-invalid="true"]');
          const message =
            invalid && document.getElementById(invalid.getAttribute('aria-errormessage')!);
          run!.send(
            message && (invalid === target || event.type === 'click')
              ? {
                  type: 'error',
                  kind: 'rejected',
                  step,
                  message: message.textContent,
                  ...(actor && { actor }),
                }
              : { type: 'done', step, ...(actor && { actor }) },
          );
        }, 5);
      };

      goal = () => run?.send({ type: 'goal.met', report: { plan: 'standard' } });
      const timer = setInterval(look, 5);
      document.addEventListener('change', heard, true);
      document.addEventListener('click', heard, true);
      detachers.set(journey.id, () => {
        clearInterval(timer);
        document.removeEventListener('change', heard, true);
        document.removeEventListener('click', heard, true);
      });
    },
    detach(id) {
      detachers.get(id)?.();
      detachers.delete(id);
    },
  };
  return { observer, log, meetGoal: () => goal?.() };
}
