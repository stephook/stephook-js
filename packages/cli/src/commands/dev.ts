import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { basename } from 'node:path';
import { isLoopback } from '@stephook/protocol';
import { findBundleFile } from '../bundle-file';
import { loadProject } from '../config';
import { bundleOf, projectBundle, pulledSite } from '../local';
import { newestCheck, type Newest } from '../newest';
import { clean, MARK, paint } from '../ui';
import { CliError, type Context } from '../context';

export const DEFAULT_PORT = 4319;
export const BUNDLE_PATH = '/bundle.json';
/** Whether StepHook has something newer than what was pulled. The dev overlay asks. */
export const NEWEST_PATH = '/newest.json';

/** `localhost`, `*.localhost`, `127.0.0.0/8` and `::1`, as the SDK counts them. */
export function isLoopbackOrigin(origin: string): boolean {
  return URL.canParse(origin) && isLoopback(new URL(origin).hostname);
}

/**
 * The pulled file as the SDK reads a bundle: a draft has release number 0 and no publish time, so
 * those are filled in. The content is served as it is.
 */
export function asLocalBundle(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const bundle: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  delete bundle.draft;
  if (typeof bundle.version !== 'number' || bundle.version < 1) bundle.version = 1;
  if (typeof bundle.publishedAt !== 'string') bundle.publishedAt = new Date().toISOString();
  return bundle;
}

export interface DevServer {
  url: string;
  close(): Promise<void>;
}

/** What a request is answered from: a file, and what to call it. */
export interface Source {
  file: string;
  shown: string;
  /** Local drafts, something pulled from StepHook, or a file named with `--file`. */
  from?: ServedFrom['from'];
  /** The site a pulled file is for, from the key in it. */
  site?: (key: unknown) => Promise<{ name?: string; keys?: string[] } | undefined>;
}

/**
 * Where what is served comes from, sent with it as `servedFrom` so that the dev overlay can say so
 * (`packages/sdk/src/dev/overlay.ts`). The SDK reads two things of it, to keep another project's
 * journeys off a page: `from`, because a file named with `--file` may be for any site, and `keys`.
 */
export interface ServedFrom {
  from: 'drafts' | 'pulled' | 'file';
  /** The folder `stephook dev` runs in. */
  project: string;
  /** The site keys of the pulled site's environments: a page with any of them may run it. */
  keys?: string[];
  /** The site's draft, rather than what is published. */
  draft: boolean;
  /** The published release that was pulled. */
  release?: number;
  site?: string;
  environment?: string;
  /** When it was pulled, or the file last written. */
  at: string;
  /** Where to ask whether StepHook has something newer, for what was pulled. */
  newest?: string;
}

async function servedFrom(
  source: Source,
  raw: Record<string, unknown>,
  project: string,
  newest?: string,
): Promise<ServedFrom> {
  const { from = 'file', file } = source;
  // A pull writes the file whole each time, so its age is the pull's.
  const at = (await stat(file)).mtime.toISOString();
  const draft = raw.draft === true;
  if (from !== 'pulled') return { from, project, draft, at };
  const site = await source.site?.(raw.site);
  return {
    from,
    project,
    draft,
    at,
    ...(!draft && typeof raw.version === 'number' ? { release: raw.version } : {}),
    ...(site?.name === undefined ? {} : { site: site.name }),
    ...(site?.keys === undefined ? {} : { keys: site.keys }),
    ...(newest === undefined ? {} : { newest }),
    ...(typeof raw.environment === 'string' ? { environment: raw.environment } : {}),
  };
}

/**
 * Serves a bundle on this machine only. It is found and read again on each request, so a saved
 * draft or a new pull shows at once. Only pages on this machine may read it.
 */
