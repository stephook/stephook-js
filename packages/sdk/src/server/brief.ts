/** Where StepHook publishes a site's briefs. */
const CDN = 'https://cdn.stephook.com/v1';

/** A brief's slug, as the brief format has it. Anything else in the path is not a brief. */
const SLUG = /^[a-z0-9-]{1,64}$/;

/** How long a call waits for StepHook before it falls back on the copy it has. */
const UPSTREAM_TIMEOUT = 5000;

/** The most briefs kept, found or not, so that made-up addresses can't fill the memory. */
const KEPT = 256;

/** The longest brief served. A longer answer is treated as no answer, so memory stays bounded. */
const BRIEF_MAX = 64 * 1024;

export interface BriefOptions {
  /** The site's key. */
  siteKey: string;
  /**
   * The path your briefs are under, such as `/steps`: `/steps/book` is then the brief `book`.
   * Without it, a brief is any path of two segments, and its slug is the second.
   */
  prefix?: string;
  /** Where briefs are fetched from. For tests and local development: the default is StepHook. */
  endpoint?: string;
  /** How long a fetched brief is served before StepHook is asked again. Defaults to 60. */
  ttlSeconds?: number;
}

interface Kept {
  /** `undefined` when StepHook has no such brief. */
  text: string | undefined;
  etag: string | undefined;
  /** When StepHook last answered for it. */
  at: number;
}

const kept = new Map<string, Kept>();
const asking = new Map<string, Promise<Kept | undefined>>();

function keep(key: string, entry: Kept): Kept {
  kept.delete(key);
  kept.set(key, entry);
  // A Map lists its keys oldest first.
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return entry;
}

/** The slug the request's path names, if the path is a brief's. */
function slugOf(pathname: string, prefix: string | undefined): string | undefined {
  const segments = pathname.split('/').filter((segment) => segment !== '');
  const under = prefix?.split('/').filter((segment) => segment !== '');
  const depth = under?.length ?? 1;
  if (segments.length !== depth + 1) return undefined;
  if (under?.some((segment, index) => segment !== segments[index])) return undefined;
  const slug = segments[depth]!;
  return SLUG.test(slug) ? slug : undefined;
}

/** Asks StepHook for the brief. `undefined` when it can't be reached or answers with an error. */
async function ask(url: string, key: string, last: Kept | undefined): Promise<Kept | undefined> {
  try {
    const response = await fetch(url, {
      headers: last?.etag === undefined ? {} : { 'If-None-Match': last.etag },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    });
    if (response.status === 304 && last) return keep(key, { ...last, at: Date.now() });
    // Unknown, or switched off: the copy from before goes too.
    if (response.status === 404 || response.status === 410) {
      return keep(key, { text: undefined, etag: undefined, at: Date.now() });
    }
    if (response.status !== 200) return undefined;
    if (Number(response.headers.get('Content-Length') ?? 0) > BRIEF_MAX) return undefined;
    const text = await response.text();
    if (text.length > BRIEF_MAX) return undefined;
    return keep(key, { text, etag: response.headers.get('ETag') ?? undefined, at: Date.now() });
  } catch {
    return undefined;
  }
}

const plain = (status: number, text: string, headers: Record<string, string> = {}) =>
  new Response(text, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });

/**
 * Serves a brief from one route of your own site. Give it the request and it answers with the
 * brief as plain text, fetched from StepHook and kept in memory for a minute. If StepHook can't be
 * reached, it serves the copy it has.
 *
 * It answers `404` for a path that is no brief, or a brief that is unknown or switched off, `405`
 * for a method other than `GET` and `HEAD`, and `502` when StepHook can't be reached and there is
 * no copy. It never throws.
 */
export async function brief(request: Request, options: BriefOptions): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return plain(405, 'Method not allowed.\n', { Allow: 'GET, HEAD' });
  }
  const slug = slugOf(new URL(request.url).pathname, options.prefix);
  if (slug === undefined) return plain(404, 'Not found.\n');

  const ttl = options.ttlSeconds ?? 60;
  let endpoint = options.endpoint ?? CDN;
  while (endpoint.endsWith('/')) endpoint = endpoint.slice(0, -1);
  const url = `${endpoint}/${encodeURIComponent(options.siteKey)}/briefs/${slug}`;
  let entry = kept.get(url);
  if (entry === undefined || Date.now() - entry.at >= ttl * 1000) {
    // Calls that come together share one question to StepHook.
    let answer = asking.get(url);
    if (answer === undefined) {
      answer = ask(url, url, entry).finally(() => asking.delete(url));
      asking.set(url, answer);
    }
    // No answer: the copy from before is better than nothing.
    entry = (await answer) ?? entry;
  }

  if (entry === undefined) return plain(502, 'The brief is not available right now.\n');
  if (entry.text === undefined) return plain(404, 'Not found.\n');
  const headers = {
    'Cache-Control': `public, max-age=${ttl}`,
    ...(entry.etag !== undefined && { ETag: entry.etag }),
  };
  if (entry.etag !== undefined && request.headers.get('If-None-Match') === entry.etag) {
    return new Response(null, { status: 304, headers });
  }
  return plain(200, request.method === 'HEAD' ? '' : entry.text, headers);
}

/** Forgets every brief kept in memory. For tests. */
export function clearBriefs(): void {
  kept.clear();
  asking.clear();
}
