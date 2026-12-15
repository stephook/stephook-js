import type { Settings } from '@stephook/protocol';
import { isSettings } from './guard';
import type { SettingsPublicKey } from './keys';

/** Where the settings in use came from: a file fetched on this page, the saved copy, or code. */
export type SettingsSource = 'stephook' | 'saved' | 'defaults';

/** Why a fetched file was not applied. */
export type RejectReason =
  | 'bad_shape'
  /** It lacks the signature of an algorithm that the keys require. */
  | 'missing_alg'
  | 'unknown_key'
  | 'bad_signature'
  /** The browser could not check the signatures, for example on a page without HTTPS. */
  | 'unverifiable'
  /** The file is for another site or environment. */
  | 'wrong_site'
  /** Its version is lower than one already applied. */
  | 'rollback';

export interface SettingsOptions {
  siteKey?: string | undefined;
  /** Defaults to `production`. */
  environment?: string | undefined;
  /** A file the site hosts itself, instead of StepHook's. */
  settingsUrl?: string | undefined;
  /** The keys that sign a self-hosted file. */
  publicKeys?: readonly SettingsPublicKey[] | undefined;
  /**
   * Whether the file must be signed. A self-hosted file need not be unless `publicKeys` is set.
   * StepHook's own is always checked, whatever this says.
   */
  verify?: boolean | undefined;
  /** Called once per reason. */
  onRejected?: ((reason: RejectReason) => void) | undefined;
  /** Called with an error that a callback threw. */
  report?: ((error: unknown) => void) | undefined;
}

export interface SettingsClient {
  /** The settings in use, or `undefined` for the defaults in code. A later file is a new object. */
  get(): Settings | undefined;
  readonly source: SettingsSource;
  readonly version: number | undefined;
  /** Called each time a fetched file is applied. Returns the function that stops it. */
  subscribe(listener: () => void): () => void;
  /** Fetches the file and applies it if it passes every check. Never rejects. */
  refresh(): Promise<void>;
}

const TIMEOUT = 3_000;

/** Whether the settings stop a journey: it then has no tool and is not observed. */
export function isStopped(settings: Settings | undefined, journeyId: string): boolean {
  if (!settings) return false;
  if (settings.paused) return true;
  // An id such as `constructor` must not find what every object has.
  return (
    Object.hasOwn(settings.journeys, journeyId) && settings.journeys[journeyId]?.enabled === false
  );
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Starts with the copy saved on an earlier page, or with nothing, so the page never waits. The file
 * is fetched by `refresh()`. Without a site key or a URL it does nothing: no request, no storage.
 */
export function createSettingsClient(options: SettingsOptions): SettingsClient {
  const { siteKey, environment = 'production', settingsUrl, publicKeys } = options;
  const url =
    settingsUrl ??
    (siteKey &&
      `https://cdn.stephook.com/settings/${encodeURIComponent(siteKey)}/${encodeURIComponent(environment)}.json`);
  const signed = settingsUrl === undefined || (options.verify ?? publicKeys !== undefined);
  const storageKey = `stephook:settings:${siteKey ?? settingsUrl}:${environment}`;

  const listeners = new Set<() => void>();
  const rejected = new Set<RejectReason>();

  const isOurs = (settings: Settings) =>
    settings.environment === environment && (siteKey === undefined || settings.site === siteKey);

  function readSaved(): Settings | undefined {
    try {
      const saved = parse(localStorage.getItem(storageKey) ?? '');
      return isSettings(saved) && isOurs(saved) ? saved : undefined;
    } catch {
      return undefined; // Storage is blocked.
    }
  }

  let current = url ? readSaved() : undefined;
  let source: SettingsSource = current ? 'saved' : 'defaults';
  let refreshing: Promise<void> | undefined;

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

  async function load(from: string): Promise<void> {
    let text: string;
    try {
      const response = await fetch(from, {
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!response.ok) return;
      text = await response.text();
    } catch {
      return; // Offline, blocked or too slow: not a bad file.
    }

    if (signed) {
      try {
        const { verifySettings } = await import('./verify');
        const result = await verifySettings(parse(text), publicKeys);
        if ('rejected' in result) return reject(result.rejected);
        text = result.payload;
      } catch {
        return reject('unverifiable');
      }
    }

    const settings = parse(text);
    if (!isSettings(settings)) return reject('bad_shape');
    if (!isOurs(settings)) return reject('wrong_site');
    // Another tab may have saved a later one since.
    const lowest = Math.max(current?.version ?? 0, readSaved()?.version ?? 0);
    if (settings.version < lowest) return reject('rollback');

    current = settings;
    source = 'stephook';
    try {
      localStorage.setItem(storageKey, text);
    } catch {
      // Storage is full or blocked: the next page starts on its defaults.
    }
    for (const listener of [...listeners]) guarded(listener);
  }

  return {
    get: () => current,
    get source() {
      return source;
    },
    get version() {
      return current?.version;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh() {
      if (!url) return Promise.resolve();
      refreshing ??= load(url).finally(() => (refreshing = undefined));
      return refreshing;
    },
  };
}
