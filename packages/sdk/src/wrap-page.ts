/**
 * `stephook.wrap` on a page. The words are in the site's public bundle, as a journey's are: whatever
 * a page can read, anyone can. What a server's tools say never gets here.
 */
import { TOOLS_WRAPPED_MAX, WRAPPED_TOOLS_MAX, type ToolWords } from '@stephook/protocol';
import type { Inside } from './seams';
import { createWrap, type WrapHost } from './wrap';

/** The longest a new tool waits for the others, before StepHook is told their names. */
const GATHER = 1_000;
const NONE: readonly ToolWords[] = [];

export function createPageWrap(
  { bus, layers, client, watchers, trace }: Inside,
  answer?: WrapHost['answer'],
) {
  /** The names wrapped so far, and those StepHook need not be told of any more. */
  const names = new Set<string>();
  const told = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let from = NONE;
  let words = new Map<string, string>();

  const published = () => {
    const bundle = layers.bundle();
    // A stopped site says nothing of its own, so each tool is as it is in the code.
    const tools =
      (bundle && !bundle.killed.site && !layers.halted() ? bundle.tools : undefined) ?? NONE;
    if (tools !== from) {
      from = tools;
      words = new Map(tools.map(({ name, description }) => [name, description]));
    }
    return words;
  };

  /** Tells StepHook the tools it has no words for, so that a person can add them there. */
  const tell = () => {
    timer = undefined;
    const has = published();
    const fresh = [...names].filter((name) => !told.has(name) && !has.has(name));
    for (const name of names) told.add(name);
    fresh.length = Math.min(fresh.length, WRAPPED_TOOLS_MAX);
    while (fresh.length > 0) {
      bus.emit({ type: 'tools_wrapped', tools: fresh.splice(0, TOOLS_WRAPPED_MAX) });
    }
  };

  /** Soon, and not now: a page wraps its tools one after the other. Not before the words are there. */
  const tellSoon = () => {
    if (
      timer === undefined &&
      (client()?.source ?? 'defaults') !== 'defaults' &&
      names.size > told.size
    ) {
      timer = setTimeout(tell, GATHER);
    }
  };
  watchers.add(tellSoon);

  return createWrap({
    answer,
    warn: (message) => console.warn(`[stephook] ${message}`),
    words: (name) => published().get(name),
    wrapped(name) {
      names.add(name);
      tellSoon();
    },
    began(name) {
      const of = trace()();
      return (status, ms) =>
        bus.emit({
          type: 'tool_ran',
          kind: 'wrapped',
          channel: 'bot',
          toolName: name,
          status,
          ms,
          ...of,
        });
    },
  });
}
