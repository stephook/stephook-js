/** One call to the company's own service: what is sent, and what of the answer a model may read. */
import {
  API_ROWS_MAX,
  fieldTree,
  isField,
  onlyReads,
  placeKeys,
  type ApiErrorKind,
  type ApiTool,
  type ApiToolStatus,
  type ApiToolValue,
  type FieldTree,
} from '@stephook/protocol';
import type { Api, ApiAnswer, ApiOptions, ApiRequest } from './options';

/** How long the service may take. */
const PATIENCE = 30_000;
/** The longest text of one field a model gets. */
const TEXT_MAX = 1_000;
/** The most fields a model gets in all: lists can be in lists. */
const FIELDS_MAX = 500;

export interface Ending {
  status: ApiToolStatus;
  kind?: ApiErrorKind;
  results?: Record<string, unknown>;
  /** A list had more than a model gets. */
  isCut?: boolean;
  ms: number;
}

const ended = (status: ApiToolStatus, kind?: ApiErrorKind, ms = 0): Ending => ({
  status,
  ms,
  ...(kind && { kind }),
});

/** A value, where it goes and what it is called. */
export interface Sent {
  to: string;
  label: string;
  value: string | number | boolean;
}

/** The service a tool's call goes to, if the page allows that call. */
export function allowed(apis: ApiOptions['apis'], tool: ApiTool) {
  const own = <T>(of: Record<string, T> | undefined, key: string) =>
    of && Object.hasOwn(of, key) ? of[key] : undefined;
  const api = own(apis, tool.api);
  const given = own(api?.calls, tool.call);
  if (!api || !given) return undefined;
  const { who, reads } = typeof given === 'string' ? { who: given, reads: undefined } : given;
  return {
    api,
    // Anything but the one word for everybody needs a user: a typo must not open a call.
    isForAnyone: who === 'anyone',
    changes: !(reads ?? onlyReads(tool.call)),
  };
}

export const labelOf = ({ label, arg, variable, to }: ApiToolValue) =>
  label ?? (arg ?? variable ?? String(placeKeys(to).at(-1))).replaceAll('_', ' ');

/** A form's fields. `item: { sku }` is `item[sku]`, as most servers read it. */
function pairs(value: unknown, name = ''): [string, string][] {
  if (typeof value !== 'object' || value === null) return [[name, String(value)]];
  return Object.entries(value).flatMap(([key, each]) =>
    pairs(each, name === '' ? key : `${name}[${key}]`),
  );
}

/** With no prototype, so that no published name can reach the page's own objects. */
const bare = () => Object.create(null) as Record<string | number, unknown>;

/** Puts a value at its place in the body. */
function put(body: Record<string | number, unknown>, place: string, value: unknown) {
  const keys = placeKeys(place);
  let at = body;
  keys.forEach((key, index) => {
    const next = keys[index + 1];
    if (next === undefined) at[key] = value;
    else {
      if (!Object.hasOwn(at, key)) at[key] = typeof next === 'number' ? [] : bare();
      at = at[key] as typeof at;
    }
  });
}

/** The request, or nothing when a value can't be part of the address. */
function requestOf(tool: ApiTool, api: Api, sent: readonly Sent[]): ApiRequest | undefined {
  const [method, path] = tool.call.split(' ') as [string, string];
  const inPath = new Map<string, string>();
  const query = new URLSearchParams();
  const body = bare();
  for (const { to, value } of sent) {
    const dot = to.indexOf('.');
    const name = to.slice(dot + 1);
    if (to.startsWith('path.')) inPath.set(name, String(value));
    else if (to.startsWith('query.')) query.append(name, String(value));
    else put(body, name, value);
  }
  let isSafe = true;
  const filled = path.replace(/:(\w+)/g, (_, name: string) => {
    const value = inPath.get(name) ?? '';
    // A browser reads these as a step up, which would make it another call.
    if (/^\.{0,2}$/.test(value)) isSafe = false;
    return encodeURIComponent(value);
  });
  if (!isSafe) return undefined;
  const url = new URL(api.url.replace(/\/$/, '') + filled, location.href);
  for (const [name, value] of query) url.searchParams.append(name, value);
  const request: ApiRequest = { url: url.href, method, headers: {} };
  if (Object.keys(body).length === 0) return request;
  if (tool.body === 'form') request.body = new URLSearchParams(pairs(body));
  else if (tool.body === 'parts') {
    request.body = new FormData();
    for (const [name, value] of pairs(body)) request.body.append(name, value);
  } else {
    request.body = JSON.stringify(body);
    request.headers['content-type'] = 'application/json';
  }
  return request;
}

