import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { basename } from 'node:path';
import { isLoopback, type SiteBundle } from '@stephook/protocol';
import { validateBundle } from '@stephook/protocol/validate';
import { briefSite, DEFAULT_BRIEF_PREFIX, localBrief, type LocalBrief } from '../briefs';
import { findBundleFile, invalid } from '../bundle-file';
import { forValidation } from '../check/rules';
import { loadProject } from '../config';
import { bundleOf, projectBundle } from '../local';
import { clean, MARK, paint } from '../ui';
import { CliError, type Context } from '../context';

export const DEFAULT_PORT = 4319;
export const BUNDLE_PATH = '/bundle.json';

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
  /** Where briefs are served: add a slug. */
  briefs: string;
  close(): Promise<void>;
}

/** What a request is answered from: a file, and what to call it. */
export interface Source {
  file: string;
  shown: string;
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
  /** Where briefs are served, such as `/steps`. */
  briefPrefix?: string;
  /** The host a brief's links go to. The site's first allowed host by default. */
  host?: string | undefined;
}): Promise<DevServer> {
  const prefix = options.briefPrefix ?? DEFAULT_BRIEF_PREFIX;
  const text = (res: ServerResponse, status: number, body: string) =>
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(body);
  const serveBrief = async (
    req: IncomingMessage,
    res: ServerResponse,
    slug: string,
    site?: string,
  ) => {
    let bundle: SiteBundle;
    try {
      const source = await options.source();
      if (!source || 'none' in source) {
        text(res, 404, `${source?.none ?? 'There are no briefs yet.'}\n`);
        return;
      }
      const raw = JSON.parse(await readFile(source.file, 'utf8')) as Record<string, unknown>;
      const result = validateBundle(forValidation(raw));
      if (!result.ok) {
        text(res, 500, `${invalid(source.shown, result.errors)}\n`);
        return;
      }
      bundle = result.bundle;
      if (site !== undefined && site !== bundle.site) {
        text(res, 404, `Not found. The file is for the site key ${bundle.site}, not ${site}.\n`);
        return;
      }
    } catch (error) {
      text(res, 500, `Could not read the briefs: ${(error as Error).message}\n`);
      return;
    }
    let result: LocalBrief;
    try {
      result = localBrief(bundle, slug, briefSite(bundle, options.host));
    } catch (error) {
      text(res, 500, `${(error as Error).message}\n`);
      return;
    }
    if (result.status === 'missing' || result.status === 'empty') {
      text(res, 404, 'Not found.\n');
    } else if (result.status === 'invalid') {
      const lines = result.errors.map((error) => `  ${error.message} (${error.rule})`);
      text(res, 500, `The brief "${slug}" can't be written:\n${lines.join('\n')}\n`);
    } else {
      // An ETag, as StepHook's own answer has, so a reader can ask again with If-None-Match.
      const etag = `"${createHash('sha256').update(result.markdown).digest('base64url').slice(0, 27)}"`;
      res.setHeader('etag', etag);
      if (req.headers['if-none-match'] === etag) res.writeHead(304).end();
      else text(res, 200, result.markdown);
    }
  };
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
    const slug = path.startsWith(`${prefix}/`) ? path.slice(prefix.length + 1) : undefined;
    if (req.method === 'GET' && slug !== undefined && /^[A-Za-z0-9._~-]+$/.test(slug)) {
      await serveBrief(req, res, slug);
      return;
    }
    // Where brief() in @stephook/sdk/server fetches from, given this server as its endpoint.
    const upstream = /^\/([A-Za-z0-9_-]+)\/briefs\/([A-Za-z0-9._~-]+)$/.exec(path);
    if (req.method === 'GET' && upstream) {
      await serveBrief(req, res, upstream[2]!, upstream[1]!);
      return;
    }
    if (req.method === 'GET' && path === '/') {
      const about = { stephook: 'dev', project: options.project };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(about));
      return;
    }
    if (req.method !== 'GET' || path !== BUNDLE_PATH) {
      res
        .writeHead(404, { 'content-type': 'text/plain' })
        .end(`Not found. The bundle is at ${BUNDLE_PATH}, briefs at ${prefix}/<slug>.\n`);
      return;
    }
    try {
      const source = await options.source();
      if (source && 'none' in source) {
        text(res, 404, `${source.none}\n`);
        return;
      }
      const bundle = asLocalBundle(
        source ? JSON.parse(await readFile(source.file, 'utf8')) : bundleOf([]),
      );
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(bundle));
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
        briefs: `http://localhost:${port}${prefix}/`,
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
  host?: string | undefined;
  /** Resolves when the server should stop. Ctrl+C by default. */
  until?: Promise<void>;
}

async function briefSlugs(file: string): Promise<string[]> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as { briefs?: { slug?: unknown }[] };
    return (raw.briefs ?? []).flatMap(({ slug }) => (typeof slug === 'string' ? [slug] : []));
  } catch {
    return [];
  }
}

/** Serves the local drafts, or what was pulled, to pages on this machine, with the briefs. */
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
    if (found) return found;
    const now = await loadProject(ctx.cwd);
    const bundle = await projectBundle(ctx, now);
    if (bundle) {
      const shown = bundle.from === 'drafts' ? 'your local drafts' : 'the pulled file';
      return { file: bundle.file, shown };
    }
    return now.config.siteKey
      ? { none: 'Nothing is pulled yet. Run `stephook pull` or `stephook pull --drafts`.' }
      : undefined;
  };
  const briefPrefix = project.config.briefPrefix ?? DEFAULT_BRIEF_PREFIX;
  const server = await startDevServer({
    source,
    project: basename(project.root),
    port,
    briefPrefix,
    host: options.host,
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
  ctx.out(row('Bundle', p.cyan(server.url)));
  const slugs = first && 'file' in first ? await briefSlugs(first.file) : [];
  slugs.forEach((slug, index) =>
    ctx.out(row(index === 0 ? 'Briefs' : '', p.cyan(`${server.briefs}${slug}`))),
  );
  ctx.out('');
  if (port === DEFAULT_PORT) {
    ctx.out(`  ${p.dim('Pages on localhost with the SDK use it, with no change to your code.')}`);
  } else {
    ctx.out(`  ${p.dim('Point the SDK at it, on a page on this machine:')}`);
    ctx.out(`  ${p.cyan(`stephook.init({ bundleUrl: '${server.url}', debug: true })`)}`);
  }
  if (slugs.length > 0) {
    ctx.out('');
    ctx.out(`  ${p.dim('Paste a brief into an agent on this machine.')}`);
    if (!options.host) {
      ctx.out(
        `  ${p.dim("Their links go to the site's own host. Pass --host localhost:<port> for your dev server.")}`,
      );
    }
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
