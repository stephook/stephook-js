import { relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  ApiError,
  client,
  enc,
  requireCredential,
  type Client,
  type Environment,
  type Me,
} from '../api';
import { isSiteKey, loadProject, writeSiteKey } from '../config';
import { CliError, type Context } from '../context';
import { checkDraft, dashboardUrl } from '../drafts';
import { localDrafts, placeOf, removeLocalDrafts, type LocalDraft } from '../local';
import { NO_KEY, scanMarkers, setupInSource } from '../markers/scan';
import { clean, count, fileLine, MARK, paint, spinner, withSpinner } from '../ui';
import { sitesWithEnvironments } from '../site';
import { pull } from './pull';
import { reportKeys } from './register';

export interface LinkOptions {
  siteKey?: string | undefined;
  yes?: boolean | undefined;
}

interface Choice {
  id: string;
  name?: string | undefined;
  environment: Environment;
}

/** The site and environment to link: the one named, the only one, or the one the person picks. */
async function chooseSite(
  ctx: Context,
  api: Client,
  named: string | undefined,
  linked: string | undefined,
): Promise<Choice> {
  const spin = spinner(ctx, 'Fetching your sites…');
  let choices: Choice[];
  let sites: number;
  try {
    const me = await api.get<Me>('/me');
    const found = await sitesWithEnvironments(api, me);
    sites = found.length;
    choices = found.flatMap(({ site, environments }) =>
      environments.map((environment) => ({ id: site.id, name: site.name, environment })),
    );
  } finally {
    spin.stop();
  }
  const byKey = (key: string) => choices.find((choice) => choice.environment.siteKey === key);
  if (named !== undefined) {
    const chosen = byKey(named);
    if (!chosen) throw new CliError(`None of your sites has the key ${named}.`);
    return chosen;
  }
  // Linked already, with drafts still to upload: they go to that site.
  const current = linked === undefined ? undefined : byKey(linked);
  if (current) return current;
  if (choices.length === 1) return choices[0]!;
  if (choices.length === 0) {
    throw new CliError(
      'Your organization has no site yet. Add one with `stephook sites add --name <site name>`.',
      1,
      'no_site',
    );
  }
  // One site with production and staging is still one site: its production key is the default.
  const production = choices.find((choice) => choice.environment.name === 'production');
  if (sites === 1 && production && !ctx.interactive) return production;
  const width = Math.max(...choices.map((choice) => clean(choice.name ?? 'Site').length));
  if (!ctx.interactive) {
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
      'choose_site',
    );
  }
  return ctx.prompt.select(
    sites === 1 ? 'Which environment do you want to link?' : 'Which site and environment?',
    choices.map((choice) => ({
      label: `${clean(choice.name ?? 'Site').padEnd(width)}  ${clean(choice.environment.name)}`,
      hint: choice.environment.siteKey,
      value: choice,
    })),
  );
}

const named = ({ id }: LocalDraft) => `the journey "${id}"`;

const pathOf = (siteId: string, { id }: LocalDraft) =>
  `/sites/${enc(siteId)}/draft/journey/${enc(id)}`;

/** What StepHook holds under a draft's id now, or `undefined`. */
async function held(api: Client, siteId: string, draft: LocalDraft): Promise<unknown> {
  try {
    return (await api.get<{ body: unknown }>(pathOf(siteId, draft))).body;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

const taken = (drafts: LocalDraft[]) =>
  new CliError(
    `The site already has ${drafts.map(named).join(' and ')}, and it is different. ` +
      'Nothing was changed there. Save yours under another id with `stephook drafts save`, remove the old one with `stephook drafts remove <id>`, and run `stephook link` again.',
    1,
    'draft_exists',
  );

/** The drafts that still have to go to the site. It stops when one would replace something else. */
async function toUpload(api: Client, siteId: string, drafts: LocalDraft[]): Promise<LocalDraft[]> {
  const bad = drafts.find(({ document }) => checkDraft(document).length > 0);
  if (bad) {
    throw new CliError(
      `${named(bad).replace('the', 'The')} is not valid, so nothing was uploaded. Run \`stephook check\` to see what is wrong with it.`,
      1,
      'invalid',
    );
  }
  const bodies = await Promise.all(drafts.map((draft) => held(api, siteId, draft)));
  const clash = drafts.filter(
    ({ document }, index) =>
      bodies[index] !== undefined && !isDeepStrictEqual(bodies[index], document),
  );
  if (clash.length > 0) throw taken(clash);
  return drafts.filter((_, index) => bodies[index] === undefined);
}

async function upload(api: Client, siteId: string, draft: LocalDraft): Promise<void> {
  try {
    await api.send(
      'PUT',
      pathOf(siteId, draft),
      { body: draft.document, revision: 0 },
      { 'stephook-origin': 'agent' },
    );
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409)) throw error;
    // Someone saved under this id since the look above, or this upload got there and its answer
    // was lost.
    if (!isDeepStrictEqual(await held(api, siteId, draft), draft.document)) throw taken([draft]);
  }
}

