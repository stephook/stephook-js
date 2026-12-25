import { relative } from 'node:path';
import { client, requireCredential, type Environment, type Me } from '../api';
import { isSiteKey, loadProject, writeSiteKey } from '../config';
import { CliError, type Context } from '../context';
import { clean, fileLine, MARK, paint, spinner } from '../ui';
import { sitesWithEnvironments } from '../site';

export interface LinkOptions {
  siteKey?: string | undefined;
  yes?: boolean | undefined;
}

/** Writes a site's key into `stephook.config.ts`, after asking. */
export async function link(ctx: Context, options: LinkOptions): Promise<void> {
  if (options.siteKey !== undefined && !isSiteKey(options.siteKey)) {
    throw new CliError(`Not a site key: ${options.siteKey}`, 2);
  }
  const p = paint(ctx);
  const api = client(ctx, await requireCredential(ctx));
  const spin = spinner(ctx, 'Fetching your sites…');
  let choices: { name?: string | undefined; environment: Environment }[];
  let sites: number;
  try {
    const me = await api.get<Me>('/me');
    const found = await sitesWithEnvironments(api, me);
    sites = found.length;
    choices = found.flatMap(({ site, environments }) =>
      environments.map((environment) => ({ name: site.name, environment })),
    );
  } finally {
    spin.stop();
  }
  // One site with production and staging is still one site: its production key is the default.
  const production = choices.find((choice) => choice.environment.name === 'production');

  let chosen: { name?: string | undefined; environment: Environment } | undefined;
  if (options.siteKey) {
    chosen = choices.find((choice) => choice.environment.siteKey === options.siteKey);
    if (!chosen) throw new CliError(`None of your sites has the key ${options.siteKey}.`);
  } else if (choices.length === 1) {
    chosen = choices[0];
  } else if (choices.length === 0) {
    throw new CliError('Your organization has no site yet. Add one in the dashboard first.');
  } else if (sites === 1 && production && !ctx.interactive) {
    chosen = production;
  } else if (!ctx.interactive) {
    const width = Math.max(...choices.map((choice) => clean(choice.name ?? 'Site').length));
    const rows = choices.map(
      (choice) =>
        `  ${clean(choice.name ?? 'Site').padEnd(width)}  ${clean(choice.environment.name).padEnd(10)}  ${choice.environment.siteKey}`,
    );
    throw new CliError(
      [
        sites === 1
          ? 'Your site has more than one environment. Name one: `stephook link <site key>`.'
          : 'You have more than one site. Name one: `stephook link <site key>`.',
        ...rows,
      ].join('\n'),
      2,
    );
  } else {
    const width = Math.max(...choices.map((choice) => (choice.name ?? 'Site').length));
    chosen = await ctx.prompt.select(
      sites === 1 ? 'Which environment do you want to link?' : 'Which site and environment?',
      choices.map((choice) => ({
        label: `${clean(choice.name ?? 'Site').padEnd(width)}  ${clean(choice.environment.name)}`,
        hint: choice.environment.siteKey,
        value: choice,
      })),
    );
  }

  if (!chosen) throw new CliError('No site chosen.');
  const siteKey = chosen.environment.siteKey;
  const project = await loadProject(ctx.cwd);
  const file = relative(ctx.cwd, project.configPath ?? `${project.root}/stephook.config.ts`);
  if (project.config.siteKey === siteKey) {
    ctx.out(`${p.green(MARK.ok)} Already linked: ${file} has ${siteKey}.`);
    return;
  }
  if (!options.yes) {
    if (!ctx.interactive) {
      throw new CliError(`This writes ${siteKey} to ${file}. Pass --yes to allow it.`, 2);
    }
    const what = project.configPath ? `Set siteKey in ${file}` : `Create ${file}`;
    if (!(await ctx.prompt.confirm(`${what} to ${siteKey}?`, true))) {
      ctx.out('Nothing was written.');
      return;
    }
  }
  await writeSiteKey(project, siteKey);
  ctx.out(fileLine(ctx, project.configPath ? 'UPDATE' : 'CREATE', file));
  ctx.out(
    `${p.green(MARK.ok)} Linked ${p.bold(clean(chosen.name ?? 'the site'))} (${clean(chosen.environment.name)}): ${file} has ${siteKey}.`,
  );
}
