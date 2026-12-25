import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type { SiteBundle } from '@stephook/protocol';
import { OLD_BUNDLE } from '@stephook/protocol/local';
import { validateBundle } from '@stephook/protocol/validate';
import { forValidation } from './check/rules';
import type { Project } from './config';
import { CliError, type Context } from './context';
import { projectBundle, type ProjectBundle } from './local';

export interface FoundBundle {
  file: string;
  from: ProjectBundle['from'] | 'file';
  /** What to call it in a message: a path, `your local drafts` or `the pulled file`. */
  shown: string;
}

const SHOWN = { drafts: 'your local drafts', pulled: 'the pulled file', old: OLD_BUNDLE } as const;

/** Said when a project has nothing to read yet. */
export function nothingYet(project: Project): CliError {
  return project.config.siteKey
    ? new CliError(
        'Nothing is pulled yet. Run `stephook pull`, or `stephook pull --drafts` for the draft, or pass a file with --file.',
        1,
        'nothing_pulled',
      )
    : new CliError(
        'No drafts are saved yet. Save one with `stephook drafts save <file>`, or pass a file with --file.',
        1,
        'no_draft',
      );
}

/** The file a command reads: the one passed with `--file`, or the project's own. */
export async function findBundleFile(
  ctx: Context,
  project: Project,
  file: string | undefined,
): Promise<FoundBundle> {
  if (file !== undefined) {
    const path = isAbsolute(file) ? file : join(ctx.cwd, file);
    if (!existsSync(path)) throw new CliError(`No file at ${file}.`, 1, 'no_file');
    const near = relative(ctx.cwd, path);
    return { file: path, from: 'file', shown: !near || near.startsWith('..') ? path : near };
  }
  const found = await projectBundle(ctx, project);
  if (!found) throw nothingYet(project);
  if (found.from === 'old') {
    ctx.err(
      `Reading ${OLD_BUNDLE}, which an earlier version of the CLI wrote. Run \`stephook pull\` again: it keeps the file in your home folder now.`,
    );
  }
  return { ...found, shown: SHOWN[found.from] };
}

/** What is wrong with a file, briefly: the first few errors, and where to see them all. */
export function invalid(shown: string, errors: { path: string; message: string }[]): string {
  const first = errors.slice(0, 5).map(({ path, message }) => `  ${message} (${path})`);
  const more = errors.length > 5 ? [`  …and ${errors.length - 5} more.`] : [];
  return [`${shown} is not valid:`, ...first, ...more, 'Run `stephook check` for details.'].join(
    '\n',
  );
}

/** Reads a bundle file and checks it, as `stephook check` would. */
export async function loadBundle({ file, shown }: Omit<FoundBundle, 'from'>): Promise<SiteBundle> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new CliError(`${shown} is not JSON: ${(error as Error).message}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CliError(`${shown} is not a site bundle.`);
  }
  const result = validateBundle(forValidation(raw as Record<string, unknown>));
  if (!result.ok) throw new CliError(invalid(shown, result.errors), 1, 'invalid');
  return result.bundle;
}
