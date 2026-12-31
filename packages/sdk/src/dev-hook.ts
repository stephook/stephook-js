import type { BundleSource, JourneyData, SiteBundle } from '@stephook/protocol';
import type { PerformResult } from './perform/result';
import type { Resolver } from './resolver';

/**
 * Where the development overlay reads what the SDK holds. A symbol from the global registry, so
 * the overlay finds it on the SDK the page made without the SDK naming the overlay. Nothing in a
 * production bundle reads it.
 */
export const DEV = Symbol.for('stephook.dev');

/**
 * Where this package's testing helper and overlay perform a journey by its id. It waits at a
 * confirmation for whoever answers on the page. It is no part of the public API: a page's own code
 * runs a journey through `stephook.callTool()`.
 */
export const PERFORM = Symbol.for('stephook.perform');

/**
 * Where this package's testing helper adds a journey to a page, before or after `init`. It gives
 * back a function that removes it. No part of the public API either: a site's journeys come from
 * StepHook.
 */
export const REGISTER = Symbol.for('stephook.register');

export type Register = (journey: JourneyData) => () => void;

export interface PerformOptions {
  /** Stops the call. The run stays, and a later call goes on from where it is. */
  signal?: AbortSignal;
  /** What the run is recorded as driven by. Defaults to `bot`. */
  channel?: 'bot' | 'test';
}

export type PerformById = (
  id: string,
  args?: unknown,
  options?: PerformOptions,
) => Promise<PerformResult>;

/** The SDK, as the helpers of this package see it. */
export type Performs = Record<symbol, PerformById | undefined>;

export interface DevView {
  bundle: SiteBundle | undefined;
  source: BundleSource | undefined;
  /** What `stephook dev` serves for another project, so this page doesn't use it. */
  refused?: SiteBundle | undefined;
  /** Calls `watcher` when the bundle loads or changes, until the returned function is called. */
  watch: (watcher: () => void) => () => void;
  /** The names of the variables the page's code gives a function for. Never a value. */
  variables: string[];
  journeys: { journey: JourneyData; resolver: Resolver; attached: boolean }[];
}
