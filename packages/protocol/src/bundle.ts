import type { ApiTool } from './api-tool';
import type { JourneyData } from './journey';
import type { ToolWords } from './server';
import type { Settings } from './settings';

/**
 * The site bundle: everything StepHook publishes for one site and environment, in one file. It is
 * data only. A page loads it by its site key, checks its signatures, and runs the journeys in it.
 */
export interface SiteBundle {
  $schema?: string;
  /** The site key the bundle was published for. A page uses no bundle made for another key. */
  site: string;
  environment: string;
  /**
   * The number of the release. It only goes up, and a page never goes back to a lower one, so
   * putting older content back is a new release with a higher number.
   */
  version: number;
  /** Names the content, whatever the release: the same journeys and settings have the same hash. */
  configHash: string;
  publishedAt: string;
  /**
   * When the bundle stops counting. StepHook signs each bundle for a few days and signs it again
   * before they are over, so a copy from long ago can't be served in place of today's. Every bundle
   * StepHook signs has one, and a page uses no signed bundle without it or past it. A local bundle,
   * which nobody signed, needs none.
   */
  expiresAt?: string;
  /** The hosts the site runs on. */
  allowedHosts?: string[];
  /** Where pages send their events. */
  ingest?: string;
  journeys: JourneyData[];
  /**
   * The words published for the company's own tools that run on its pages, by `stephook.wrap` in the
   * browser. Anyone can read them. Absent when there are none. A server's are never here.
   */
  tools?: ToolWords[];
  /** The tools that make one call to the company's own service. Absent when there are none. */
  apiTools?: ApiTool[];
  settings: Settings;
  killed: Killed;
  /** No longer used. Empty in what StepHook publishes, for pages on an SDK that expects it. */
  catalogs?: readonly unknown[];
  /** No longer used. Empty in what StepHook publishes, for pages on an SDK that expects it. */
  briefs?: readonly unknown[];
}

/**
 * StepHook's global flag, served beside every site's bundle as `flags.json`, signed as a bundle is
 * but with keys of its own: the file is a `SignedBundle` whose payload is this. A page that can't
 * read it, or can't check it, uses the last answer it saw.
 */
export interface Flags {
  /** Stops every journey on every site. */
  killed: boolean;
  /**
   * Goes up each time the flag changes. A page never goes back to a lower one, so an old file that
   * said "carry on" can't lift a stop the page has seen.
   */
  version: number;
}

/** What is stopped at once, whatever the settings say. */
export interface Killed {
  /** Stops every journey on the site. */
  site: boolean;
  /** The ids of the journeys that are stopped. */
  journeys: string[];
  /** The names of the API tools that are stopped. Absent when there are none. */
  apiTools?: string[];
}

/**
 * A site bundle as it is served: the exact bytes that were signed, and their signatures. The global
 * flag is served the same way.
 */
export interface SignedBundle {
  /** The bundle's bytes, in base64url. */
  payload: string;
  signatures: BundleSignature[];
}

export interface BundleSignature {
  /** `ES256` and `ML-DSA-65` today. A page ignores an algorithm it has no key for, so a file can gain another. */
  alg: string;
  /** Names the key that signed. */
  kid: string;
  /** In base64url. For ES256, the 64 bytes `r || s`, not DER. */
  sig: string;
}
