import { relative } from 'node:path';
import { variableNamePattern } from '@stephook/protocol';
import { ApiError, client, enc, requireCredential, type Client } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { scanMarkers, type ScanResult } from '../markers/scan';
import { linkedSite } from '../site';
import { clean, count, MARK, paint, spinner, wrap } from '../ui';

/** What StepHook keeps per key: the first 20 files, as its elements list shows. */
export const MAX_SOURCES = 20;
export const MAX_ELEMENTS = 2000;
export const MAX_VARIABLES = 200;

interface Report {
  added: string[];
  seen: number;
  missing: string[];
}

/** The variables a journey can use: the rest have a name the format doesn't allow. */
const usable = (scan: ScanResult) =>
  scan.variables.filter(({ name }) => variableNamePattern.test(name));

/**
 * Sends a scan's marker keys and variable names to a site. The variables' report is `undefined` from
 * a StepHook that keeps none.
 */
export async function reportKeys(
  api: Client,
  siteId: string,
  scan: ScanResult,
): Promise<{ elements: Report; variables: Report | undefined }> {
  const variables = usable(scan);
  if (scan.keys.length > MAX_ELEMENTS) {
    throw new CliError(`Found ${scan.keys.length} keys; a site holds at most ${MAX_ELEMENTS}.`);
  }
  if (variables.length > MAX_VARIABLES) {
    throw new CliError(
      `Found ${variables.length} variables; a site holds at most ${MAX_VARIABLES}.`,
    );
  }
  const elements = await api.send<Report>('PUT', `/sites/${enc(siteId)}/elements`, {
    elements: scan.keys.map(({ key, repeats, sources }) => ({
      key,
      repeats,
      sources: sources.slice(0, MAX_SOURCES),
    })),
  });
  const ofVariables = await api
    .send<Report>('PUT', `/sites/${enc(siteId)}/variables`, {
      variables: variables.map(({ name, sources }) => ({
        name,
        sources: sources.slice(0, MAX_SOURCES),
      })),
    })
    .catch((error: unknown) => {
      // A StepHook that keeps no variables yet. The keys are reported all the same.
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    });
  return { elements, variables: ofVariables };
}

const foundVariables = (total: number) => `Found ${count(total, 'variable')} the page sets`;

/**
 * Reports the repository's marker keys to the linked site, so the product team can build journeys
 * from them, and the names of the variables the source sets. Only keys, whether each is a row,
 * names and relative file paths are sent: no file contents, marker values, absolute paths or
 * repository address, and never what a variable is set to.
 */
export async function register(ctx: Context, options: { dryRun?: boolean | undefined }) {
  const p = paint(ctx);
  const project = await loadProject(ctx.cwd);
  const searching = spinner(ctx, 'Searching the files git tracks for data-stephook-key…');
  const scan = await scanMarkers(project.root).finally(() => searching.stop());
  const where = relative(ctx.cwd, project.root) || '.';
  const variables = usable(scan);
  const listed = {
    keys: scan.keys.map(({ key, repeats, sources }) => ({ key, repeats, sources })),
    variables: variables.map(({ name }) => name),
  };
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
    if (variables.length > 0) ctx.out(`${p.green(MARK.ok)} ${foundVariables(variables.length)}`);
    for (const { name, sources } of variables) {
      ctx.out(`  ${p.cyan(name)}  ${p.dim(sources.join(', '))}`);
    }
    ctx.out(`${p.blue(MARK.info)} Nothing was sent (--dry-run).`);
    ctx.report?.({ sent: false, ...listed });
    return;
  }
  if (scan.keys.length === 0) {
    throw new CliError(
      'Found no data-stephook-key markers, so nothing was sent. Run this in your project folder.',
      1,
      'no_markers',
    );
  }
  ctx.out(`${p.green(MARK.ok)} ${found}`);
  if (variables.length > 0) ctx.out(`${p.green(MARK.ok)} ${foundVariables(variables.length)}`);

  const api = client(ctx, await requireCredential(ctx));
  const sending = spinner(ctx, 'Reporting them to StepHook…');
  let report: Report;
  let ofVariables: Report | undefined;
  let name: string;
  try {
    const { site } = await linkedSite(api, project);
    name = clean(site.name ?? 'the site');
    ({ elements: report, variables: ofVariables } = await reportKeys(api, site.id, scan));
  } finally {
    sending.stop();
  }

  ctx.report?.({
    sent: true,
    site: name,
    ...listed,
    added: report.added,
    unchanged: report.seen,
    gone: report.missing,
  });
  const summary = (of: Report) =>
    [
      of.added.length ? p.green(`${of.added.length} new`) : '0 new',
      `${of.seen} unchanged`,
      ...(of.missing.length ? [p.yellow(`${of.missing.length} gone`)] : []),
    ].join(p.dim(', '));
  const list = (mark: string, names: string[]) =>
    `  ${mark} ${wrap(names.join(', '), ctx.columns, 4)}`;
  const changes = (of: Report, page: string) => {
    if (of.added.length) ctx.out(list(p.green('+'), of.added));
    if (of.missing.length) {
      ctx.out(list(p.yellow('-'), of.missing));
      ctx.out(
        `  ${p.dim(`No longer in the source. StepHook keeps these until someone removes them on the ${page} page.`)}`,
      );
    }
  };
  ctx.out(`${p.green(MARK.ok)} Registered with ${p.bold(name)}: ${summary(report)}`);
  changes(report, 'Elements');
  if (ofVariables && (variables.length > 0 || ofVariables.missing.length > 0)) {
    ctx.out(`${p.green(MARK.ok)} Variables: ${summary(ofVariables)}`);
    changes(ofVariables, 'Elements');
  } else if (!ofVariables && variables.length > 0) {
    ctx.out(`${p.blue(MARK.info)} StepHook doesn't keep variables yet, so they were not reported.`);
  }
}
