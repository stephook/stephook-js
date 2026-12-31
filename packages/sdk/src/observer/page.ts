import { KEY } from '../markers';

/** One set of listeners for every journey on the page. They watch and never stop an event. */

const EVENTS = ['input', 'change', 'click', 'focusout', 'cancel'] as const;
/** At most one look at the page in this many ms, however much it changes. */
const THROTTLE = 25;

export interface Watcher {
  /** Something happened to an element. Called before the page's own handlers. */
  input(event: Event, target: Element): void;
  /** The visitor leaves the page, which the browser may keep in its back-forward cache. */
  leave(): void;
  /** The page is back from that cache, as it was left. Others may have been open since. */
  back(): void;
}

export interface Page {
  add(watcher: Watcher): () => void;
  /**
   * Calls `look` soon after the page changes, until the returned function is called. It gets the
   * elements whose key was set or taken off since the last time.
   */
  onChange(look: (marked: ReadonlySet<Node>) => void): () => void;
}

export function createPage(): Page {
  const watchers = new Set<Watcher>();
  const looks = new Set<(marked: ReadonlySet<Node>) => void>();
  let marked = new Set<Node>();
  let pending: ReturnType<typeof setTimeout> | undefined;

  const mutations = new MutationObserver((records) => {
    for (const each of records) if (each.attributeName === KEY) marked.add(each.target);
    pending ??= setTimeout(() => {
      pending = undefined;
      const those = marked;
      marked = new Set();
      for (const look of [...looks]) look(those);
    }, THROTTLE);
  });

  const onEvent = (event: Event) => {
    // Inside an open shadow root the window only sees the host.
    const target = event.composedPath()[0] ?? event.target;
    if (target instanceof Element) for (const each of [...watchers]) each.input(event, target);
  };
  const onLeave = () => {
    for (const each of [...watchers]) each.leave();
  };
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted) for (const each of [...watchers]) each.back();
  };

  return {
    add(watcher) {
      if (watchers.size === 0) {
        for (const type of EVENTS)
          window.addEventListener(type, onEvent, { capture: true, passive: true });
        window.addEventListener('pagehide', onLeave);
        window.addEventListener('pageshow', onShow);
      }
      watchers.add(watcher);
      return () => {
        if (!watchers.delete(watcher) || watchers.size > 0) return;
        for (const type of EVENTS) window.removeEventListener(type, onEvent, { capture: true });
        window.removeEventListener('pagehide', onLeave);
        window.removeEventListener('pageshow', onShow);
      };
    },
    onChange(look) {
      if (looks.size === 0) {
        mutations.observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      }
      looks.add(look);
      return () => {
        looks.delete(look);
        if (looks.size === 0) mutations.disconnect();
      };
    },
  };
}
