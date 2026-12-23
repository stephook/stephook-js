import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { configDir, fileStore, layered, macKeychain, secretTool } from '../src/credentials';

describe('credentials', () => {
  it('keeps tokens per address in a file only the user can read', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stephook-cred-'));
    const path = join(dir, 'stephook', 'credentials');
    const store = fileStore(path);
    expect(await store.set('https://a', 'shu_1')).toBe('file');
    await store.set('https://b', 'shu_2');
    expect(await store.get('https://a')).toBe('shu_1');
    if (process.platform !== 'win32') expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await store.delete('https://a')).toBe(true);
    expect(await store.get('https://a')).toBeUndefined();
    expect(await store.get('https://b')).toBe('shu_2');
  });

  it('uses XDG_CONFIG_HOME, then APPDATA on Windows, then ~/.config', () => {
    expect(configDir({ XDG_CONFIG_HOME: '/x' })).toBe(join('/x', 'stephook'));
    expect(configDir({ APPDATA: 'C:/a' }, 'win32')).toBe(join('C:/a', 'stephook'));
    expect(configDir({ HOME: '/h' }, 'linux')).toBe(join('/h', '.config', 'stephook'));
  });

  it('never passes the token as an argument to the keychain tools', async () => {
    const calls: { command: string; args: string[]; input?: string | undefined }[] = [];
    const exec = async (command: string, args: string[], input?: string) => {
      calls.push({ command, args, input });
      return { ok: true, stdout: '' };
    };
    await macKeychain(exec).set('https://app.stephook.com', 'shu_secret');
    await secretTool(exec).set('https://app.stephook.com', 'shu_secret');
    for (const call of calls) {
      expect(call.args.join(' ')).not.toContain('shu_secret');
      expect(call.input).toContain('shu_secret');
    }
  });

  // On a Mac, and in the Keychain workflow: the real `security` tool and the real keychain.
  it.runIf(process.platform === 'darwin')(
    'keeps a sign-in and a setup token apart in the macOS keychain',
    async () => {
      const keychain = macKeychain();
      const at = `https://cli-test-${process.pid}.example`;
      const site = `${at}#us1_0123456789abcdef`;
      const token = `shp_a-b_c.${Math.floor(Date.now() / 1000)}`;
      try {
        expect(await keychain.set(at, 'shu_1')).toBe('keychain');
        await keychain.set(site, 'shp_old.1');
        await keychain.set(site, token);
        expect(await keychain.get(at)).toBe('shu_1');
        expect(await keychain.get(site)).toBe(token);
        expect(await keychain.delete(site)).toBe(true);
        expect(await keychain.get(site)).toBeUndefined();
        expect(await keychain.get(at)).toBe('shu_1');
      } finally {
        await keychain.delete(site);
        await keychain.delete(at);
      }
    },
  );

  it('falls back to the file when the keychain refuses', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stephook-cred-'));
    const file = fileStore(join(dir, 'credentials'));
    const broken = secretTool(async () => ({ ok: false, stdout: '' }));
    const store = layered(broken, file);
    expect(await store.set('https://a', 'shu_1')).toBe('file');
    expect(await store.get('https://a')).toBe('shu_1');
    expect(await store.delete('https://a')).toBe(true);
  });
});
