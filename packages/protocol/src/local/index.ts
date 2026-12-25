/**
 * Where a project's drafts and its pulled bundle are kept on this machine: in the user's own data
 * folder, never in the repository. For Node only: the CLI and `@stephook/sdk/testing` both ask here,
 * so they can't disagree about the place. A page never loads it.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
  win32,
} from 'node:path';

type Env = Record<string, string | undefined>;

/** The names a project's config file can have, in the order they are looked for. */
export const CONFIG_FILES: readonly string[] = [
  'stephook.config.ts',
  'stephook.config.mjs',
  'stephook.config.js',
];

/** The bundle a page, `stephook check` and the tests read, inside a project's folder. */
export const BUNDLE_FILE = 'bundle.json';

/** Where earlier releases of the CLI kept the pulled bundle, from the project's root. */
export const OLD_BUNDLE = '.stephook/bundle.json';

/** The site key that a bundle made of local drafts carries, because no site has one yet. */
export const LOCAL_SITE = 'local_drafts';

/**
 * StepHook's data folder: `STEPHOOK_DATA_DIR` if it is set, then `$XDG_DATA_HOME/stephook`, then
 * `%LOCALAPPDATA%\stephook` on Windows and `~/.local/share/stephook` everywhere else.
 */
export function dataDir(env: Env = process.env, platform: string = process.platform): string {
  const path = platform === 'win32' ? win32 : posix;
  const own = env.STEPHOOK_DATA_DIR?.trim();
  if (own) return resolve(own);
  // The standard asks for a relative path here to be ignored.
  const xdg = env.XDG_DATA_HOME?.trim();
  if (xdg && path.isAbsolute(xdg)) return path.join(xdg, 'stephook');
  if (platform === 'win32' && env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, 'stephook');
  return path.join(env.HOME || homedir(), '.local', 'share', 'stephook');
}

/** Whether another user owns the folder, so a config in it could be anyone's. */
function isOthers(dir: string): boolean {
  const uid = process.getuid?.();
  if (uid === undefined) return false; // Windows: folders have no owner id to compare.
  try {
    return statSync(dir).uid !== uid;
  } catch {
    return true;
  }
}

/**
 * Looks for a config file in `cwd` and each folder above it, stopping at a repository's root and
 * at the home folder. A config is code, so the search never offers one from a folder another user
 * owns, such as `/tmp`.
 */
export function findConfig(cwd: string, home: string = homedir()): string | undefined {
  let dir = cwd;
  for (;;) {
    if (isOthers(dir)) return undefined;
    for (const name of CONFIG_FILES) {
      const path = join(dir, name);
      if (existsSync(path)) return path;
    }
    if (existsSync(join(dir, '.git')) || dir === home) return undefined;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** The real path, with the case the disk has, so one folder has one name. */
function real(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
}

/**
 * The repository `dir` is in: the folder git keeps its data in, which all worktrees of a clone
 * share, and the folder of this worktree. Read from the files, so git need not be installed.
 */
function repository(dir: string): { git: string; top: string } | undefined {
  let top = dir;
  for (;;) {
    const dotGit = join(top, '.git');
    try {
      if (statSync(dotGit).isDirectory()) return { git: real(dotGit), top };
      const target = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, 'utf8'))?.[1];
      if (target) {
        const own = isAbsolute(target) ? target : join(top, target);
        let common = own;
        try {
          const shared = readFileSync(join(own, 'commondir'), 'utf8').trim();
          common = isAbsolute(shared) ? shared : join(own, shared);
        } catch {
          // A submodule has no `commondir`: its own folder is the one.
        }
        return { git: real(common), top };
      }
    } catch {
      // No .git here: look in the folder above.
    }
    const parent = dirname(top);
    if (parent === top) return undefined;
    top = parent;
  }
}

/** Where one project's files are on this machine. */
export interface ProjectPlace {
  /** The folder's name: the project's own, then ten characters that tell two of them apart. */
  name: string;
  /** The project's folder in the data folder. It may not exist yet. */
  dir: string;
  /** `project.json`: which folder this is for. */
  info: string;
  /** The folder of drafts, one file each. */
  drafts: string;
  /** The bundle a page, the check and the tests read. */
  bundle: string;
}

/** The place with this name in the data folder. */
export function placeNamed(name: string, env: Env = process.env): ProjectPlace {
  const dir = join(dataDir(env), 'projects', name);
  return {
    name,
    dir,
    info: join(dir, 'project.json'),
    drafts: join(dir, 'drafts'),
    bundle: join(dir, BUNDLE_FILE),
  };
}

/**
 * The place for the project whose root is `root`. Its id comes from the repository's git folder and
 * the project's place inside the repository, so worktrees share one and two sites in one repository
 * don't. Outside a repository it comes from the folder's path. Nothing is written.
 */
export function projectPlace(root: string, env: Env = process.env): ProjectPlace {
  const folder = real(root);
  const repo = repository(folder);
  const inside = repo ? relative(repo.top, folder).split(sep).join('/') : '';
  const id = createHash('sha256')
    .update(repo ? `${repo.git}\n${inside}` : folder)
    .digest('hex')
    .slice(0, 10);
  // A worktree's own folder has another name, so the name is the clone's.
  const named = inside
    ? basename(folder)
    : repo
      ? basename(basename(repo.git) === '.git' ? dirname(repo.git) : repo.git, '.git')
      : basename(folder);
  const slug = named
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return placeNamed(`${slug || 'project'}-${id}`, env);
}

/** The root of the project a command or a test runs in: the folder of its config, or `cwd`. */
export function projectRoot(cwd: string): string {
  const config = findConfig(cwd);
  return config ? dirname(config) : cwd;
}

/**
 * The bundle to read for the project `cwd` is in, or `undefined` when there is none: the one in the
 * data folder, or else the one an earlier release of the CLI left in the repository.
 */
export function findBundle(
  cwd: string,
  env: Env = process.env,
): { file: string; old: boolean } | undefined {
  const root = projectRoot(cwd);
  const { bundle } = projectPlace(root, env);
  if (existsSync(bundle)) return { file: bundle, old: false };
  const old = join(root, OLD_BUNDLE);
  return existsSync(old) ? { file: old, old: true } : undefined;
}
