import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { OLD_BUNDLE } from '@stephook/protocol/local';
import { ApiError, client, enc, requireCredential, type Client } from '../api';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { hasOldSdk } from '../installed';
import { localDrafts, openPlace, placeOf, readInfo, writeInfo, writeWhole } from '../local';
import { clean, count, fileLine, MARK, paint, spinner, type Paint, type Spinner } from '../ui';
import { linkedSite } from '../site';

interface PulledBundle {
  site?: string;
  version: number;
  configHash: string;
  journeys: unknown[];
  killed?: { site: boolean; journeys: string[] };
  settings?: { journeys?: Record<string, Record<string, unknown>> };
}

/** The bundle with nothing killed and no journey switched off. */
export function everyJourneyOn(bundle: PulledBundle): PulledBundle {
  const journeys = Object.fromEntries(
    Object.entries(bundle.settings?.journeys ?? {}).map(([id, settings]) => {
      const rest = { ...settings };
      delete rest.enabled;
      return [id, rest];
    }),
  );
  return {
    ...bundle,
    killed: { site: false, journeys: [] },
    settings: { ...bundle.settings, journeys },
  };
}

export interface PullOptions {
  drafts?: boolean | undefined;
  /** Write here instead of the project's folder in the home folder. */
  out?: string | undefined;
}

/** Writes the site's live content, or its draft, to the project's folder on this machine. */
export async function pull(ctx: Context, options: PullOptions): Promise<void> {
  const p = paint(ctx);
  const api = client(ctx, await requireCredential(ctx));
  const project = await loadProject(ctx.cwd);
  // With no site linked the local drafts are what the page runs, and a pulled file would hide them.
  const waiting = project.config.siteKey ? [] : await localDrafts(placeOf(ctx, project));
  if (waiting.length > 0 && options.out === undefined) {
    throw new CliError(
      `This project has ${count(waiting.length, 'local draft')} and no linked site. Run \`stephook link\` first, or pass --out to write the pulled file somewhere else.`,
      1,
      'not_linked',
    );
  }
  const spin = spinner(
    ctx,
    options.drafts ? 'Pulling the draft…' : 'Pulling the published version…',
  );
  try {
    return await pullWith(ctx, api, project, options, spin, p);
  } finally {
    spin.stop();
  }
}

async function pullWith(
  ctx: Context,
  api: Client,
  project: Project,
  options: PullOptions,
  spin: Spinner,
  p: Paint,
): Promise<void> {
  const { site, environment, keys } = await linkedSite(api, project);

  const path = `/sites/${enc(site.id)}/environments/${enc(environment.name)}/bundle`;
  let bundle: PulledBundle;
  try {
    bundle = await api.get<PulledBundle>(
      `${path}?${options.drafts ? 'draft=1&' : ''}tools=1&apiTools=1`,
    );
  } catch (error) {
    const notPublished =
      error instanceof ApiError &&
      (error.code === 'not_published' || error.issues.some((i) => i.code === 'not_published'));
    if (notPublished) {
      throw new CliError(
        'Nothing is published yet. `stephook pull --drafts` pulls the draft.',
        1,
        'not_published',
      );
    }
    throw error;
  }

  // A draft is pulled to be tested, so every journey in it is on, whatever the live site says.
  if (options.drafts) bundle = everyJourneyOn(bundle);

  const file =
    options.out === undefined
      ? (await openPlace(ctx, project)).bundle
      : isAbsolute(options.out)
        ? options.out
        : join(ctx.cwd, options.out);
  if (options.out !== undefined) await mkdir(dirname(file), { recursive: true });
  const existed = existsSync(file);
  const content = `${JSON.stringify(bundle, null, 2)}\n`;
  await writeWhole(file, content);
  // Beside the file, which stays as StepHook gave it. The dev overlay shows the name, and the keys
  // say which pages may run it.
  if (options.out === undefined) {
    const place = placeOf(ctx, project);
    await writeInfo(place, {
      ...(await readInfo(place)),
      root: project.root,
      site: {
        key: environment.siteKey,
        keys,
        ...(site.name === undefined ? {} : { name: site.name }),
      },
    });
  }

  const what = options.drafts ? 'the draft' : `version ${bundle.version}`;
  spin.succeed(
    `Pulled ${what} of ${p.bold(clean(site.name ?? 'the site'))} (${clean(environment.name)}): ${count(bundle.journeys.length, 'journey')}.`,
  );
  const near = relative(ctx.cwd, file);
  const shown = !near || near.startsWith('..') ? file : near;
  ctx.out(fileLine(ctx, existed ? 'UPDATE' : 'CREATE', shown, Buffer.byteLength(content)));
  const old = options.out === undefined ? await hasOldSdk(project.root) : undefined;
  if (old) {
    ctx.err(
      `${p.yellow(MARK.warn)} Tests with @stephook/sdk ${old} look for ${OLD_BUNDLE}. Update the SDK, or run this with --out ${OLD_BUNDLE}.`,
    );
  }
  ctx.out(
    `${p.blue(MARK.info)} Next: ${p.cyan('stephook check')} ${p.dim('to test it against your markers, or')} ${p.cyan('stephook dev')} ${p.dim('to serve it.')}`,
  );
  ctx.report?.({
    pulled: options.drafts ? 'draft' : 'published',
    file,
    ...(options.drafts ? {} : { version: bundle.version }),
    journeys: bundle.journeys.length,
    next: 'Run `stephook check`, then `stephook try <journey>`.',
  });
}
