import { renderBrief, type SiteBundle } from '@stephook/protocol';
import { isBundle } from '../bundle/guard';
import type { BundlePublicKey } from '../bundle/keys';
import { isLoopback } from '../bundle/loopback';
import { verifyBundle } from '../bundle/verify';
import { sdkVersion } from '../version';

/** Where StepHook publishes a site's bundle. */
const CDN = 'https://cdn.stephook.com/v1';

/** A brief's slug, as the brief format has it. Anything else in the path is not a brief. */
const SLUG = /^[a-z0-9-]{1,64}$/;

/** How long a call waits for StepHook before it falls back on the copy it has. */
const UPSTREAM_TIMEOUT = 5000;

/** The most answers kept, found or not, so that made-up addresses can't fill the memory. */
const KEPT = 256;

/** The longest brief served. A longer answer is treated as no answer, so memory stays bounded. */
const BRIEF_MAX = 64 * 1024;

/** The longest bundle read. A longer answer is treated as no answer. */
const BUNDLE_MAX = 4 * 1024 * 1024;

export interface BriefOptions {
  /** The site's key. */
  siteKey: string;
  /**
   * The path your briefs are under, such as `/steps`: `/steps/book` is then the brief `book`.
   * Without it, a brief is any path of two segments, and its slug is the second.
   */
  prefix?: string;
  /**
   * Where the site's bundle is fetched from. For tests and local development: the default is
   * StepHook. An address on this machine, as `stephook dev` has, serves briefs that nobody signed.
   */
  endpoint?: string;
  /** How long an answer is served before StepHook is asked again. Defaults to 60. */
  ttlSeconds?: number;
  /** The keys that sign the site's bundle, in place of StepHook's. For tests. */
  publicKeys?: readonly BundlePublicKey[];
}

