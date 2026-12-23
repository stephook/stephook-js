import {
  isStopped,
  renderBrief,
  type Brief,
  type BriefError,
  type BriefSite,
  type SiteBundle,
} from '@stephook/protocol';
import { CliError } from './context';

/** Where briefs are served on the site unless the config says otherwise, as the dashboard has it. */
export const DEFAULT_BRIEF_PREFIX = '/steps';

const PREFIX = /^(\/[A-Za-z0-9._~-]+)+$/;

export function isBriefPrefix(value: string): boolean {
  return PREFIX.test(value);
}

/**
 * The site a brief is written for. Links go to `host` when one is given, such as a development
 * server; otherwise to the site's first allowed host. Addresses in the text may be on any allowed
 * host, or on the given one.
 */
export function briefSite(bundle: SiteBundle, host?: string): BriefSite {
  const allowed = bundle.allowedHosts ?? [];
  const chosen = host ?? allowed[0];
  if (chosen === undefined) {
    throw new CliError(
      'The site has no allowed hosts, so the brief has no host for its links. Pass one with --host, such as --host localhost:5173.',
      2,
    );
  }
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-fA-F:]+\](:\d{1,5})?$/.test(chosen)) {
    throw new CliError(`--host is a host with an optional port, such as localhost:5173.`, 2);
  }
  return {
    host: chosen,
    ...(allowed.length > 0 ? { allowedHosts: [...new Set([...allowed, chosen])] } : {}),
    ...(bundle.settings.links ? { links: bundle.settings.links } : {}),
    settings: bundle.settings,
    catalogs: bundle.catalogs,
  };
}

export type LocalBrief =
  | { status: 'ok'; brief: Brief; markdown: string }
  | { status: 'missing' }
  | { status: 'empty'; brief: Brief }
  | { status: 'invalid'; brief: Brief; errors: BriefError[] };

/**
 * A brief as StepHook would publish it: journeys that are stopped or switched off are left out, and
 * a brief with none left is not served. So a site that is stopped as a whole serves no brief.
 */
export function localBrief(bundle: SiteBundle, slug: string, site: BriefSite): LocalBrief {
  const brief = bundle.briefs.find((each) => each.slug === slug);
  if (!brief) return { status: 'missing' };
  const shown = { ...brief, journeys: brief.journeys.filter((id) => !isStopped(bundle, id)) };
  if (shown.journeys.length === 0) return { status: 'empty', brief };
  const result = renderBrief(shown, bundle.journeys, site);
  return result.ok
    ? { status: 'ok', brief, markdown: result.markdown }
    : { status: 'invalid', brief, errors: result.errors };
}

/** Whether a journey's start page is under the brief prefix, where the site serves briefs. */
export function shadowedStarts(bundle: SiteBundle, prefix: string): string[] {
  return bundle.journeys
    .filter(
      ({ start }) => start !== undefined && (start === prefix || start.startsWith(`${prefix}/`)),
    )
    .map(({ id }) => id);
}
