import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { ApiError, client, enc, requireCredential } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { linkedSite } from '../site';
import { mark, style } from '../style';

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

/** Adds `.stephook/` to the `.gitignore` beside it, so a pulled file is never committed. */
async function ignore(root: string): Promise<boolean> {
  const path = join(root, '.gitignore');
  const current = existsSync(path) ? await readFile(path, 'utf8') : '';
  const lines = current.split(/\r?\n/).map((line) => line.trim());
  if (
    lines.some((line) => ['.stephook', '.stephook/', '/.stephook', '/.stephook/'].includes(line))
  ) {
    return false;
  }
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  await writeFile(
    path,
    `${current}${separator}# Pulled by \`stephook pull\`. Never commit it.\n.stephook/\n`,
  );
  return true;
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
  const api = client(ctx, await requireCredential(ctx));
  const project = await loadProject(ctx.cwd);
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
  await writeFile(file, `${JSON.stringify(bundle, null, 2)}\n`);
  const ignored = await ignore(project.root);

  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const what = options.drafts ? 'the draft' : `version ${bundle.version}`;
  ctx.out(
    `${mark.ok()} Pulled ${what} of ${site.name ?? 'the site'} (${environment.name}): ${count(bundle.journeys.length, 'journey')}, ` +
      `${count(bundle.catalogs.length, 'catalog')}, ${count(bundle.briefs.length, 'brief')}.`,
  );
  ctx.out(`  Wrote ${style.code(relative(ctx.cwd, file) || file)}.`);
  if (ignored) {
    ctx.out(style.dim('  Added .stephook/ to .gitignore: pulled files are never committed.'));
  }
}