/**
 * Links the project to a site: writes the site's key into `stephook.config.ts` and uploads the
 * drafts kept on this machine, after asking once for both. The drafts are removed here only when
 * StepHook has them all. Run it again after a failure and it goes on from where it stopped.
 */
export async function link(ctx: Context, options: LinkOptions): Promise<void> {
  if (options.siteKey !== undefined && !isSiteKey(options.siteKey)) {
    throw new CliError(`Not a site key: ${options.siteKey}`, 2);
  }
  const p = paint(ctx);
  const api = client(ctx, await requireCredential(ctx));
  const project = await loadProject(ctx.cwd);
  const at = placeOf(ctx, project);
  const drafts = await localDrafts(at);
  const linked = project.config.siteKey;
  const chosen = await chooseSite(
    ctx,
    api,
    options.siteKey,
    drafts.length > 0 ? linked : undefined,
  );
  const { siteKey } = chosen.environment;
  const site = clean(chosen.name ?? 'the site');
  const file = relative(ctx.cwd, project.configPath ?? `${project.root}/stephook.config.ts`);
  const about = { siteKey, site, environment: chosen.environment.name, config: file };
  if (linked === siteKey && drafts.length === 0) {
    ctx.report?.({ linked: true, ...about, uploaded: [] });
    ctx.out(`${p.green(MARK.ok)} Already linked: ${file} has ${siteKey}.`);
    return;
  }

  const waiting = await toUpload(api, chosen.id, drafts);
  if (!options.yes) {
    const what = [
      ...(linked === siteKey ? [] : [`write ${siteKey} to ${file}`]),
      ...(waiting.length > 0
        ? [
            `upload ${waiting.map(named).join(', ')} to ${site}, switched off, with your marker keys`,
          ]
        : []),
    ].join(' and ');
    if (!ctx.interactive) {
      throw new CliError(
        `This will ${what || 'remove the drafts here that StepHook already has'}. Pass --yes to allow it.`,
        2,
        'needs_yes',
      );
    }
    const question = what
      ? `${what[0]!.toUpperCase()}${what.slice(1)}?`
      : 'StepHook has these drafts already. Remove the copies on this machine?';
    if (!(await ctx.prompt.confirm(question, true))) {
      ctx.report?.({ linked: linked !== undefined, uploaded: [] });
      ctx.out('Nothing was written.');
      return;
    }
  }

  if (drafts.length > 0) {
    const scan = await scanMarkers(project.root);
    await withSpinner(ctx, 'Uploading your drafts…', async () => {
      if (scan.keys.length > 0) await reportKeys(api, chosen.id, scan);
      for (const draft of waiting) await upload(api, chosen.id, draft);
    });
  }
  if (linked !== siteKey) {
    await writeSiteKey(project, siteKey);
    ctx.out(fileLine(ctx, project.configPath ? 'UPDATE' : 'CREATE', file));
  }
  ctx.out(
    `${p.green(MARK.ok)} Linked ${p.bold(site)} (${clean(chosen.environment.name)}): ${file} has ${siteKey}.`,
  );
  // The key does nothing until the page passes it on. The link is made, so a failed look is no error.
  const { keylessInits } = await setupInSource(project.root).catch(() => ({ keylessInits: [] }));
  const warnings = keylessInits.map((at) => `${clean(at.file)}:${at.line} ${NO_KEY}`);
  for (const warning of warnings) ctx.err(`${p.yellow(MARK.warn)} ${warning}`);
  if (drafts.length === 0) {
    ctx.report?.({ linked: true, ...about, uploaded: [], warnings });
    return;
  }

  await removeLocalDrafts(at, drafts);
  const uploaded = drafts.map(({ id }) => ({
    id,
    dashboardUrl: dashboardUrl(ctx, chosen.id, id),
  }));
  ctx.out(
    `${p.green(MARK.ok)} Uploaded ${count(uploaded.length, 'draft')}, switched off. Your product team reviews and publishes them:`,
  );
  for (const { id, dashboardUrl: url } of uploaded) ctx.out(`  ${p.cyan(id)}  ${url}`);
  // The page on this machine goes on running them, now from StepHook's copy.
  let pulled = true;
  try {
    await pull({ ...ctx, out: () => {}, live: undefined, report: undefined }, { drafts: true });
  } catch {
    pulled = false;
    ctx.err(
      `${p.yellow(MARK.warn)} The drafts are uploaded, but could not be pulled back. Run \`stephook pull --drafts\` to go on testing them here.`,
    );
  }
  ctx.report?.({
    linked: true,
    ...about,
    uploaded,
    pulled,
    warnings,
    next: 'Show the person each dashboardUrl. Someone on the product team reviews each draft, switches it on and publishes it.',
  });
}
