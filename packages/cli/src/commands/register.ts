import { relative } from 'node:path';
import { client, enc, requireCredential } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { scanMarkers } from '../markers/scan';
import { linkedSite } from '../site';
import { clean, count, MARK, paint, spinner, wrap } from '../ui';

/** What StepHook keeps per key: the first 20 files, as its elements list shows. */
export const MAX_SOURCES = 20;
export const MAX_ELEMENTS = 2000;

interface Report {
  added: string[];
  seen: number;
  missing: string[];
}

/**
 * Reports the repository's marker keys to the linked site, so the product team can build journeys
 * from them. Only keys, whether each is a row, and relative file paths are sent: no file contents,
 * marker values, absolute paths or repository address.
 */
export async function register(ctx: Context, options: { dryRun?: boolean | undefined }) {
  const p = paint(ctx);
  const project = await loadProject(ctx.cwd);
  const searching = spinner(ctx, 'Searching the files git tracks for data-stephook-key…');
  const scan = await scanMarkers(project.root).finally(() => searching.stop());
  const where = relative(ctx.cwd, project.root) || '.';
  const found = `Found ${count(scan.keys.length, 'marker key')} in ${count(scan.files, 'file')} in ${where}`;

  if (options.dryRun) {
    ctx.out(`${p.green(MARK.ok)} ${found}`);
    const width = Math.max(
      0,
      ...scan.keys.map(({ key, repeats }) => key.length + (repeats ? 6 : 0)),
    );
    for (const { key, repeats, sources } of scan.keys) {
      const name = `${key}${repeats ? p.dim(' (row)') : ''}`;
      const pad = ' '.repeat(width - key.length - (repeats ? 6 : 0));
      const files =
        sources.slice(0, 3).join(', ') + (sources.length > 3 ? ` +${sources.length - 3}` : '');
      ctx.out(`  ${p.cyan(name)}${pad}  ${p.dim(files)}`);
    }
    ctx.out(`${p.blue(MARK.info)} Nothing was sent (--dry-run).`);
    return;
  }
  if (scan.keys.length === 0) {
    throw new CliError(
      'Found no data-stephook-key markers, so nothing was sent. Run this in your project folder.',
    );
  }
  if (scan.keys.length > MAX_ELEMENTS) {
    throw new CliError(`Found ${scan.keys.length} keys; a site holds at most ${MAX_ELEMENTS}.`);
  }
  ctx.out(`${p.green(MARK.ok)} ${found}`);

  const api = client(ctx, await requireCredential(ctx));
  const sending = spinner(ctx, 'Reporting them to StepHook…');
  let report: Report;
  let name: string;
  try {
    const { site } = await linkedSite(api, project);
    name = clean(site.name ?? 'the site');
    const elements = scan.keys.map(({ key, repeats, sources }) => ({
      key,
      repeats,
      sources: sources.slice(0, MAX_SOURCES),
    }));
    report = await api.send<Report>('PUT', `/sites/${enc(site.id)}/elements`, { elements });
  } finally {
    sending.stop();
  }

  const summary = [
    report.added.length ? p.green(`${report.added.length} new`) : '0 new',
    `${report.seen} unchanged`,
    ...(report.missing.length ? [p.yellow(`${report.missing.length} gone`)] : []),
  ].join(p.dim(', '));
  ctx.out(`${p.green(MARK.ok)} Registered with ${p.bold(name)}: ${summary}`);
  const list = (mark: string, keys: string[]) =>
    `  ${mark} ${wrap(keys.join(', '), ctx.columns, 4)}`;
  if (report.added.length) ctx.out(list(p.green('+'), report.added));
  if (report.missing.length) {
    ctx.out(list(p.yellow('-'), report.missing));
    ctx.out(
      `  ${p.dim('No longer in the source. StepHook keeps these until someone removes them on the Elements page.')}`,
    );
  }
}
