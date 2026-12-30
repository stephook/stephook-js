import { loadVerify } from '../loaders';
import {
  isLoopback,
  type BundleSource,
  type Flags,
  type SignedBundle,
  type SiteBundle,
} from '@stephook/protocol';
import { isBundle } from './guard';
import type { BundlePublicKey } from './keys';

/**
 * Where the bundle in use came from: StepHook on this page, the copy saved on an earlier page, a
 * local file in development, or nowhere. A saved copy counts once its signatures are checked.
 */
export type { BundleSource };

/** Why a fetched bundle was not applied. */
export type RejectReason =
  | 'bad_shape'
  /** It lacks the signature of an algorithm that the keys require. */
  | 'missing_alg'
  | 'unknown_key'
  | 'bad_signature'
  /** The browser could not check the signatures, for example on a page without HTTPS. */
  | 'unverifiable'
  /** The bundle is for another site. */
  | 'wrong_site'
  /**
   * It is older than a page may use: its version is lower than one already applied, or it is past
   * the time it was signed for, or names no such time.
   */
  | 'rollback';

/** A local bundle, with what the CLI says of it. */
type ServedBundle = SiteBundle & {
  servedFrom?: { from?: string; project?: string; keys?: string[] };
};

export interface BundleOptions {
  siteKey?: string | undefined;
  /**
   * A bundle on the developer's own machine, as `stephook dev` serves it. Nobody signed it, so it
   * is used only on a page that is itself on this machine.
   */
  localUrl?: string | undefined;
  /** The keys that sign the site's bundle, in place of StepHook's. For tests. */
  publicKeys?: readonly BundlePublicKey[] | undefined;
  /** The keys that sign StepHook's global flag, in place of StepHook's. For tests. */
  flagKeys?: readonly BundlePublicKey[] | undefined;
  /** Called once per reason. */
  onRejected?: ((reason: RejectReason) => void) | undefined;
  /** Called with an error that a callback threw. */
  report?: ((error: unknown) => void) | undefined;
}

export interface BundleClient {
  /**
   * The bundle in use, or `undefined` for none. A later bundle is a new object. Until a saved copy
   * is checked, this holds only what the copy stops: no journey and no setting.
   */
  get(): SiteBundle | undefined;
  readonly source: BundleSource;
  /** What `stephook dev` serves for another project than this page's, so it is not used. */
  readonly refused?: SiteBundle | undefined;
  readonly version: number | undefined;
  /** The hash of the content of the bundle in use, once its signatures are checked. */
  readonly configHash: string | undefined;
  /**
   * Where the bundle in use says events go. A local bundle, which nobody signed, can name only an
   * address on this machine, as a local copy of event ingest has.
   */
  readonly ingest: string | undefined;
  /**
   * Whether every journey is stopped whatever the bundle says: StepHook's global flag is on, or the
   * page is on a host the site's bundle doesn't list.
   */
  halted(): boolean;
  /** Called each time the bundle in use changes. Returns the function that stops it. */
  subscribe(listener: () => void): () => void;
  /** Checks the saved copy, then fetches the bundle and applies it if it passes too. Never rejects. */
  refresh(): Promise<void>;
}

/** Where StepHook serves what it publishes. A released SDK asks here for good. */
export const CDN = 'https://cdn.stephook.com/v1';

const TIMEOUT = 3_000;

/**
 * Where `stephook dev` serves local drafts or the pulled bundle, by default. A page on this machine
 * asks here first, with a site key or without one.
 */
export const LOCAL_BUNDLE = 'http://127.0.0.1:4319/bundle.json';
/** The global flag must not hold a page up for long. */
const FLAG_TIMEOUT = 1_000;
const FLAG_KEY = 'stephook:flags';

/**
 * Whether StepHook has stopped everything, when the flag file can't be read (slow, blocked, not
 * signed by StepHook or older than one already seen): the last answer this browser saw, or carry on
 * if it never saw one.
 */
export const unreadableFlag = (saved: boolean | undefined): boolean => saved ?? false;

/** Whether a signed bundle still counts. One without the time counts as past it. */
const fresh = (bundle: SiteBundle) => Date.parse(bundle.expiresAt!) > Date.now();

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The payload of a signed bundle, before anyone has checked its signatures. */
function peek(text: string): unknown {
  try {
    const { payload } = parse(text) as SignedBundle;
    // Not `fromBase64Url`: sharing it with `verify` would put it in a chunk every page has to load.
    const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
  } catch {
    return undefined;
  }
}

/**
 * Only what stops journeys, or stops offering them: all that a copy may do before its signatures
 * are checked.
 */
