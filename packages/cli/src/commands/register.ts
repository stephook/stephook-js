import { relative } from 'node:path';
import { client, enc, requireCredential } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { scanMarkers } from '../markers/scan';
import { linkedSite } from '../site';
import { mark, style } from '../style';

/** What StepHook keeps per key: the first 20 files, as its elements list shows. */
export const MAX_SOURCES = 20;
export const MAX_ELEMENTS = 2000;

interface Report {
  added: string[];
  seen: number;
  missing: string[];
}

const list = (keys: string[]) => keys.join(', ');

/**
 * Reports the repository's marker keys to the linked site, so the product team can build journeys
 * from them. Only keys, whether each is a row, and relative file paths are sent: no file contents,
 * marker values, absolute paths or repository address.
 */
export async function register(ctx: Context, options: { dryRun?: boolean | undefined }) {
  const project = await loadProject(ctx.cwd);
  const scan = await scanMarkers(project.root);
  const where = relative(ctx.cwd, project.root) || '.';
  ctx.out(
    style.dim(`Searched ${scan.files} files in ${where}: `) +
      `${style.bold(String(scan.keys.length))} marker keys.`,
  );

  if (options.dryRun) {
    for (const { key, repeats, sources } of scan.keys) {
      const files = `${sources.length} file${sources.length === 1 ? '' : 's'}`;
      ctx.out(
        `  ${style.code(key)}${repeats ? style.dim(' (row)') : ''}  ${style.dim(`${files}: ${sources.slice(0, 3).join(', ')}`)}`,
      );
    }
    ctx.out('Nothing was sent (--dry-run).');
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

  const api = client(ctx, await requireCredential(ctx));
  const { site } = await linkedSite(api, project);
  const elements = scan.keys.map(({ key, repeats, sources }) => ({
    key,
    repeats,
    sources: sources.slice(0, MAX_SOURCES),
  }));
  const report = await api.send<Report>('PUT', `/sites/${enc(site.id)}/elements`, { elements });

  const name = site.name ?? 'the site';
  ctx.out(`${mark.ok()} Registered with ${style.bold(name)}.`);
  ctx.out(
    report.added.length
      ? `  ${style.ok('New:')} ${list(report.added.map((key) => style.code(key)))}`
      : style.dim('  Nothing new.'),
  );
  ctx.out(style.dim(`  Unchanged: ${report.seen}`));
  if (report.missing.length) {
    ctx.out(`  ${style.warn('No longer in the source:')} ${list(report.missing)}`);
    ctx.out(style.dim('  StepHook keeps these until someone removes them on the Elements page.'));
  }
}
