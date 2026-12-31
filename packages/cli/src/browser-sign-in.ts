import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

type Env = Record<string, string | undefined>;

/**
 * Whether a browser on this computer can come back to the CLI: not over SSH, not in a container or
 * a cloud workspace, and with a screen. Where it can't, the person types a code instead. A wrong
 * "yes" costs a person one more try with `--device-code`.
 */
export function hasBrowser(
  env: Env,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): boolean {
  const elsewhere = [
    ...['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY', 'CI'],
    ...['CODESPACES', 'REMOTE_CONTAINERS', 'GITPOD_WORKSPACE_ID', 'CLAUDE_CODE_REMOTE'],
  ];
  if (elsewhere.some((name) => env[name])) return false;
  if (exists('/.dockerenv') || exists('/run/.containerenv')) return false;
  if (platform === 'darwin' || platform === 'win32') return true;
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

export type Answer = { code: string; verifier: string } | 'denied';

export interface Listener {
  /** The page to open, on this computer. */
  url: string;
  /** What the person decided, once their browser comes back. */
  answer: Promise<Answer>;
  close(): void;
}

const secret = () => randomBytes(32).toString('base64url');

/**
 * Listens on a port of this computer for the browser to come back from StepHook's approval page
 * (RFC 8252). The page sends it there with a code, which only the holder of `verifier` can use, and
 * the `state` made here, so an answer to another sign-in is ignored.
 */
export async function listenForApproval(origin: string, deviceName: string): Promise<Listener> {
  const state = secret();
  const verifier = secret();
  let settle!: (answer: Answer) => void;
  const answer = new Promise<Answer>((resolve) => (settle = resolve));

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const query = url.searchParams;
    const code = query.get('code');
    res.setHeader('connection', 'close');
    res.setHeader('cache-control', 'no-store');
    if (req.method !== 'GET' || url.pathname !== '/callback' || query.get('state') !== state) {
      res.writeHead(404).end();
      return;
    }
    if (code) {
      // StepHook's own page asks for the terms if they are still to accept, and says all is done.
      res.writeHead(303, { location: `${origin}/accept-terms` }).end();
      settle({ code, verifier });
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Nothing was connected. You can close this tab.');
    settle('denied');
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  const query = new URLSearchParams({
    port: String(port),
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    device_name: deviceName,
  });
  return { url: `${origin}/auth/cli?${query.toString()}`, answer, close: () => server.close() };
}
