/**
 * Site bundles for browser tests: signed with keys made for the test, which the page build is given
 * in place of StepHook's own. Everything else on the page is the real runtime.
 */
import type { JourneySettings, SiteBundle } from '@stephook/protocol';
import type { Plugin } from 'rolldown';
import { CDN } from '../src/bundle/client';
import { createBundleKeys, signBundle } from '../src/bundle/sign';

/** A bundle with nothing in it. */
export const emptyBundle = (site: string, rest: Partial<SiteBundle> = {}): SiteBundle => ({
  site,
  environment: 'production',
  version: 1,
  configHash: '0'.repeat(64),
  publishedAt: '2027-01-01T00:00:00Z',
  expiresAt: '2999-01-01T00:00:00Z',
  // The host that the browser tests serve their pages from.
  allowedHosts: ['shop.example'],
  journeys: [],
  catalogs: [],
  briefs: [],
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
  ...rest,
});

/** A bundle that only sets something for one journey the page registers itself. */
export const settingsFor = (site: string, journeyId: string, settings: JourneySettings) =>
  emptyBundle(site, { settings: { journeys: { [journeyId]: settings } } });

/** Where a page asks for its site's bundle. */
export const bundleUrl = (site: string) => `${CDN}/${site}/bundle.json`;

export async function createSigner() {
  const { publicKeys, signingKeys } = await createBundleKeys('test');
  const flag = await createBundleKeys('test-flag');
  const keys: Plugin = {
    name: 'test-keys',
    load: (id) =>
      id.replaceAll('\\', '/').endsWith('/src/bundle/keys.ts')
        ? `export const stephookKeys = ${JSON.stringify(publicKeys)};
           export const stephookFlagKeys = ${JSON.stringify(flag.publicKeys)};`
        : null,
  };
  return {
    /** Add to the build of a test page. */
    keys,
    /** The body StepHook would serve for the bundle. */
    sign: async (bundle: unknown) =>
      JSON.stringify(await signBundle(JSON.stringify(bundle), signingKeys)),
    /** The body StepHook would serve for its global flag. */
    signFlag: async (flags: unknown) =>
      JSON.stringify(await signBundle(JSON.stringify(flags), flag.signingKeys)),
  };
}

/** What StepHook's CDN answers with. */
export const served = (body: string) => ({
  contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*' },
  body,
});

/** Where a page asks for StepHook's global flag, beside the bundle. */
export const flagsUrl = `${CDN}/flags.json`;