const stopsOf = (bundle: SiteBundle): SiteBundle => ({
  site: bundle.site,
  environment: bundle.environment,
  version: bundle.version,
  configHash: bundle.configHash,
  publishedAt: bundle.publishedAt,
  journeys: [],
  killed: bundle.killed,
  ...(bundle.allowedHosts && { allowedHosts: bundle.allowedHosts }),
  settings: {
    journeys: Object.fromEntries(
      Object.entries(bundle.settings.journeys).flatMap(([id, { enabled, expose }]) => {
        const off = enabled === false;
        const hidden = expose?.length === 0;
        return off || hidden
          ? [[id, { ...(off && { enabled: false }), ...(hidden && { expose: [] }) }]]
          : [];
      }),
    ),
  },
});

/**
 * Starts with nothing, so the page never waits. `refresh()` checks the copy saved on an earlier
 * page and fetches the site's bundle. Any script on the site can write to storage, so a bundle is
 * saved with its signatures, and until they are checked the copy can only stop journeys. Without a
 * site key it asks this machine alone, and only on a page that is on it: no storage, and off
 * localhost no request.
 */
export function createBundleClient(options: BundleOptions): BundleClient {
  const { siteKey, publicKeys } = options;
  // Read once: a page does not move.
  const host = location.hostname.toLowerCase();
  const loopback = isLoopback(host);
  if (options.localUrl !== undefined && !loopback) {
    console.warn(`[stephook] bundleUrl is ignored: ${host} is not localhost.`);
  }
  // On this machine only, a bundle served from it comes first: `stephook dev`, or a test's.
  const local = loopback ? (options.localUrl ?? LOCAL_BUNDLE) : undefined;
  const url = siteKey && `${CDN}/${encodeURIComponent(siteKey)}/bundle.json`;
  /** Whether the bundle is StepHook's own. Turns true when there is no local one after all. */
  let signed = !local;
  const storageKey = `stephook:bundle:${siteKey}`;

  const listeners = new Set<() => void>();
  const rejected = new Set<RejectReason>();

  function readSaved(key = storageKey): string | undefined {
    try {
      return localStorage.getItem(key) ?? undefined;
    } catch {
      return undefined; // Storage is blocked.
    }
  }

  function write(key: string, text: string): void {
    try {
      localStorage.setItem(key, text);
    } catch {
      // Storage is full or blocked: the next page starts with nothing.
    }
  }

  const check = (bundle: unknown): SiteBundle | RejectReason => {
    if (!isBundle(bundle)) return 'bad_shape';
    if (bundle.site === siteKey) return bundle;
    if (signed) return 'wrong_site';
    // Every project's `stephook dev` answers at the same address, so the one running may be
    // another's. A page that has no key, or was told to use this address or file, can't be mistaken.
    const { from, keys } = (bundle as ServedBundle).servedFrom ?? {};
    if (!siteKey || options.localUrl || from === 'file') return bundle;
    return keys?.includes(siteKey) ? bundle : 'wrong_site';
  };

  /** What StepHook signed in a file, a bundle or the global flag, or why nobody can say it did. */
  async function signedIn(
    text: string,
    flag?: boolean,
  ): Promise<{ payload: unknown } | RejectReason> {
    try {
      const { verifyBundle, verifyFlags } = await loadVerify();
      const result = await (flag
        ? verifyFlags(parse(text), options.flagKeys)
        : verifyBundle(parse(text), publicKeys));
      return 'rejected' in result ? result.rejected : { payload: parse(result.payload) };
    } catch {
      return 'unverifiable';
    }
  }

  /** The bundle in a file, fetched or saved, or why it can't be used. */
  async function open(text: string): Promise<SiteBundle | RejectReason> {
    if (!signed) return check(parse(text));
    const file = await signedIn(text);
    if (typeof file === 'string') return file;
    const bundle = check(file.payload);
    // An old bundle is as genuine as today's, so each is signed for a few days only.
    return typeof bundle === 'string' || fresh(bundle) ? bundle : 'rollback';
  }

  let current: SiteBundle | undefined;
  let source: BundleSource = 'defaults';
  /** What an unchecked saved copy stops. */
  let stops: SiteBundle | undefined;
  /** The text of the bundle in use, so the same one is not checked twice. */
  let applied: string | undefined;
  let refreshing: Promise<void> | undefined;
  let refused: ServedBundle | undefined;

  /**
   * Whether StepHook has stopped everything, by its global flag. Only with a signed bundle. Saved
   * as the answer, then the version of the flag that gave it.
   */
  const [flag, flagVersion] = ((signed && url && readSaved(FLAG_KEY)) || '').split(' ');
  const lastFlag = unreadableFlag(flag ? flag === 'true' : undefined);
  let killedAll = lastFlag;
  /** The host check warns once a page. */
  let warned = false;

  const saved = signed && url ? readSaved() : undefined;
  if (saved !== undefined) {
    const bundle = check(peek(saved));
    if (typeof bundle !== 'string') stops = stopsOf(bundle);
  }

  function use(bundle: SiteBundle, from: BundleSource, text: string): void {
    current = bundle;
    source = from;
    applied = text;
    stops = undefined;
  }

  function guarded(run: () => void): void {
    try {
      run();
    } catch (error) {
      try {
        options.report?.(error);
      } catch {
        // Nowhere left to report it.
      }
    }
  }

  function reject(reason: RejectReason): void {
    if (rejected.has(reason)) return;
    rejected.add(reason);
    guarded(() => options.onRejected?.(reason));
  }

  const tell = () => {
    for (const listener of [...listeners]) guarded(listener);
  };

  async function download(from: string, timeout = TIMEOUT): Promise<string | undefined> {
    try {
      // The browser's own cache asks again with the ETag it kept, so an unchanged bundle costs one
      // short answer. Setting `If-None-Match` here would add a preflight request to every page.
      const response = await fetch(from, {
        credentials: 'omit',
        signal: AbortSignal.timeout(timeout),
      });
      return response.ok ? await response.text() : undefined;
    } catch {
      return undefined; // Offline, blocked or too slow: not a bad bundle.
    }
  }

  async function checkSaved(text: string): Promise<void> {
    const bundle = await open(text);
    // Still unknown whether it is genuine, so what it stops stays stopped.
    if (bundle === 'unverifiable') return;
    if (typeof bundle === 'string') stops = undefined;
    else use(bundle, 'saved', text);
    tell();
  }

  /** The lowest version a fetched bundle may have. */
  async function lowest(): Promise<number> {
    // Another tab may have saved a later one since.
    const text = readSaved();
    const other = text === undefined || text === applied ? undefined : await open(text);
    return Math.max(current?.version ?? 0, typeof other === 'object' ? other.version : 0);
  }

  /** Fetches a bundle and applies it if it passes. Returns whether anything answered. */
  async function load(from: string): Promise<boolean | void> {
    const downloading = download(from);
    if (stops && saved !== undefined) await checkSaved(saved);
    const text = await downloading;
    if (text === undefined) return false;
    if (text === applied) {
      // The saved copy is the one StepHook serves now.
      source = signed ? 'stephook' : 'local';
      return;
    }

    const bundle = await open(text);
    if (typeof bundle === 'string') {
      if (!signed && bundle === 'wrong_site') {
        // As if nothing answered: the page goes on with its own site's bundle.
        refused = parse(text) as ServedBundle;
        console.warn(
          `[stephook] \`stephook dev\` runs for another project, ${refused.servedFrom?.project ?? refused.site}. Not used here.`,
        );
        return (tell(), false);
      }
      reject(bundle);
      return true;
    }
    if (!signed) {
      use(bundle, 'local', text);
      tell();
      return true;
    }
    if (bundle.version < (await lowest())) return reject('rollback');

    use(bundle, 'stephook', text);
    write(storageKey, text);
    tell();
  }

  /**
   * Reads StepHook's global flag, beside the bundle. It is signed as a bundle is, with keys of its
   * own, and its version only goes up: a file that anyone else wrote, or an old one, can't lift a
   * stop.
   */
  async function loadFlag(): Promise<void> {
    const text = await download(`${CDN}/flags.json`, FLAG_TIMEOUT);
    const file = text === undefined ? text : await signedIn(text, true);
    const flags = (typeof file === 'object' ? file.payload : file) as Flags | undefined;
    // An answer saved without a version, as earlier releases did, is older than any.
    const readable = typeof flags?.killed === 'boolean' && flags.version >= (+flagVersion! || 0);
    if (readable) write(FLAG_KEY, `${flags.killed} ${flags.version}`);
    const killed = readable ? flags.killed : lastFlag;
    if (killed === killedAll) return;
    killedAll = killed;
    tell();
  }

  /** Whether every journey is stopped: by the global flag, or on a host the bundle doesn't list. */
  function halted(): boolean {
    const bundle = current ?? stops;
    // A signed bundle names the hosts the site runs on, so a site key copied to another site does
    // nothing there. The developer's own machine is always allowed; a local bundle is used only there.
    const foreign = !!bundle && !loopback && !bundle.allowedHosts?.includes(host);
    if (foreign && !warned) {
      warned = true;
      console.warn(`[stephook] ${host} is not an allowed host: no journey runs.`);
    }
    // A page left open runs nothing once the bundle it holds is past its time.
    return killedAll || foreign || (signed && !!current && !fresh(current));
  }

  return {
    get: () => current ?? stops,
    halted,
    get source() {
      return source;
    },
    get refused() {
      return refused;
    },
    get version() {
      return current?.version;
    },
    get configHash() {
      return current?.configHash;
    },
    get ingest() {
      const to = current?.ingest;
      // Nothing is sent from a host the site doesn't list, or while everything is stopped.
      if (signed) return halted() ? undefined : to;
      return to && URL.canParse(to) && isLoopback(new URL(to).hostname) ? to : undefined;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh() {
      refreshing ??= (async () => {
        // Nothing served on this machine: the site's own bundle, as on any other page.
        if (local && ((await load(local)) || !url)) return;
        signed = true;
        if (url) await Promise.all([load(url), loadFlag()]);
      })().finally(() => (refreshing = undefined));
      return refreshing;
    },
  };
}
