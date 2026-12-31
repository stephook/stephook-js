import { execFile } from 'node:child_process';

/** What git prints, or `undefined` when it fails or is not installed. */
export const git = (cwd: string, args: string[]) =>
  new Promise<string | undefined>((resolve) => {
    execFile('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) =>
      resolve(error ? undefined : stdout),
    );
  });

/** Whether `dir` is in a git repository, whose files git can list. */
export async function isInRepository(dir: string): Promise<boolean> {
  return (await git(dir, ['rev-parse', '--show-toplevel'])) !== undefined;
}

/**
 * The files of the whole repository with changes that are not committed, new files included, or
 * `undefined` when `dir` is in no repository.
 */
export async function uncommitted(dir: string): Promise<string[] | undefined> {
  // A person's own settings may hide new files, and a lock could get in the way of their git.
  const status = await git(dir, [
    '--no-optional-locks',
    'status',
    '--porcelain',
    '--untracked-files=normal',
  ]);
  return status
    ?.split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3));
}
