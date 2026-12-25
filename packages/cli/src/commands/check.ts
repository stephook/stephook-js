import { readFile } from 'node:fs/promises';
import { findBundleFile } from '../bundle-file';
import { counts, FORMATS, prompt, sarif, text, type Format } from '../check/format';
import { applyLevels, runChecks } from '../check/rules';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { scanMarkers } from '../markers/scan';

export interface CheckOptions {
  file?: string | undefined;
  format?: string | undefined;
  version: string;
}

/**
 * Checks the local drafts or the pulled file (or one passed with `--file`) and the source's markers against each
 * other. Reads only: it makes no request and writes no file. Returns the exit code.
 */
export async function check(ctx: Context, options: CheckOptions): Promise<number> {
  const format = (options.format ?? 'text') as Format;
  if (!FORMATS.includes(format)) {
    throw new CliError(`--format is one of ${FORMATS.join(', ')}.`, 2);
  }
  const project = await loadProject(ctx.cwd);
  const { file, shown } = await findBundleFile(ctx, project, options.file);
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new CliError(`${shown} is not JSON: ${(error as Error).message}`);
  }

  const scan = await scanMarkers(project.root);
  const findings = applyLevels(
    runChecks(raw, scan, { briefPrefix: project.config.briefPrefix }),
    project.config.checks,
  );
  const passed = !findings.some((finding) => finding.level === 'error');
  if (format === 'json') {
    ctx.report?.({ passed, findings, summary: counts(findings) });
    return passed ? 0 : 1;
  }
  const output =
    format === 'sarif'
      ? sarif(findings, options.version)
      : format === 'prompt'
        ? prompt(findings)
        : text(findings, shown, ctx);
  ctx.out(output);
  return passed ? 0 : 1;
}
