import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

/**
 * Where the token from `stephook login` is kept, one per StepHook address. The OS keychain where
 * there is one the CLI can use without native code (macOS, and Linux with `secret-tool`), else a
 * file only the user can read.
 */
export interface CredentialStore {
  get(origin: string): Promise<string | undefined>;
  set(origin: string, token: string): Promise<'keychain' | 'file'>;
  delete(origin: string): Promise<boolean>;
}

const SERVICE = 'stephook';

/** `$XDG_CONFIG_HOME/stephook`, `%APPDATA%\stephook` on Windows, else `~/.config/stephook`. */
export function configDir(env: Record<string, string | undefined>, platform = process.platform) {
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, 'stephook');
  if (platform === 'win32' && env.APPDATA) return join(env.APPDATA, 'stephook');
  return join(env.HOME ?? homedir(), '.config', 'stephook');
}

type Tokens = Record<string, { token: string }>;

/** A JSON file, mode 600, in its own directory, mode 700. */
export function fileStore(path: string): CredentialStore {
  const read = async (): Promise<Tokens> => {
    try {
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Tokens) : {};
    } catch {
      return {};
    }
  };
  const write = async (tokens: Tokens) => {
    if (Object.keys(tokens).length === 0) {
      await rm(path, { force: true });
      return;
    }
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, `${JSON.stringify(tokens, null, 2)}\n`, { mode: 0o600 });
    // `mode` applies only when the file is made: an older file may have been looser.
    await chmod(path, 0o600);
  };
  return {
    async get(origin) {
      const entry = (await read())[origin];
      return typeof entry?.token === 'string' ? entry.token : undefined;
    },
    async set(origin, token) {
      await write({ ...(await read()), [origin]: { token } });
      return 'file';
    },
    async delete(origin) {
      const tokens = await read();
      if (!(origin in tokens)) return false;
      delete tokens[origin];
      await write(tokens);
      return true;
    },
  };
}

interface Run {
  (command: string, args: string[], input?: string): Promise<{ ok: boolean; stdout: string }>;
}

const run: Run = (command, args, input) =>
  new Promise((resolve) => {
    if (input === undefined) {
      execFile(command, args, { timeout: 10_000 }, (error, stdout) =>
        resolve({ ok: !error, stdout: String(stdout) }),
      );
      return;
    }
    // The token goes on standard input, never in the arguments, which other users can list.
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: 10_000 });
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.on('error', () => resolve({ ok: false, stdout }));
    child.on('close', (code) => resolve({ ok: code === 0, stdout }));
    child.stdin.end(input);
  });

/** macOS's own tool, by its full path: a `security` earlier on PATH could be anyone's. */
const SECURITY = '/usr/bin/security';

/** The macOS keychain, through the `security` tool. */
export function macKeychain(exec: Run = run): CredentialStore {
  return {
    async get(origin) {
      const { ok, stdout } = await exec(SECURITY, [
        'find-generic-password',
        '-s',
        SERVICE,
        '-a',
        origin,
        '-w',
      ]);
      return ok && stdout.trim() ? stdout.trim() : undefined;
    },
    async set(origin, token) {
      if (!/^[\w.-]+$/.test(token) || /["\\\n]/.test(origin)) throw new Error('unexpected token');
      // `security -i` reads commands from standard input, so the token is never an argument.
      const { ok } = await exec(
        SECURITY,
        ['-i'],
        `add-generic-password -U -s ${SERVICE} -a "${origin}" -l "StepHook CLI" -w ${token}\n`,
      );
      if (!ok) throw new Error('keychain refused');
      return 'keychain';
    },
    async delete(origin) {
      const { ok } = await exec(SECURITY, ['delete-generic-password', '-s', SERVICE, '-a', origin]);
      return ok;
    },
  };
}

/** The Secret Service (GNOME Keyring, KWallet), through `secret-tool` from libsecret. */
export function secretTool(exec: Run = run): CredentialStore {
  const attributes = (origin: string) => ['service', SERVICE, 'account', origin];
  return {
    async get(origin) {
      const { ok, stdout } = await exec('secret-tool', ['lookup', ...attributes(origin)]);
      return ok && stdout.trim() ? stdout.trim() : undefined;
    },
    async set(origin, token) {
      const { ok } = await exec(
        'secret-tool',
        ['store', '--label=StepHook CLI', ...attributes(origin)],
        token,
      );
      if (!ok) throw new Error('keychain refused');
      return 'keychain';
    },
    async delete(origin) {
      const { ok } = await exec('secret-tool', ['clear', ...attributes(origin)]);
      return ok;
    },
  };
}

/**
 * Tries the keychain first and falls back to the file, so a machine with no keyring (a container,
 * a server over SSH) still works. Reading looks in both, and signing out clears both.
 */
export function layered(keychain: CredentialStore | undefined, file: CredentialStore) {
  const store: CredentialStore = {
    async get(origin) {
      return (keychain && (await keychain.get(origin).catch(() => undefined))) ?? file.get(origin);
    },
    async set(origin, token) {
      if (keychain) {
        try {
          const where = await keychain.set(origin, token);
          await file.delete(origin);
          return where;
        } catch {
          // No usable keyring: fall through to the file.
        }
      }
      return file.set(origin, token);
    },
    async delete(origin) {
      const fromKeychain = keychain ? await keychain.delete(origin).catch(() => false) : false;
      const fromFile = await file.delete(origin);
      return fromKeychain || fromFile;
    },
  };
  return store;
}

function onPath(command: string, path = '') {
  return path.split(delimiter).some((dir) => dir && existsSync(join(dir, command)));
}

export async function defaultStore(env: Record<string, string | undefined>) {
  const file = fileStore(join(configDir(env), 'credentials'));
  if (process.platform === 'darwin') return layered(macKeychain(), file);
  if (process.platform === 'linux' && onPath('secret-tool', env.PATH)) {
    return layered(secretTool(), file);
  }
  return layered(undefined, file);
}
