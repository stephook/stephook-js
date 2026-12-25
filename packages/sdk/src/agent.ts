import type { AgentClass, AgentSignal } from '@stephook/protocol';
import type { EventInput } from './events';

/** Who the SDK takes the visitor to be, and why. */
export interface Recognition {
  agent: AgentClass;
  /** The agent's own name for itself, from its user agent. */
  name?: string;
  /** The signals that have fired in this visit. */
  signals: AgentSignal[];
}

/** What an event says about the visitor. */
export interface VisitorFields {
  agent?: AgentClass | undefined;
  agentName?: string | undefined;
  /** On `run_ended` only: what the class was told from, to tune it against. */
  agentSignals?: AgentSignal[];
}

export interface Recognizer {
  read(): Recognition;
  /**
   * The fields for an event. It also hears the event: a call to a tool over WebMCP is an agent's.
   * Never throws.
   */
  stamp(event: EventInput): VisitorFields;
  /** Records a signal the SDK saw itself, such as a call to a journey's tool. */
  note(signal: AgentSignal): void;
  /** Called when the visitor's class changes. */
  subscribe(listener: () => void): () => void;
}

/**
 * User-agent tokens with which agents say they act for a person. A token is the agent's own word:
 * it is a declaration, never proof, and the list goes stale. A match names the agent by its token.
 */
const DECLARED = /ChatGPT-User|ChatGPT Agent|Claude-User|Perplexity-User|MistralAI-User|Manus/;

/** Globals that automation drivers leave on a page. */
const AUTOMATION =
  /^(cdc_|__playwright|__pw|__selenium|__webdriver|_phantom|callPhantom|domAutomation)/;

/** Exact, declared or a flag of automation: one is enough. */
const STRONG: readonly AgentSignal[] = [
  'webmcp_call',
  'agent_user_agent',
  'webdriver',
  'automation_globals',
  'headless_user_agent',
];

/** The kinds of field that are filled by typing. */
const TEXT = /^(text|email|tel|url|search|number|password)$/;

/** People rarely leave less than this between keys. */
const MACHINE_GAP = 20;

/**
 * Tells agents from people with cooperative signals only: what the browser says about itself, and
 * how input arrives. It reads and counts, never traps, blocks or changes the page, and never keeps
 * what was typed. Behaviour only counts in pairs, because keyboard and screen-reader users, and
 * autofill, each trip one of them. What the SDK does itself while `isActing`, such as filling in a
 * link's values, says nothing about the visitor.
 */
export function createRecognizer(isActing: () => boolean = () => false): Recognizer {
  const fired = new Set<AgentSignal>();
  const listeners = new Set<() => void>();
  const { userAgent } = navigator;
  const name = DECLARED.exec(userAgent)?.[0];
  let last: AgentClass | undefined;

  const classify = (): AgentClass => {
    if (fired.has('webmcp_call') || fired.has('agent_user_agent')) return 'declared';
    if (STRONG.some((signal) => fired.has(signal))) return 'likely_agent';
    return fired.size >= 2 ? 'likely_agent' : 'human';
  };
  const note = (signal: AgentSignal) => {
    if (fired.has(signal)) return;
    fired.add(signal);
    const now = classify();
    if (now === last) return;
    last = now;
    for (const listener of [...listeners]) listener();
  };

  if (name) note('agent_user_agent');
  if (navigator.webdriver) note('webdriver');
  if (Object.keys(window).some((key) => AUTOMATION.test(key))) note('automation_globals');
  if (/Headless/.test(userAgent)) note('headless_user_agent');
  last = classify();

  let moved = false;
  let lastKey = 0;
  const gaps: number[] = [];
  const typed = new WeakSet<EventTarget>();
  const watch = (type: string, handle: (event: Event) => void) =>
    addEventListener(
      type,
      (event) => {
        if (isActing()) return;
        if (!event.isTrusted) note('untrusted_events');
        handle(event);
      },
      { capture: true, passive: true },
    );
  // A tap on a touch screen moves no pointer, but presses it.
  watch('pointermove', () => (moved = true));
  watch('pointerdown', () => (moved = true));
  // A click with no count came from a key or assistive technology, which is how many people click.
  watch('click', (event) => {
    if (!moved && (event as MouseEvent).detail > 0) note('no_pointer_movement');
  });
  watch('keydown', (event) => {
    if (event.target) typed.add(event.target);
    // The browser's autofill sends a `keydown` with no key.
    if ((event as KeyboardEvent).key?.length !== 1) return;
    const at = event.timeStamp;
    if (lastKey) gaps.push(at - lastKey);
    lastKey = at;
    if (gaps.length >= 3 && [...gaps].sort((a, b) => a - b)[gaps.length >> 1]! < MACHINE_GAP) {
      note('machine_typing');
    }
  });
  watch('paste', (event) => event.target && typed.add(event.target));
  // A text field that changed with no key pressed and nothing pasted in it. A box, a list or a
  // date changes with a click.
  watch('input', ({ target }) => {
    const text =
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && TEXT.test(target.type));
    if (text && !typed.has(target)) note('instant_fill');
  });

  const read = (): Recognition => ({
    agent: classify(),
    ...(name && { name }),
    signals: [...fired],
  });

  return {
    read,
    stamp(event) {
      try {
        // Only an agent calls a tool. A link can be opened by anyone.
        if (event.type === 'tool_call' && event.channel === 'webmcp') note('webmcp_call');
        const seen = read();
        return {
          agent: seen.agent,
          agentName: seen.name,
          ...(event.type === 'run_ended' && { agentSignals: seen.signals }),
        };
      } catch {
        return {};
      }
    },
    note,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
