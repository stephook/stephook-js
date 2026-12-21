/**
 * Watches the page's own requests for a journey's response goal. `fetch` and `XMLHttpRequest` are
 * wrapped only while a journey with such a goal is attached. Bodies are read here and stay here:
 * only whether the goal was met, and the fields named in `report`, go further. A reported field is a
 * single value, cut to 128 characters, and only from the site's own hosts: never a whole object.
 */
import type { ResponseGoal } from '@stephook/protocol';

export type GoalEvent =
  { type: 'goal.met'; report?: Record<string, unknown> } | { type: 'goal.failed' };

interface Watch {
  goal: ResponseGoal;
  found(event: GoalEvent): void;
  report(error: unknown): void;
}

const watches = new Set<Watch>();
let unwrap: (() => void) | undefined;

/** A field of a body, such as `quote.id`. */
const read = (body: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        typeof value === 'object' && value !== null && Object.hasOwn(value, key)
          ? (value as Record<string, unknown>)[key]
          : undefined,
      body,
    );

/** The goal's URL is compared by origin and path, and by query only when it has one. */
function isFor(goal: ResponseGoal, url: string, method: string): boolean {
  const wanted = new URL(goal.url, document.baseURI);
  const actual = new URL(url, document.baseURI);
  return (
    wanted.origin === actual.origin &&
    wanted.pathname === actual.pathname &&
    (wanted.search === '' || wanted.search === actual.search) &&
    (goal.method === undefined || goal.method === method.toUpperCase())
  );
}

/** The longest text one reported field carries, as the event format allows. */
const REPORT_TEXT = 128;

/** A field worth reporting: a string, cut short, a number, a boolean or null. Never an object. */
function scalar(value: unknown): string | number | boolean | null | undefined {
  if (typeof value === 'string') return value.slice(0, REPORT_TEXT);
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean' || value === null) return value;
  return undefined;
}

/** A response from the page's own host, or one under it, such as `api.` of the site. */
function isOwn(url: string): boolean {
  const { hostname } = new URL(url, document.baseURI);
  const own = location.hostname.replace(/^www\./, '');
  return hostname === location.hostname || hostname === own || hostname.endsWith(`.${own}`);
}

function judge(
  { status, match, report }: ResponseGoal,
  actual: number,
  body: unknown,
  url: string,
): GoalEvent {
  const ok = status === undefined ? actual >= 200 && actual < 300 : actual === status;
  if (!ok) return { type: 'goal.failed' };
  if (match) {
    const value = read(body, match.path);
    const met =
      match.equals !== undefined
        ? value === match.equals
        : (value !== undefined && value !== null) === (match.exists ?? true);
    if (!met) return { type: 'goal.failed' };
  }
  if (report === undefined || !isOwn(url)) return { type: 'goal.met' };
  const fields = report.slice(0, 8).map((path) => [path, scalar(read(body, path))] as const);
  return {
    type: 'goal.met',
    report: Object.fromEntries(fields.filter(([, value]) => value !== undefined)),
  };
}

/** Tells each journey whose goal this response is for. `body` is only called if one needs it. */
async function answered(url: string, method: string, status: number, body: () => unknown) {
  for (const watch of [...watches]) {
    try {
      const { goal } = watch;
      if (!isFor(goal, url, method)) continue;
      let content: unknown;
      if (goal.match || goal.report) {
        try {
          content = await body();
        } catch {
          // Not JSON, or cut short: no field of it exists.
        }
      }
      watch.found(judge(goal, status, content, url));
    } catch (error) {
      watch.report(error);
    }
  }
}

const needed = (url: string, method: string) =>
  [...watches].some(({ goal }) => {
    try {
      return isFor(goal, url, method);
    } catch {
      return false;
    }
  });

function wrap(): () => void {
  const { fetch } = window;
  const { open } = XMLHttpRequest.prototype;

  const wrappedFetch: typeof fetch = function (this: unknown, input, init) {
    const response = fetch.call(this as never, input, init);
    // On the side, so the page gets its own promise, untouched.
    response
      .then(
        (result) => {
          const request = input instanceof Request ? input : undefined;
          const url = request?.url ?? String(input);
          const method = init?.method ?? request?.method ?? 'GET';
          if (!needed(url, method)) return;
          let copy: Promise<unknown> | undefined;
          // Copied now: once the page has read the body it is too late.
          const spare = result.bodyUsed ? undefined : result.clone();
          void answered(url, method, result.status, () => (copy ??= spare?.json()));
        },
        () => {},
      )
      .catch(() => {});
    return response;
  };

  const wrappedOpen = function (this: XMLHttpRequest, ...args: Parameters<typeof open>) {
    const [method, url] = args;
    this.addEventListener(
      'load',
      () =>
        void answered(String(url), method, this.status, () =>
          this.responseType === 'json' ? this.response : JSON.parse(this.responseText),
        ),
      { once: true },
    );
    return open.apply(this, args);
  } as typeof open;

  window.fetch = wrappedFetch;
  XMLHttpRequest.prototype.open = wrappedOpen;
  return () => {
    // Another script may have wrapped ours since. Then ours stays, and passes everything on.
    if (window.fetch === wrappedFetch) window.fetch = fetch;
    if (XMLHttpRequest.prototype.open === wrappedOpen) XMLHttpRequest.prototype.open = open;
  };
}

/** Watches for the goal's response until the returned function is called. */
export function watchResponses(watch: Watch): () => void {
  watches.add(watch);
  unwrap ??= wrap();
  return () => {
    watches.delete(watch);
    if (watches.size > 0) return;
    unwrap?.();
    unwrap = undefined;
  };
}
