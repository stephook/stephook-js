import { originOf } from '@stephook/protocol';
import { briefSite, DEFAULT_BRIEF_PREFIX, localBrief } from '../briefs';
import { findBundleFile, loadBundle } from '../bundle-file';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import {
  compareLlms,
  LLMS_GUIDANCE,
  LLMS_HEADING,
  llmsEntries,
  llmsLine,
  secretTest,
  type LlmsComparison,
  type LlmsSkipped,
} from '../llms';
import { scanMarkers } from '../markers/scan';

export interface BriefOptions {
  slug?: string | undefined;
  file?: string | undefined;
  host?: string | undefined;
  llms?: boolean | undefined;
}

export interface LlmsReport {
  /** Where the site serves briefs. */
  prefix: string;
  /** The host the lines link to. */
  host: string;
  /** One line for each brief the site serves, in the file's order. */
  lines: string[];
  /** Briefs the site doesn't serve, and why. */
  skipped: LlmsSkipped[];
  /** A section to add when the file has none, with the suggested heading. */
  section: string;
  /** Each llms.txt in the project, against the briefs. */
  files: ({ file: string } & LlmsComparison)[];
  guidance: string;
}

/**
 * The lines for llms.txt, and how each llms.txt in the project differs from them. Reads only: it
 * writes no file and makes no request.
 */
export async function llmsReport(
  ctx: Context,
  options: { file?: string | undefined; host?: string | undefined },
): Promise<LlmsReport> {
  const project = await loadProject(ctx.cwd);
  const found = await findBundleFile(ctx, project, options.file);
  const bundle = await loadBundle(found);
  const prefix = project.config.briefPrefix ?? DEFAULT_BRIEF_PREFIX;
  const site = briefSite(bundle, options.host);
  const { entries, skipped } = llmsEntries(bundle, site, prefix);
  const lines = entries.map((entry) => llmsLine(entry, originOf(site.host)));
  const scan = await scanMarkers(project.root);
  const isSecret = secretTest(
    new Set(scan.keys.filter(({ secret }) => secret).map(({ key }) => key)),
  );
  const hosts = [...new Set([...(bundle.allowedHosts ?? []), site.host])];
  return {
    prefix,
    host: site.host,
    lines,
    skipped,
    section: lines.length > 0 ? [LLMS_HEADING, '', ...lines].join('\n') : '',
    files: scan.llmsTxt.map(({ file, text }) => ({
      file,
      ...compareLlms(text, entries, { prefix, hosts, journeys: bundle.journeys, isSecret }),
    })),
    guidance: LLMS_GUIDANCE,
  };
}

/**
 * Prints one brief as the site would serve it, written from the pulled file. With no slug, lists
 * the briefs. Reads only: it makes no request.
 */
export async function brief(ctx: Context, options: BriefOptions): Promise<number> {
  const project = await loadProject(ctx.cwd);
  const found = await findBundleFile(ctx, project, options.file);
  if (options.llms) {
    if (options.slug !== undefined)
      throw new CliError('--llms lists every brief: leave out the slug.', 2);
    const report = await llmsReport(ctx, options);
    ctx.report?.(report);
    if (report.lines.length === 0) {
      ctx.out('The site serves no brief yet, so llms.txt needs no line for StepHook.');
    } else {
      for (const line of report.lines) ctx.out(line);
    }
    for (const { slug, reason } of report.skipped) ctx.err(`Left out "${slug}": ${reason}`);
    return 0;
  }
  const bundle = await loadBundle(found);
  if (options.slug === undefined) {
    ctx.report?.({ briefs: bundle.briefs.map(({ slug, title }) => ({ slug, title })) });
    if (bundle.briefs.length === 0) {
      ctx.out('The file has no briefs. Briefs are written in the StepHook dashboard.');
      return 0;
    }
    const width = Math.max(...bundle.briefs.map(({ slug }) => slug.length));
    for (const each of bundle.briefs) ctx.out(`${each.slug.padEnd(width)}  ${each.title}`);
    return 0;
  }
  const result = localBrief(bundle, options.slug, briefSite(bundle, options.host));
  switch (result.status) {
    case 'missing':
      throw new CliError(
        `No brief has the slug "${options.slug}". Run \`stephook brief\` for the list.`,
      );
    case 'empty':
      throw new CliError(
        `Every journey the brief "${options.slug}" names is stopped or switched off, so the site serves no brief there.`,
      );
    case 'invalid':
      ctx.report?.({ slug: options.slug, written: false, errors: result.errors });
      ctx.err(`The brief "${options.slug}" can't be written:`);
      for (const error of result.errors) ctx.err(`  ${error.message} (${error.rule})`);
      return 1;
    case 'ok':
      ctx.report?.({ slug: options.slug, written: true, markdown: result.markdown });
      ctx.out(result.markdown.replace(/\n$/, ''));
      return 0;
  }
}
