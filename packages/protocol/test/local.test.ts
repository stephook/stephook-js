import { mkdir, mkdtemp, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { dataDir, findBundle, findConfig, projectPlace } from '../src/local';

describe('the data folder', () => {
  it.each([
    ['darwin', { HOME: '/Users/a' }, '/Users/a/.local/share/stephook'],
    ['linux', { HOME: '/home/a' }, '/home/a/.local/share/stephook'],
    ['linux', { HOME: '/home/a', XDG_DATA_HOME: '/data' }, '/data/stephook'],
    // The standard asks for a relative path to be ignored.
    ['linux', { HOME: '/home/a', XDG_DATA_HOME: 'data' }, '/home/a/.local/share/stephook'],
    ['win32', { LOCALAPPDATA: 'C:\\Users\\a\\Local' }, 'C:\\Users\\a\\Local\\stephook'],
    ['win32', { XDG_DATA_HOME: 'D:\\data', LOCALAPPDATA: 'C:\\L' }, 'D:\\data\\stephook'],
  ])('on %s with %o is %s', (platform, env, expected) => {
    expect(dataDir(env, platform)).toBe(expected);
  });

  it('is STEPHOOK_DATA_DIR when that is set', async () => {
    const own = await mkdtemp(join(tmpdir(), 'stephook-own-'));
    expect(dataDir({ STEPHOOK_DATA_DIR: own, XDG_DATA_HOME: '/data', HOME: '/home/a' })).toBe(own);
  });
});

describe('the place of a project', () => {
  let base: string;
  const env = { STEPHOOK_DATA_DIR: '/data' };
  const id = (root: string) => projectPlace(root, env).name;
  /** A clone, as git lays one out. */
  const clone = async (name: string) => {
    const root = join(base, name);
    await mkdir(join(root, '.git', 'worktrees'), { recursive: true });
    return root;
  };
  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'stephook-place-')));
  });

  it('is named after the project', async () => {
    expect(id(await clone('My Shop'))).toMatch(/^my-shop-[0-9a-f]{10}$/);
  });

  it('is shared by the worktrees of a clone', async () => {
    const root = await clone('shop');
    const own = join(root, '.git', 'worktrees', 'feature');
    await mkdir(own, { recursive: true });
    await writeFile(join(own, 'commondir'), '../..\n');
    const tree = join(base, 'shop-feature');
    await mkdir(join(tree, 'apps', 'web'), { recursive: true });
    await writeFile(join(tree, '.git'), `gitdir: ${own}\n`);
    await mkdir(join(root, 'apps', 'web'), { recursive: true });
    expect(id(tree)).toBe(id(root));
    expect(id(join(tree, 'apps', 'web'))).toBe(id(join(root, 'apps', 'web')));
  });

  it('differs for two projects in one repository, a second clone and a moved folder', async () => {
    const root = await clone('shop');
    await mkdir(join(root, 'a'));
    await mkdir(join(root, 'b'));
    const other = await clone('shop2');
    const ids = [id(root), id(join(root, 'a')), id(join(root, 'b')), id(other)];
    await rename(root, join(base, 'moved'));
    ids.push(id(join(base, 'moved')));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is the same through a link to the folder, and works with no repository', async () => {
    const root = join(base, 'plain');
    await mkdir(root);
    await symlink(root, join(base, 'link'), 'junction');
    expect(id(join(base, 'link'))).toBe(id(root));
  });

  it('gives a submodule a place of its own', async () => {
    const root = await clone('shop');
    await mkdir(join(root, '.git', 'modules', 'site'), { recursive: true });
    await mkdir(join(root, 'site'));
    await writeFile(join(root, 'site', '.git'), 'gitdir: ../.git/modules/site\n');
    expect(id(join(root, 'site'))).not.toBe(id(root));
  });
});

describe('the bundle of a project', () => {
  it('is the one in the data folder, or else the one an earlier CLI left', async () => {
    const root = await mkdtemp(join(tmpdir(), 'stephook-find-'));
    const env = { STEPHOOK_DATA_DIR: await mkdtemp(join(tmpdir(), 'stephook-data-')) };
    await mkdir(join(root, '.git'));
    await mkdir(join(root, 'src', 'deep'), { recursive: true });
    await writeFile(join(root, 'stephook.config.ts'), 'export default {};\n');
    const deep = join(root, 'src', 'deep');
    expect(findConfig(deep)).toBe(join(root, 'stephook.config.ts'));
    expect(findBundle(deep, env)).toBeUndefined();
    await mkdir(join(root, '.stephook'));
    await writeFile(join(root, '.stephook', 'bundle.json'), '{}');
    expect(findBundle(deep, env)).toEqual({
      file: join(root, '.stephook', 'bundle.json'),
      old: true,
    });
    const place = projectPlace(root, env);
    await mkdir(place.dir, { recursive: true });
    await writeFile(place.bundle, '{}');
    expect(findBundle(deep, env)).toEqual({ file: place.bundle, old: false });
  });
});
