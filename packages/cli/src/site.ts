import { enc, type Client, type Environment, type Me, type Site } from './api';
import type { Project } from './config';
import { CliError } from './context';

export interface Linked {
  site: Site | { id: string; name?: undefined };
  environment: Environment;
  /** The site key of each of the site's environments. */
  keys: string[];
}

const linked = (
  { site, environments: all }: { site: Linked['site']; environments: Environment[] },
  environment: Environment,
): Linked => ({ site, environment, keys: all.map(({ siteKey }) => siteKey) });

async function environments(api: Client, siteId: string): Promise<Environment[]> {
  return (await api.get<{ environments: Environment[] }>(`/sites/${enc(siteId)}/environments`))
    .environments;
}

/** Every site the caller can see, each with its environments. A site token sees its one site. */
export async function sitesWithEnvironments(
  api: Client,
  me: Me,
): Promise<{ site: Linked['site']; environments: Environment[] }[]> {
  if (me.principal.credential === 'site_token') {
    const siteId = me.principal.siteId;
    return [{ site: { id: siteId }, environments: await environments(api, siteId) }];
  }
  const { sites } = await api.get<{ sites: Site[] }>('/sites');
  return Promise.all(
    sites.map(async (site) => ({ site, environments: await environments(api, site.id) })),
  );
}

/**
 * The site and environment a command acts on: the one whose site key is in the config, or, with a
 * site token and no key in the config, that token's site in `production`.
 */
export async function linkedSite(api: Client, project: Project): Promise<Linked> {
  const me = await api.get<Me>('/me');
  const siteKey = project.config.siteKey;
  const all = await sitesWithEnvironments(api, me);
  if (!siteKey) {
    if (me.principal.credential === 'site_token') {
      const environment = all[0]?.environments.find((env) => env.name === 'production');
      if (environment) return linked(all[0]!, environment);
    }
    throw new CliError('No site is linked here. Run `stephook link` first.', 1, 'not_linked');
  }
  for (const { site, environments } of all) {
    const environment = environments.find((env) => env.siteKey === siteKey);
    if (environment) return linked({ site, environments }, environment);
  }
  throw new CliError(
    me.principal.credential === 'site_token'
      ? `STEPHOOK_TOKEN is for another site than ${siteKey}.`
      : `None of your sites has the key ${siteKey}. Check \`stephook whoami\`, or run \`stephook link\`.`,
  );
}
