import { client, requireCredential, type Environment, type Me } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { sitesWithEnvironments } from '../site';
import { clean, MARK, paint } from '../ui';

export interface SitesOptions {
  action?: string | undefined;
  name?: string | undefined;
  host?: string | undefined;
}

/** Lists the sites this sign-in can see, or adds one. */
export async function sites(ctx: Context, options: SitesOptions): Promise<void> {
  const p = paint(ctx);
  if (options.action !== undefined && options.action !== 'add') {
    throw new CliError(
      `Unknown action: ${options.action}.\nUsage: stephook sites [add --name <site name> [--host <host>]]`,
      2,
    );
  }
  if (options.action === 'add') {
    const name = options.name?.trim();
    if (!name) throw new CliError('Name the site: `stephook sites add --name <site name>`.', 2);
    const host = options.host?.trim();
    const api = client(ctx, await requireCredential(ctx));
    const created = await api.send<{
      site: { id: string; name: string };
      environment: Environment;
    }>('POST', '/sites', { name, ...(host ? { allowedHosts: [host] } : {}) });
    const { siteKey } = created.environment;
    ctx.report?.({
      site: clean(created.site.name),
      siteKey,
      next: 'Run `stephook link` to use it in this project. The site key is public: it goes in pages.',
    });
    ctx.out(
      `${p.green(MARK.ok)} Added ${p.bold(clean(created.site.name))}. Its site key is ${siteKey}.`,
    );
    ctx.out(`  ${p.dim('Run')} ${p.cyan(`stephook link ${siteKey}`)} ${p.dim('to use it here.')}`);
    return;
  }
  if (options.name !== undefined || options.host !== undefined) {
    throw new CliError('--name and --host go with `stephook sites add`.', 2);
  }
  const api = client(ctx, await requireCredential(ctx));
  const me = await api.get<Me>('/me');
  const linked = (await loadProject(ctx.cwd)).config.siteKey ?? null;
  const all = await sitesWithEnvironments(api, me);
  ctx.report?.({
    linked,
    sites: all.map(({ site, environments }) => ({
      id: site.id,
      name: site.name === undefined ? null : clean(site.name),
      environments: environments.map(({ name, siteKey, allowedHosts }) => ({
        name,
        siteKey,
        allowedHosts,
      })),
    })),
  });
  if (all.length === 0) {
    ctx.out('No site yet. Add one with `stephook sites add --name <site name>`.');
  }
  for (const { site, environments } of all) {
    ctx.out(p.bold(clean(site.name ?? site.id)));
    for (const { name, siteKey } of environments) {
      const here = siteKey === linked ? `  ${p.green('linked here')}` : '';
      ctx.out(`  ${clean(name).padEnd(12)}${p.cyan(siteKey)}${here}`);
    }
  }
}
