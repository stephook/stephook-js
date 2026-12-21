import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { ApiError, client, enc, requireCredential, type Client } from '../api';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { clean, count, fileLine, MARK, paint, spinner, type Paint, type Spinner } from '../ui';
import { linkedSite } from '../site';

export const PULL_DIR = '.stephook';
export const BUNDLE_FILE = 'bundle.json';

interface PulledBundle {
  version: number;
  configHash: string;
  journeys: unknown[];
  catalogs: unknown[];
  briefs: unknown[];
  killed?: { site: boolean; journeys: string[] };
  settings?: { journeys?: Record<string, Record<string, unknown>> };
}

/**
 * Adds `.stephook/` to the `.gitignore` beside it, so a pulled file is never committed. Returns
 * whether it created or changed the file, or undefined when it was already there.
 */
async function ignore(root: string): Promise<'CREATE' | 'UPDATE' | undefined> {
  const path = join(root, '.gitignore');
  const current = existsSync(path) ? await readFile(path, 'utf8') : '';
  const lines = current.split(/\r?\n/).map((line) => line.trim());
  if (
    lines.some((line) => ['.stephook', '.stephook/', '/.stephook', '/.stephook/'].includes(line))
  ) {
    return undefined;
  }
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  await writeFile(
    path,
    `${current}${separator}# Pulled by \`stephook pull\`. Never commit it.\n.stephook/\n`,
  );
  return current === '' ? 'CREATE' : 'UPDATE';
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

/** Writes the site's live content, or its draft, to `.stephook/bundle.json`. */
export async function pull(ctx: Context, options: { drafts?: boolean | undefined }): Promise<void> {
  const p = paint(ctx);
  const api = client(ctx, await requireCredential(ctx));
  const project = await loadProject(ctx.cwd);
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
  options: { drafts?: boolean | undefined },
  spin: Spinner,
  p: Paint,
): Promise<void> {
  const { site, environment } = await linkedSite(api, project);

  const path = `/sites/${enc(site.id)}/environments/${enc(environment.name)}/bundle`;
  let bundle: PulledBundle;
  try {
    bundle = await api.get<PulledBundle>(options.drafts ? `${path}?draft=1` : path);
  } catch (error) {
    const notPublished =
      error instanceof ApiError &&
      (error.code === 'not_published' || error.issues.some((i) => i.code === 'not_published'));
    if (notPublished) {
      throw new CliError('Nothing is published yet. `stephook pull --drafts` pulls the draft.');
    }
    throw error;
  }

  // A draft is pulled to be tested, so every journey in it is on, whatever the live site says.
  if (options.drafts) bundle = everyJourneyOn(bundle);

  const dir = join(project.root, PULL_DIR);
  await mkdir(dir, { recursive: true });
  const file = join(dir, BUNDLE_FILE);
  const existed = existsSync(file);
  const content = `${JSON.stringify(bundle, null, 2)}\n`;
  await writeFile(file, content);
  const ignored = await ignore(project.root);

  const what = options.drafts ? 'the draft' : `version ${bundle.version}`;
  spin.succeed(
    `Pulled ${what} of ${p.bold(clean(site.name ?? 'the site'))} (${clean(environment.name)}): ${count(bundle.journeys.length, 'journey')}, ` +
      `${count(bundle.catalogs.length, 'catalog')}, ${count(bundle.briefs.length, 'brief')}.`,
  );
  const shown = relative(ctx.cwd, file) || file;
  ctx.out(fileLine(ctx, existed ? 'UPDATE' : 'CREATE', shown, Buffer.byteLength(content)));
  if (ignored) {
    ctx.out(
      `${fileLine(ctx, ignored, relative(ctx.cwd, join(project.root, '.gitignore')) || '.gitignore')} ${p.dim('added .stephook/: pulled files are never committed')}`,
    );
  }
  ctx.out(
    `${p.blue(MARK.info)} Next: ${p.cyan('stephook check')} ${p.dim('to test it against your markers, or')} ${p.cyan('stephook dev')} ${p.dim('to serve it.')}`,
  );
}
