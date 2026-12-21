import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { bundleFile } from '../bundle-file';
import { FORMATS, json, prompt, sarif, text, type Format } from '../check/format';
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
 * Checks the pulled file (or one passed with `--file`) and the source's markers against each
 * other. Reads only: it makes no request and writes no file. Returns the exit code.
 */
export async function check(ctx: Context, options: CheckOptions): Promise<number> {
  const format = (options.format ?? 'text') as Format;
  if (!FORMATS.includes(format)) {
    throw new CliError(`--format is one of ${FORMATS.join(', ')}.`, 2);
  }
  const project = await loadProject(ctx.cwd);
  const path = bundleFile(
    ctx,
    project,
    options.file,
    'Nothing to check yet. Run `stephook pull` first, or pass a file with --file.',
  );
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new CliError(`${relative(ctx.cwd, path)} is not JSON: ${(error as Error).message}`);
  }

  const scan = await scanMarkers(project.root);
  const findings = applyLevels(
    runChecks(raw, scan, { briefPrefix: project.config.briefPrefix }),
    project.config.checks,
  );
  const shown = relative(ctx.cwd, path);
  const checked = !shown || shown.startsWith('..') ? path : shown;
  const output =
    format === 'json'
      ? json(findings)
      : format === 'sarif'
        ? sarif(findings, options.version)
        : format === 'prompt'
          ? prompt(findings)
          : text(findings, checked, ctx);
  ctx.out(output);
  return findings.some((finding) => finding.level === 'error') ? 1 : 0;
}