/** What StepHook last answered at one address. */
interface Kept {
  /**
   * The site's bundle with its signatures checked or, from this machine, a brief's text. `undefined`
   * when StepHook has no such site or brief.
   */
  body: SiteBundle | string | undefined;
  etag: string | undefined;
  /** When StepHook last answered. */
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

/** Whether a signed bundle still counts. One without the time counts as past it. */
const fresh = (bundle: SiteBundle) => Date.parse(bundle.expiresAt!) > Date.now();

/**
 * The bundle in a file StepHook served, if StepHook signed it for this site, it still counts and it
 * is no older than the one in use. Anything else is no answer: the copy from before stays.
 */
async function open(
  text: string,
  options: BriefOptions,
  last: Kept | undefined,
): Promise<SiteBundle | undefined> {
  try {
    const checked = await verifyBundle(JSON.parse(text), options.publicKeys);
    if ('rejected' in checked) return undefined;
    const bundle: unknown = JSON.parse(checked.payload);
    if (!isBundle(bundle) || bundle.site !== options.siteKey || !fresh(bundle)) return undefined;
    const before = typeof last?.body === 'object' ? last.body.version : 0;
    return bundle.version < before ? undefined : bundle;
  } catch {
    // Not JSON, or a runtime that can't check signatures.
    return undefined;
  }
}

/**
 * Asks StepHook for a file. `undefined` when it can't be reached, answers with an error, or serves
 * a file that can't be used.
 */
async function ask(
  url: string,
  last: Kept | undefined,
  read: (text: string) => Promise<Kept['body']>,
  max: number,
): Promise<Kept | undefined> {
  try {
    const response = await fetch(url, {
      headers: last?.etag === undefined ? {} : { 'If-None-Match': last.etag },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    });
    if (response.status === 304 && last) return keep(url, { ...last, at: Date.now() });
    // Unknown, or switched off: the copy from before goes too.
    if (response.status === 404 || response.status === 410) {
      return keep(url, { body: undefined, etag: undefined, at: Date.now() });
    }
    if (response.status !== 200) return undefined;
    if (Number(response.headers.get('Content-Length') ?? 0) > max) return undefined;
    const text = await response.text();
    if (text.length > max) return undefined;
    const body = await read(text);
    if (body === undefined) return undefined;
    return keep(url, { body, etag: response.headers.get('ETag') ?? undefined, at: Date.now() });
  } catch {
    return undefined;
  }
}

/**
 * The brief as StepHook publishes it, written from the signed bundle: a journey that is stopped or
 * switched off is left out, and a brief with none left is not served. Its links go to the host the
 * request came to when the site lists it, and to the site's first host otherwise.
 */
function write(bundle: SiteBundle, slug: string, asked: string): string | undefined {
  try {
    const brief = bundle.briefs.find((each) => each.slug === slug);
    const allowed = bundle.allowedHosts ?? [];
    const host = allowed.find((each) => each.toLowerCase() === asked.toLowerCase()) ?? allowed[0];
    if (!brief || host === undefined) return undefined;
    const { settings, killed } = bundle;
    const off = (id: string) =>
      killed.journeys.includes(id) ||
      (Object.hasOwn(settings.journeys, id) && settings.journeys[id]?.enabled === false);
    const journeys = brief.journeys.filter((id) => !off(id));
    if (journeys.length === 0) return undefined;
    const result = renderBrief({ ...brief, journeys }, bundle.journeys, {
      host,
      allowedHosts: allowed,
      ...(settings.links && { links: settings.links }),
      settings,
      catalogs: bundle.catalogs,
    });
    return result.ok && result.markdown.length <= BRIEF_MAX ? result.markdown : undefined;
  } catch {
    // A bundle this release of the SDK can't read a brief from.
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
 * brief as plain text. It fetches your site's bundle from StepHook, checks its signatures as a page
 * does, and writes the brief from it, so nobody between StepHook and your server can change what
 * agents read on your domain. The bundle is kept in memory for a minute. If StepHook can't be
 * reached, or serves a bundle that fails a check, it uses the copy it has for as long as that copy
 * counts.
 *
 * It answers `404` for a path that is no brief, or a brief that is unknown or switched off, `405`
 * for a method other than `GET` and `HEAD`, and `502` when there is no bundle it can use. It never
 * throws.
 */
export async function brief(request: Request, options: BriefOptions): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return plain(405, 'Method not allowed.\n', { Allow: 'GET, HEAD' });
  }
  const asked = new URL(request.url);
  const slug = slugOf(asked.pathname, options.prefix);
  if (slug === undefined) return plain(404, 'Not found.\n');

  const ttl = options.ttlSeconds ?? 60;
  let endpoint = options.endpoint ?? CDN;
  while (endpoint.endsWith('/')) endpoint = endpoint.slice(0, -1);
  const site = `${endpoint}/${encodeURIComponent(options.siteKey)}`;
  // Nobody signs what `stephook dev` serves, so from this machine a brief comes as its text.
  const local = URL.canParse(endpoint) && isLoopback(new URL(endpoint).hostname);
  const url = local ? `${site}/briefs/${slug}` : `${site}/bundle.json`;
  let entry = kept.get(url);
  if (entry === undefined || Date.now() - entry.at >= ttl * 1000) {
    // Calls that come together share one question to StepHook.
    let answer = asking.get(url);
    if (answer === undefined) {
      const last = entry;
      answer = (
        local
          ? ask(url, last, async (text) => text, BRIEF_MAX)
          : ask(url, last, (text) => open(text, options, last), BUNDLE_MAX)
      ).finally(() => asking.delete(url));
      asking.set(url, answer);
    }
    // No answer: the copy from before is better than nothing.
    entry = (await answer) ?? entry;
  }

  const body = entry?.body;
  // A bundle past the time it was signed for is no copy to fall back on.
  if (entry === undefined || (typeof body === 'object' && !fresh(body))) {
    return plain(502, 'The brief is not available right now.\n');
  }
  const text = typeof body === 'object' ? write(body, slug, asked.host) : body;
  if (text === undefined) return plain(404, 'Not found.\n');
  // The same release of the site, written by the same release of the SDK, is the same text.
  const etag = typeof body === 'object' ? `"${body.version}.${sdkVersion}"` : entry.etag;
  const headers = {
    'Cache-Control': `public, max-age=${ttl}`,
    ...(etag !== undefined && { ETag: etag }),
  };
  if (etag !== undefined && request.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  return plain(200, request.method === 'HEAD' ? '' : text, headers);
}

/** Forgets everything kept in memory. For tests. */
export function clearBriefs(): void {
  kept.clear();
  asking.clear();
}
