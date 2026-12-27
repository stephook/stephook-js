/**
 * What runs inside the page. Every function here is serialised by Playwright and runs in the
 * browser, so none may use anything from outside itself.
 */

/** One event as the page heard it, without what cannot cross to the test (an error object). */
export interface HeardEvent {
  type: string;
  journeyId?: string;
  stepId?: string;
  stepKind?: string;
  from?: string;
  to?: string;
  cause?: string;
  offPath?: boolean;
  path?: string;
  goal?: string;
  status?: string;
  answer?: string;
  errorKind?: string;
  marker?: string;
  value?: string;
  problem?: string;
  found?: string;
  reason?: string;
  missing?: string[];
  invalid?: string[];
  ignored?: string[];
  unknown?: number;
  [field: string]: unknown;
}

/** What the test keeps on the page. */
export interface PageState {
  events: HeardEvent[];
  result?: unknown;
  /** Stops the call in progress. */
  stop?: AbortController;
}

interface Known {
  sdk: WeakSet<object>;
  ids: Set<string>;
  pending: unknown[];
}

/**
 * Listens to the SDK on `window.stephook`, now or as soon as the page sets it, and keeps every
 * event. It is on before the page calls `init`, so nothing from the start of a page is missed.
 * Only listens: it never calls anything that acts on the page.
 */
export function listen(journeys?: readonly unknown[]): void {
  const w = window as unknown as {
    __stephookTest?: PageState;
    stephook?: {
      on(type: 'event', handler: (event: Record<string, unknown>) => void): void;
    };
  };
  const state = (w.__stephookTest ??= { events: [] });
  // What an earlier call already listened to and registered: a second call adds only what is new.
  const known = ((state as { known?: Known }).known ??= {
    sdk: new WeakSet(),
    ids: new Set(),
    pending: [],
  });
  known.pending.push(...(journeys ?? []));
  const attach = (sdk: unknown) => {
    const handle = sdk as NonNullable<typeof w.stephook> | undefined;
    if (!handle || typeof handle.on !== 'function') return;
    if (!known.sdk.has(handle)) {
      known.sdk.add(handle);
      handle.on('event', ({ error: _error, ...event }) => {
        state.events.push(event as never);
      });
    }
    // The page's local data, as the SDK takes it: before or after `init`.
    for (const journey of known.pending) {
      const id = (journey as { id: string }).id;
      if (known.ids.has(id)) continue;
      known.ids.add(id);
      (handle as unknown as Record<symbol, ((journey: unknown) => void) | undefined>)[
        Symbol.for('stephook.register')
      ]?.(journey);
    }
  };
  // An SDK from npm, made before a helper marked the page, is only under its registry symbol.
  const registered = (w as unknown as Record<symbol, typeof w.stephook>)[Symbol.for('stephook')];
  if (registered) w.stephook ??= registered;
  attach(w.stephook);
  const found = Object.getOwnPropertyDescriptor(w, 'stephook');
  // Already a plain value, or already watched: nothing more to wait for.
  if (found && !found.set && found.value !== undefined) return;
  if (found?.get && found.set) return;
  let value = w.stephook;
  Object.defineProperty(w, 'stephook', {
    configurable: true,
    enumerable: true,
    get: () => value,
    set: (next) => {
      value = next;
      attach(next);
    },
  });
}
