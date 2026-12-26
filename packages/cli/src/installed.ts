import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The version of a package installed in `root` or a folder above it, as Node looks for one. */
export async function versionOf(root: string, name: string): Promise<string | undefined> {
  let dir = root;
  for (;;) {
    const path = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(path)) {
      try {
        return (JSON.parse(await readFile(path, 'utf8')) as { version?: string }).version;
      } catch {
        return undefined;
      }
    }
    const parent = join(dir, '..');
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** The project's SDK, when it is from before 0.9 and so can't read `data-stephook`. */
export async function sdkBeforeMarkers(root: string): Promise<string | undefined> {
  const version = await versionOf(root, '@stephook/sdk');
  const [major, minor] = (version ?? '').split('.').map(Number);
  return version !== undefined && major === 0 && minor! < 9 ? version : undefined;
}

/** Whether the project's SDK is from before local drafts, when files were kept in the repository. */
export async function hasOldSdk(root: string): Promise<string | undefined> {
  const version = await versionOf(root, '@stephook/sdk');
  const [major, minor] = (version ?? '').split('.').map(Number);
  return version !== undefined && major === 0 && minor! < 8 ? version : undefined;
}
