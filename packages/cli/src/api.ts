import { CliError, type Context } from './context';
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
    code: string,
    message: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message, 1, code);
  }
}

export type Credential = { token: string; from: 'env' | 'login' };

/** `STEPHOOK_TOKEN` wins over the token saved by `stephook login`. */
export async function credential(ctx: Context): Promise<Credential | undefined> {
  const fromEnv = ctx.env.STEPHOOK_TOKEN?.trim();
  if (fromEnv) return { token: fromEnv, from: 'env' };
  const saved = await ctx.credentials.get(origin(ctx));
  return saved ? { token: saved, from: 'login' } : undefined;
}

export async function requireCredential(ctx: Context): Promise<Credential> {
  const found = await credential(ctx);
  if (!found) {
    throw new CliError(
      'Not signed in. Run `npx stephook login` to sign in or create a free account, or set STEPHOOK_TOKEN in CI.',
      1,
      'not_signed_in',
    );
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

/** Calls `/api/v1` with a bearer token. */
export function client(ctx: Context, cred: Credential): Client {
  const base = `${origin(ctx)}/api/v1`;
  const call = async <T>(
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<T> => {
    let response: Response;
    let text: string;
    try {
      response = await ctx.fetch(`${base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${cred.token}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      // The connection can also drop while the answer is on its way.
      text = await response.text();
    } catch (error) {
      throw new CliError(
        `Could not reach ${origin(ctx)}: ${(error as Error).message}`,
        1,
        'unreachable',
      );
    }
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    if (response.ok) return parsed as T;
    const error = (parsed ?? {}) as { code?: string; message?: string; issues?: ApiIssue[] };
    if (response.status === 401) {
      throw new ApiError(
        401,
        error.code ?? 'unauthorized',
        cred.from === 'env'
          ? 'STEPHOOK_TOKEN was refused: it may have been revoked.'
          : 'Your sign-in has expired or was revoked. Run `stephook login` again.',
      );
    }
    throw new ApiError(
      response.status,
      error.code ?? `http_${response.status}`,
      clean(error.message ?? `StepHook answered ${response.status}.`),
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
    | {
        credential: 'session' | 'user_token';
        userId: string;
        role: 'admin' | 'editor' | 'contributor' | 'viewer';
      }
    | {
        credential: 'site_token';
        tokenId: string;
        siteId: string;
        scope: 'read' | 'drafts' | 'register' | 'publish';
      };
  permissions: string[];
  organization: {
    id: string;
    name: string;
    plan: string;
    limits: { sites: number };
    /** Terms an admin still has to accept. Until then StepHook answers a sign-in only `/me`. */
    pendingTerms?: { acceptUrl?: string };
  };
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
