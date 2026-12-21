import { relative } from 'node:path';
import { client, requireCredential, type Environment, type Me } from '../api';
import { isSiteKey, loadProject, writeSiteKey } from '../config';
import { choose, CliError, confirm, type Context } from '../context';
import { cmd, mark, style } from '../style';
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
  const api = client(ctx, await requireCredential(ctx));
  const me = await api.get<Me>('/me');
  const choices = (await sitesWithEnvironments(api, me)).flatMap(({ site, environments }) =>
    environments.map((environment) => ({ name: site.name, environment })),
  );

  let chosen: { name?: string | undefined; environment: Environment } | undefined;
  if (options.siteKey) {
    chosen = choices.find((choice) => choice.environment.siteKey === options.siteKey);
    if (!chosen) throw new CliError(`None of your sites has the key ${options.siteKey}.`);
  } else if (choices.length === 1) {
    chosen = choices[0];
  } else if (choices.length === 0) {
    throw new CliError('Your organization has no site yet. Add one in the dashboard first.');
  } else if (!ctx.interactive) {
    throw new CliError('You have more than one site. Name one: `stephook link <site key>`.', 2);
  } else {
    const width = Math.max(
      ...choices.map((choice) => `${choice.name ?? 'Site'} (${choice.environment.name})`.length),
    );
    const key = await choose(
      ctx,
      'Which site is this project?',
      choices.map((choice) => ({
        value: choice.environment.siteKey,
        name: `${`${choice.name ?? 'Site'} (${choice.environment.name})`.padEnd(width)}  ${style.dim(choice.environment.siteKey)}`,
      })),
    );
    chosen = choices.find((choice) => choice.environment.siteKey === key);
    if (!chosen) throw new CliError('No site chosen.');
  }

  if (!chosen) throw new CliError('No site chosen.');
  const siteKey = chosen.environment.siteKey;
  const project = await loadProject(ctx.cwd);
  const file = relative(ctx.cwd, project.configPath ?? `${project.root}/stephook.config.ts`);
  if (project.config.siteKey === siteKey) {
    ctx.out(`${mark.ok()} Already linked: ${style.code(file)} has ${siteKey}.`);
    return;
  }
  if (!options.yes) {
    if (!ctx.interactive) {
      throw new CliError(`This writes ${siteKey} to ${file}. Pass --yes to allow it.`, 2);
    }
    const what = project.configPath ? `Set siteKey in ${file}` : `Create ${file}`;
    if (!(await confirm(ctx, `${what} to ${siteKey}?`, Boolean(ctx.prompts)))) {
      ctx.out('Nothing was written.');
      return;
    }
  }
  await writeSiteKey(project, siteKey);
  ctx.out(
    `${mark.ok()} Linked ${style.bold(chosen.name ?? 'the site')} (${chosen.environment.name}): ${style.code(file)} has ${siteKey}.`,
  );
  ctx.out(style.dim(`  Next: run ${cmd('stephook register')} to send your markers.`));
}
