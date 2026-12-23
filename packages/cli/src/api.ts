import { loadProject } from './config';
import { CliError, type Context } from './context';
import { endedMessage, forgetSetup, setupCredential, SETUP_ENDED } from './unclaimed';
import { clean } from './ui';

export const DEFAULT_ORIGIN = 'https://app.stephook.com';

/** The StepHook address: `STEPHOOK_API_URL` (for StepHook's own staging), else production. */
export function origin(ctx: Context): string {
  const value = ctx.env.STEPHOOK_API_URL?.trim();
  if (!value) return DEFAULT_ORIGIN;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CliError(`STEPHOOK_API_URL is not an address: ${value}`);
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new CliError('STEPHOOK_API_URL must use https (http only for localhost).');
  }
  return url.origin;
}

export interface ApiIssue {
  path: (string | number)[];
  code: string;
  message: string;
}

/** An answer from the API that wasn't a success, with its code and issues. */
export class ApiError extends CliError {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
  }
}

/** The token of an unclaimed site: a site `stephook link` made here without an account. */
export interface SetupCredential {
  token: string;
  from: 'setup';
  siteKey: string;
  /** When StepHook deletes the site, unless someone claims it. */
  expiresAt: Date;
}

export type Credential = { token: string; from: 'env' | 'login' } | SetupCredential;

/**
 * `STEPHOOK_TOKEN` wins. Then the setup token of the site named, or of the one this project is
 * linked to: no sign-in can see an unclaimed site. Then the token saved by `stephook login`.
 */
export async function credential(ctx: Context, siteKey?: string): Promise<Credential | undefined> {
  const fromEnv = ctx.env.STEPHOOK_TOKEN?.trim();
  if (fromEnv) return { token: fromEnv, from: 'env' };
  // A config that doesn't load is reported by the command that needs it.
  const linked = siteKey ?? (await loadProject(ctx.cwd).catch(() => undefined))?.config.siteKey;
  const setup = await setupCredential(ctx, linked);
  if (setup) return setup;
  const saved = await ctx.credentials.get(origin(ctx));
  return saved ? { token: saved, from: 'login' } : undefined;
}

export async function requireCredential(ctx: Context, siteKey?: string): Promise<Credential> {
  const found = await credential(ctx, siteKey);
  if (!found) {
    throw new CliError('Not signed in. Run `stephook login`, or set STEPHOOK_TOKEN in CI.');
  }
  return found;
}

/** Shows enough of a token to tell two apart, never the secret part. */
export function mask(token: string): string {
  const prefix = /^[a-z]+_/.exec(token)?.[0] ?? '';
  return `${prefix}…${token.slice(-4)}`;
}

export interface Client {
  get<T>(path: string): Promise<T>;
  send<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<T>;
}

/** How long to wait before asking again whether a setup token has really ended. */
const RECHECK_MS = 2_000;

interface Answer {
  ok: boolean;
  status: number;
  body: unknown;
}

/**
 * Whether an answer says that the setup token has ended. A claim ends the token and removes the
 * holding organization `/me` reads. StepHook may remember the token for a minute after, and then
 * `/me` is what says it is gone. Only the API's own answer counts, not a proxy's.
 */
function saysEnded(answer: Answer, path: string): boolean {
  const code = (answer.body as { code?: string } | undefined)?.code;
  return (
    (answer.status === 401 && code === 'unauthenticated') ||
    (answer.status === 404 && code === 'not_found' && path === '/me')
  );
}

/** Calls `/api/v1` with a bearer token, or with none for the one route that takes no caller. */
export function client(ctx: Context, cred?: Credential): Client {
  const base = `${origin(ctx)}/api/v1`;
  const request = async (
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<Answer> => {
    let response: Response;
    try {
      response = await ctx.fetch(`${base}${path}`, {
        method,
        headers: {
          ...(cred ? { authorization: `Bearer ${cred.token}` } : {}),
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new CliError(`Could not reach ${origin(ctx)}: ${(error as Error).message}`);
    }
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    return { ok: response.ok, status: response.status, body: parsed };
  };
  const call = async <T>(
    method: string,
    path: string,
    body?: unknown,
    extra?: Record<string, string>,
  ): Promise<T> => {
    let answer = await request(method, path, body, extra);
    if (cred?.from === 'setup' && saysEnded(answer, path)) {
      // This is the only copy of the token, and without it nobody can claim the site. So before its
      // time is up, one refusal is not enough to drop it: ask again after a pause.
      let ended = true;
      if (cred.expiresAt.getTime() > Date.now()) {
        await ctx.sleep(RECHECK_MS);
        const again = await request('GET', '/me');
        ended = saysEnded(again, '/me');
        // The token works after all. The refused call did nothing, so it can be sent again.
        if (again.ok) answer = path === '/me' ? again : await request(method, path, body, extra);
      }
      if (ended) {
        await forgetSetup(ctx, cred);
        const signedIn = (await ctx.credentials.get(origin(ctx))) !== undefined;
        throw new ApiError(answer.status, SETUP_ENDED, endedMessage(cred, signedIn));
      }
      if (saysEnded(answer, path)) {
        throw new ApiError(
          answer.status,
          'setup_refused',
          `StepHook refused the setup token of the site ${cred.siteKey}, and could not say that it has ended. The token is kept. Run the command again in a minute.`,
        );
      }
    }
    if (answer.ok) return answer.body as T;
    const error = (answer.body ?? {}) as { code?: string; message?: string; issues?: ApiIssue[] };
    if (answer.status === 401 && cred && cred.from !== 'setup') {
      throw new ApiError(
        401,
        error.code ?? 'unauthorized',
        cred.from === 'env'
          ? 'STEPHOOK_TOKEN was refused: it may have been revoked.'
          : 'Your sign-in has expired or was revoked. Run `stephook login` again.',
      );
    }
    throw new ApiError(
      answer.status,
      error.code ?? `http_${answer.status}`,
      clean(error.message ?? `StepHook answered ${answer.status}.`),
      Array.isArray(error.issues) ? error.issues : [],
    );
  };
  return {
    get: (path) => call('GET', path),
    send: (method, path, body, headers) => call(method, path, body, headers),
  };
}

/** Prints an API error's issues under its message, one per line. */
export function describe(error: unknown): string {
  if (!(error instanceof ApiError) || error.issues.length === 0) return (error as Error).message;
  const lines = error.issues.map((issue) => {
    const where = issue.path.length ? `${issue.path.join('.')}: ` : '';
    return clean(`  ${where}${issue.message} (${issue.code})`);
  });
  return [error.message, ...lines].join('\n');
}

// The shapes the CLI reads, from the API's OpenAPI document. Only the fields used here.

export interface Me {
  principal:
    | { credential: 'session' | 'user_token'; userId: string; role: 'admin' | 'editor' | 'viewer' }
    | {
        credential: 'site_token';
        tokenId: string;
        siteId: string;
        scope: 'read' | 'drafts' | 'register' | 'publish' | 'setup';
      };
  permissions: string[];
  organization: { id: string; name: string; plan: string; limits: { sites: number } };
}

export interface Site {
  id: string;
  name: string;
}

export interface Environment {
  siteId: string;
  name: string;
  siteKey: string;
  allowedHosts: string[];
  liveVersion?: number;
}

export const enc = encodeURIComponent;