export function startDevServer(options: {
  /** The file to serve now, or why there is none. Without a file or a reason it serves no journeys. */
  source: () => Promise<Source | { none: string } | undefined>;
  /** What the project is called, for another `stephook dev` that finds the port taken. */
  project: string;
  port: number;
  /** Compares what was pulled with what StepHook has. Without it nothing asks StepHook. */
  newest?: (raw: Record<string, unknown>, pulledAt: number) => Promise<Newest>;
}): Promise<DevServer> {
  const text = (res: ServerResponse, status: number, body: string) =>
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(body);
  const respond = async (req: IncomingMessage, res: ServerResponse) => {
    // A page whose own name points at this machine (DNS rebinding) would be same-origin with this
    // server. Only a request for this machine by its own name is answered.
    if (!isLocalHost(req.headers.host)) {
      res.writeHead(421, { 'content-type': 'text/plain' }).end('Only this machine can ask.\n');
      return;
    }
    const origin = req.headers.origin;
    if (origin && isLoopbackOrigin(origin)) {
      res.setHeader('access-control-allow-origin', origin);
    }
    res.setHeader('vary', 'Origin');
    res.setHeader('cache-control', 'no-store');
    // Not through `new URL`: a target such as `//` is no address, and would throw.
    const path = (req.url ?? '/').split('?', 1)[0]!;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'GET' }).end();
      return;
    }
    if (req.method === 'GET' && path === '/') {
      const about = { stephook: 'dev', project: options.project };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(about));
      return;
    }
    if (req.method === 'GET' && path === NEWEST_PATH) {
      // Apart from the bundle, so that a slow answer from StepHook never holds up the page.
      let answer: Newest = {};
      try {
        const source = await options.source();
        if (options.newest && source && 'file' in source && source.from === 'pulled') {
          const raw = JSON.parse(await readFile(source.file, 'utf8')) as Record<string, unknown>;
          answer = await options.newest(raw, (await stat(source.file)).mtimeMs);
        }
      } catch {
        // The bundle's own request says what is wrong with the file.
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
      return;
    }
    if (req.method !== 'GET' || path !== BUNDLE_PATH) {
      res
        .writeHead(404, { 'content-type': 'text/plain' })
        .end(`Not found. The bundle is at ${BUNDLE_PATH}.\n`);
      return;
    }
    try {
      const source = await options.source();
      if (source && 'none' in source) {
        text(res, 404, `${source.none}\n`);
        return;
      }
      const raw: unknown = source ? JSON.parse(await readFile(source.file, 'utf8')) : bundleOf([]);
      const bundle = asLocalBundle(raw);
      const about =
        source && raw && typeof raw === 'object' && !Array.isArray(raw)
          ? {
              servedFrom: await servedFrom(
                source,
                raw as Record<string, unknown>,
                options.project,
                options.newest && `http://${req.headers.host}${NEWEST_PATH}`,
              ),
            }
          : // Nothing is saved yet, but a page of another project can still say whose server this is.
            { servedFrom: { project: options.project } };
      const body = { ...(bundle as object), ...about };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    } catch (error) {
      res
        .writeHead(500, { 'content-type': 'text/plain' })
        .end(`Could not read the journeys: ${(error as Error).message}\n`);
    }
  };
  const server = createServer((req, res) => void respond(req, res));
  return new Promise((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EADDRINUSE') {
        reject(new CliError(`Could not listen on port ${options.port}: ${error.message}`));
        return;
      }
      void whoHas(options.port).then((other) =>
        reject(
          new CliError(
            other === undefined
              ? `Port ${options.port} is in use. Pass another with --port.`
              : `\`stephook dev\` is already running for ${other === options.project ? 'this project' : `the project "${clean(other)}"`}. Stop that one first, or pass another port with --port.`,
            1,
            'port_in_use',
          ),
        ),
      );
    });
    // On this machine only: nothing on the network can read it.
    server.listen(options.port, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : options.port;
      resolve({
        url: `http://localhost:${port}${BUNDLE_PATH}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

/** The project whose `stephook dev` answers on a port, when it is one. */
async function whoHas(port: number): Promise<string | undefined> {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1_000) });
    const about = (await answer.json()) as { stephook?: unknown; project?: unknown };
    return about.stephook === 'dev' && typeof about.project === 'string'
      ? about.project
      : undefined;
  } catch {
    return undefined;
  }
}

export interface DevOptions {
  file?: string | undefined;
  port?: string | undefined;
  /** Resolves when the server should stop. Ctrl+C by default. */
  until?: Promise<void>;
}

/** Serves the local drafts, or what was pulled, to pages on this machine. */
export async function dev(ctx: Context, options: DevOptions): Promise<void> {
  const port = options.port === undefined ? DEFAULT_PORT : Number(options.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new CliError('--port is a number from 0 to 65535.', 2);
  }
  const project = await loadProject(ctx.cwd);
  const found =
    options.file === undefined ? undefined : await findBundleFile(ctx, project, options.file);
  /** Looked up again each time: a draft may be saved, or the site linked, while this runs. */
  const source = async (): Promise<Source | { none: string } | undefined> => {
    if (found) return { file: found.file, shown: found.shown, from: 'file' };
    const now = await loadProject(ctx.cwd);
    const bundle = await projectBundle(ctx, now);
    if (bundle) {
      return bundle.from === 'drafts'
        ? { file: bundle.file, shown: 'your local drafts', from: 'drafts' }
        : {
            file: bundle.file,
            shown: 'the pulled file',
            from: 'pulled',
            site: (key) => pulledSite(ctx, now, key),
          };
    }
    return now.config.siteKey
      ? { none: 'Nothing is pulled yet. Run `stephook pull` or `stephook pull --drafts`.' }
      : undefined;
  };
  const name = basename(project.root);
  const server = await startDevServer({
    source,
    project: name,
    port,
    newest: newestCheck(ctx),
  });
  const p = paint(ctx);
  const first = await source();
  const row = (label: string, value: string) =>
    `  ${p.green(MARK.arrow)}  ${p.bold(label.padEnd(8))}${value}`;
  if (first && 'none' in first) {
    ctx.out(`${p.yellow(MARK.warn)} ${first.none}`);
  } else {
    ctx.out(
      first
        ? `${p.green(MARK.ok)} Serving ${p.bold(first.shown)}`
        : `${p.green(MARK.ok)} Ready. No drafts are saved yet, and the first one shows up as soon as it is.`,
    );
  }
  ctx.out('');
  ctx.out(row('Project', clean(name)));
  ctx.out(row('Bundle', p.cyan(server.url)));
  ctx.out('');
  if (port === DEFAULT_PORT) {
    ctx.out(
      `  ${p.dim('Pages of this project on localhost use it, with no change to your code.')}`,
    );
  } else {
    ctx.out(`  ${p.dim('Point the SDK at it, on a page on this machine:')}`);
    ctx.out(`  ${p.cyan(`stephook.init({ bundleUrl: '${server.url}', debug: true })`)}`);
  }
  ctx.out('');
  ctx.out(
    project.config.siteKey
      ? `  ${p.dim('Only pages on localhost can read it. Run')} ${p.cyan('stephook pull')} ${p.dim('again to update it.')}`
      : `  ${p.dim('Only pages on localhost can read it. Reload the page after a draft changes.')}`,
  );
  ctx.out(`  ${p.dim('Press')} ${p.bold('Ctrl+C')} ${p.dim('to stop.')}`);
  await (options.until ??
    new Promise<void>((resolve) => {
      process.once('SIGINT', () => resolve());
      process.once('SIGTERM', () => resolve());
    }));
  await server.close();
}

/** Whether a `Host` header names this machine: localhost, 127.0.0.1 or [::1], with any port. */
export function isLocalHost(host: string | undefined): boolean {
  if (host === undefined) return false;
  const name = host.replace(/:\d+$/, '').toLowerCase();
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]';
}