/** The chosen fields of an answer, in the shape the answer has. Only single values. */
function pick(answer: unknown, tree: FieldTree) {
  let isCut = false;
  let left = FIELDS_MAX;
  const walk = (value: unknown, at: FieldTree): unknown => {
    const inside = at['[]'];
    if (inside) {
      if (!Array.isArray(value)) return undefined;
      if (value.length > API_ROWS_MAX) isCut = true;
      return value.slice(0, API_ROWS_MAX).map((each) => leaf(each, inside) ?? null);
    }
    if (typeof value !== 'object' || value === null) return undefined;
    const found = Object.keys(at)
      .filter((key) => Object.hasOwn(value, key))
      .map((key) => [key, leaf((value as Record<string, unknown>)[key], at[key]!)] as const)
      .filter(([, each]) => each !== undefined);
    return Object.fromEntries(found);
  };
  const leaf = (value: unknown, at: FieldTree[string]): unknown => {
    if (!isField(at)) return walk(value, at);
    // Never a whole object: it can hold what nobody chose.
    if (typeof value === 'object' && value !== null) return undefined;
    if (left === 0) {
      isCut = true;
      return undefined;
    }
    left--;
    return typeof value === 'string' && value.length > TEXT_MAX
      ? `${value.slice(0, TEXT_MAX)}…`
      : value;
  };
  const picked = walk(answer, tree);
  const results = (Array.isArray(picked) ? { items: picked } : picked) as
    Record<string, unknown> | undefined;
  return { results, isCut };
}

/** An answer's status and its JSON, from a `Response` or from what axios gives. */
async function read(answer: ApiAnswer) {
  if ('json' in answer && typeof answer.json === 'function') {
    const { status, redirected } = answer;
    const text = await answer.text();
    let json: unknown;
    let isJson = false;
    try {
      json = JSON.parse(text);
      isJson = true;
    } catch {
      // No JSON, or none at all.
    }
    return { status, json, isJson, isElsewhere: redirected && !isJson };
  }
  const { status, data } = answer as { status: number; data?: unknown };
  return { status, json: data, isJson: typeof data === 'object', isElsewhere: false };
}

/** What `promise` gives, or a rejection once `signal` aborts: a client can ignore its signal. */
export function within<T>(promise: T | PromiseLike<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    Promise.resolve(promise)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
  });
}

/** The statuses of something between the page and the service, which may have got the call. */
const NO_WORD = [408, 502, 504];

/**
 * Makes the call once, and never tries again. This is the only place where a tool reaches the
 * service. It rejects only when nothing was sent, as when `headers` throws.
 */
export async function send(
  tool: ApiTool,
  { api, changes, isForAnyone }: NonNullable<ReturnType<typeof allowed>>,
  sent: readonly Sent[],
  signal?: AbortSignal,
): Promise<Ending> {
  const request = requestOf(tool, api, sent);
  if (!request) return ended('not_run', 'invalid_arguments');
  const late = AbortSignal.timeout(PATIENCE);
  const stop = signal ? AbortSignal.any([signal, late]) : late;
  if (api.headers) {
    const asked = api.headers({ ...request, headers: { ...request.headers } });
    const own = await within(asked, stop);
    // The site has nobody to sign for.
    if (!own && !isForAnyone) return ended('not_run', 'signed_out');
    const headers = new Headers(request.headers);
    for (const [name, value] of new Headers(own ?? {})) headers.set(name, value);
    // The browser writes this one itself, with the boundary between the parts.
    if (request.body instanceof FormData) headers.delete('content-type');
    request.headers = Object.fromEntries(headers);
  }
  if (signal?.aborted) return ended('not_run', 'cancelled');
  const { url, ...rest } = request;
  const from = Date.now();
  const init = { ...rest, signal: stop };
  /** Nothing is known of a change that got no answer. A lookup that got none only failed. */
  const unknown = () =>
    ended(changes ? 'may_have_happened' : 'failed', 'unreachable', Date.now() - from);
  let answer;
  try {
    let given: ApiAnswer;
    try {
      const asked = api.fetch
        ? api.fetch(url, init)
        : fetch(url, { ...init, credentials: api.credentials ?? 'same-origin' });
      given = await within(asked, stop);
    } catch (error) {
      // Some clients throw what the service refused.
      const { response } = error as { response?: ApiAnswer };
      if (typeof response?.status !== 'number') throw error;
      given = response;
    }
    answer = await within(read(given), stop);
  } catch {
    return !changes && signal?.aborted ? ended('not_run', 'cancelled') : unknown();
  }
  const ms = Date.now() - from;
  const { status, json, isJson, isElsewhere } = answer;
  if (status === 401) return ended('failed', 'signed_out', ms);
  if (NO_WORD.includes(status) || !(status >= 200)) return unknown();
  if (status >= 300) return ended('failed', 'refused', ms);
  // Sent on to some page, which is what a site does with a visitor who has to sign in again.
  if (isElsewhere) return changes ? unknown() : ended('failed', 'signed_out', ms);
  if (!tool.returns?.length) return ended('completed', undefined, ms);
  if (!isJson) {
    // The change was made, and only its answer can't be read.
    return changes ? ended('completed', undefined, ms) : ended('failed', 'unexpected', ms);
  }
  const { results, isCut } = pick(json, fieldTree(tool.returns));
  return { status: 'completed', ms, ...(results && { results }), ...(isCut && { isCut }) };
}
