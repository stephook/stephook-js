import { basename } from 'node:path';
import { listenForApproval } from '../browser-sign-in';
import { client, describe, origin, type Environment, type Me, type Site } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { clean, MARK, paint, spinner } from '../ui';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval?: number;
}

/** Sends a form to the sign-in service, as OAuth's own routes take it. */
export async function postAuth(
  ctx: Context,
  path: string,
  body: Record<string, string>,
  signal?: AbortSignal,
) {
  let response: Response;
  try {
    response = await ctx.fetch(`${origin(ctx)}/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(body).toString(),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    throw new CliError(`Could not reach ${origin(ctx)}: ${(error as Error).message}`);
  }
  const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, body: parsed };
}

/** A sign-in that was started and is waiting for the person to approve it in their browser. */
export interface SignIn {
  /** The page to open. */
  url: string;
  /** What the person types there. Absent when the browser is on this computer and comes back. */
  userCode?: string;
  expiresAt: number;
  /** Never shown or returned. */
  secret?: string;
  /** The token, or undefined when `ms` ran out first. Without `ms` it waits until the end. */
  wait(ms?: number): Promise<string | undefined>;
  /** Stops waiting for the browser. */
  close(): void;
}

const TOO_LATE = 'Nobody approved in time. Run `stephook login` again.';
const FAILED = 'The sign-in failed. Run `stephook login` again.';
const DENIED = 'The sign-in was denied in the browser.';
/** How long the CLI waits for a browser on this computer. */
const BROWSER_WAIT_MS = 10 * 60_000;

const deviceName = (ctx: Context) => `stephook on ${ctx.hostname}`;

/** Whether the address is on the API's own origin, over https or on this machine. */
function isOwnPage(ctx: Context, address: string): boolean {
  try {
    const url = new URL(address);
    return url.origin === new URL(origin(ctx)).origin;
  } catch {
    return false;
  }
}

/**
 * Starts the device authorization grant (RFC 8628), for a person whose browser is somewhere else:
 * they open the page and type the code. The address never holds the code. A link that did could be
 * sent to someone else, who would only have to say yes.
 */
async function startWithCode(ctx: Context): Promise<SignIn> {
  const start = await postAuth(ctx, '/device/code', { device_name: deviceName(ctx) });
  if (!start.ok) throw new CliError('StepHook could not start a sign-in. Try again shortly.');
  const grant = start.body as unknown as DeviceCode;
  // It is opened in a browser, so it must be StepHook's own sign-in page.
  if (!isOwnPage(ctx, grant.verification_uri)) {
    throw new CliError(
      `StepHook sent a sign-in address on another site: ${clean(grant.verification_uri)}`,
    );
  }
  let interval = Math.max(grant.interval ?? 5, 1) * 1000;
  const expiresAt = Date.now() + grant.expires_in * 1000;
  return {
    url: grant.verification_uri,
    userCode: grant.user_code,
    expiresAt,
    secret: grant.device_code,
    close: () => {},
    wait: async (ms = Infinity) => {
      const polls = Math.max(1, Math.floor(ms / interval));
      for (let poll = 0; poll < polls && Date.now() < expiresAt; poll++) {
        await ctx.sleep(interval);
        const answer = await postAuth(ctx, '/device/token', {
          grant_type: GRANT_TYPE,
          device_code: grant.device_code,
        });
        if (answer.ok && typeof answer.body.access_token === 'string') {
          return answer.body.access_token;
        }
        switch (answer.body.error) {
          case 'authorization_pending':
            continue;
          case 'slow_down':
            interval += 5000;
            continue;
          case 'access_denied':
            throw new CliError(DENIED);
          case 'expired_token':
            throw new CliError('The code expired. Run `stephook login` again.');
          default:
            throw new CliError(FAILED);
        }
      }
      if (Date.now() >= expiresAt) {
        throw new CliError('The code expired. Run `stephook login` again.');
      }
      return undefined;
    },
  };
}

/** Starts a sign-in in a browser on this computer, which comes back to the CLI by itself. */
async function startInBrowser(ctx: Context): Promise<SignIn | undefined> {
  const listener = await listenForApproval(origin(ctx), deviceName(ctx)).catch(() => undefined);
  // Some sandboxes allow no port. The code works there.
  if (!listener) return undefined;
  const expiresAt = Date.now() + BROWSER_WAIT_MS;
  return {
    url: listener.url,
    expiresAt,
    close: listener.close,
    wait: async (ms = BROWSER_WAIT_MS) => {
      const timer = new AbortController();
      const over = ctx.sleep(Math.min(ms, Math.max(0, expiresAt - Date.now())), timer.signal);
      const answer = await Promise.race([listener.answer, over.then(() => undefined)]);
      timer.abort();
      if (!answer) {
        if (Date.now() < expiresAt) return undefined;
        listener.close();
        throw new CliError(TOO_LATE);
      }
      listener.close();
      if (answer === 'denied') throw new CliError(DENIED);
      const made = await postAuth(ctx, '/device/token', {
        grant_type: 'authorization_code',
        code: answer.code,
        code_verifier: answer.verifier,
      });
      if (!made.ok || typeof made.body.access_token !== 'string') throw new CliError(FAILED);
      return made.body.access_token;
    },
  };
}

/** Starts a sign-in: in a browser on this computer when there is one, and otherwise with a code. */
export async function startSignIn(
  ctx: Context,
  options: { deviceCode?: boolean | undefined } = {},
): Promise<SignIn> {
  const inBrowser = ctx.hasBrowser && !options.deviceCode ? await startInBrowser(ctx) : undefined;
  return inBrowser ?? startWithCode(ctx);
}

async function signIn(ctx: Context, options: LoginOptions): Promise<string> {
  const p = paint(ctx);
  const started = await startSignIn(ctx, options);
  const { url, userCode } = started;
  if (userCode) {
    ctx.out(`${p.dim('Your one-time code:')}  ${p.bold(p.yellow(userCode))}`);
    ctx.out(`Open ${p.underline(url)} to sign in or sign up, and type the code there.`);
  } else if (ctx.interactive) {
    ctx.out(p.dim('Sign in or sign up in your browser, and approve this computer.'));
    ctx.out(`${p.dim('If it did not open:')} ${url}`);
    ctx.out(p.dim('Is your browser on another computer? Run `stephook login --device-code`.'));
  } else {
    ctx.out(`Open this address on this computer, to sign in or sign up and approve: ${url}`);
    ctx.out('Is the browser on another computer? Run `stephook login --device-code` instead.');
  }
  if (ctx.interactive && ctx.hasBrowser) ctx.open(url);
  const spin = spinner(ctx, 'Waiting for you to approve in the browser…');
  try {
    const token = await started.wait();
    if (!token) throw new CliError(TOO_LATE);
    return token;
  } finally {
    spin.stop();
    started.close();
  }
}

/** Saves a token from a sign-in and returns who it acts as, and where it was saved. */
export async function saveSignIn(ctx: Context, token: string) {
  const where = await ctx.credentials.set(origin(ctx), token);
  const me = await client(ctx, { token, from: 'login' }).get<Me>('/me');
  return { me, where };
}

/** How often to ask whether the terms are accepted, and how long `login` waits for it. */
const TERMS_INTERVAL_MS = 3_000;
const TERMS_WAIT_MS = 10 * 60_000;

/**
 * StepHook's terms, when the organization still has to accept them: the page to do it on, and
 * whether this person can. Until an admin has, StepHook answers a sign-in only who it is.
 */
export function pendingTerms(ctx: Context, me: Me): { url: string; isAdmin: boolean } | undefined {
  const { principal, organization } = me;
  if (!organization.pendingTerms || principal.credential === 'site_token') return undefined;
  const { acceptUrl } = organization.pendingTerms;
  return {
    url: acceptUrl && isOwnPage(ctx, acceptUrl) ? acceptUrl : `${origin(ctx)}/accept-terms`,
    isAdmin: principal.role === 'admin',
  };
}

/** Waits up to `ms` for an admin to accept the terms. True once they have. */
export async function waitForTerms(ctx: Context, token: string, ms: number): Promise<boolean> {
  const api = client(ctx, { token, from: 'login' });
  for (let waited = 0; waited < ms; waited += TERMS_INTERVAL_MS) {
    if (!pendingTerms(ctx, await api.get<Me>('/me'))) return true;
    await ctx.sleep(TERMS_INTERVAL_MS);
  }
  return false;
}

/** Whether the terms are accepted, after waiting for an admin to do it in the browser. */
async function termsAccepted(ctx: Context, token: string, me: Me): Promise<boolean> {
  const terms = pendingTerms(ctx, me);
  if (!terms) return true;
  const p = paint(ctx);
  if (!terms.isAdmin) {
    ctx.out(
      `${p.yellow(MARK.warn)} An admin of ${clean(me.organization.name)} has to accept StepHook's terms before you can go on. Ask one to open ${terms.url}`,
    );
    return false;
  }
  ctx.out(`One last step: accept StepHook's terms in your browser, at ${terms.url}`);
  const spin = spinner(ctx, 'Waiting for you to accept the terms in the browser…');
  try {
    if (await waitForTerms(ctx, token, TERMS_WAIT_MS)) return true;
  } finally {
    spin.stop();
  }
  throw new CliError(
    `You are signed in, but nobody has accepted StepHook's terms yet. Accept them at ${terms.url}, then run the command again.`,
    1,
    'terms_required',
  );
}

export interface LoginOptions {
  /** The first site's name, instead of asking. */
  name?: string | undefined;
  /** The first site's host, instead of asking. */
  host?: string | undefined;
  /** Sign in with a typed code, for a browser on another computer. */
  deviceCode?: boolean | undefined;
}

/** The first site of a new account: asks for its name and host, and prints its site key. */
async function firstSite(ctx: Context, token: string, me: Me, options: LoginOptions) {
  const p = paint(ctx);
  const api = client(ctx, { token, from: 'login' });
  if (me.principal.credential !== 'user_token' || me.principal.role !== 'admin') return;
  const { sites } = await api.get<{ sites: Site[] }>('/sites');
  if (sites.length > 0) {
    ctx.out(
      `${p.blue(MARK.info)} Your organization has ${sites.length === 1 ? 'a site' : `${sites.length} sites`}. Run ${p.cyan('stephook link')} in your project to use one.`,
    );
    return;
  }
  const given = options.name !== undefined || options.host !== undefined;
  if (!given && !ctx.interactive) {
    ctx.out(
      `${p.blue(MARK.info)} Your organization has no site yet. Add one in the dashboard, or with \`stephook login --name <name>\`, then run \`stephook link\`.`,
    );
    return;
  }
  const project = await loadProject(ctx.cwd);
  const suggested = basename(project.root);
  let name = options.name?.trim();
  let host = options.host?.trim();
  if (!given) {
    ctx.out();
    name = await ctx.prompt.text('Name your first site', { initial: suggested });
    host = await ctx.prompt.text('The host it runs on', {
      hint: 'example.com, or Enter to add it later',
    });
  }
  name ||= suggested;
  let created: { site: Site; environment: Environment };
  const spin = spinner(ctx, `Adding ${name}…`);
  try {
    created = await api.send('POST', '/sites', {
      name,
      ...(host ? { allowedHosts: [host] } : {}),
    });
  } catch (error) {
    spin.stop();
    throw new CliError(`Could not add the site.\n${describe(error)}`);
  }
  spin.succeed(
    `Added ${clean(created.site.name)}. Its site key is ${p.bold(created.environment.siteKey)}`,
  );
  ctx.out(`  ${p.dim('The site key is public: it goes in your pages.')}`);
  ctx.out(
    `  ${p.dim('Run')} ${p.cyan('stephook link')} ${p.dim('to add it to stephook.config.ts.')}`,
  );
}

export async function login(ctx: Context, options: LoginOptions = {}): Promise<void> {
  const p = paint(ctx);
  if (ctx.env.STEPHOOK_TOKEN) {
    ctx.err(
      `${p.yellow(MARK.warn)} STEPHOOK_TOKEN is set, and commands use it over the sign-in saved here.`,
    );
  }
  const token = await signIn(ctx, options);
  const { me, where } = await saveSignIn(ctx, token);
  const role = me.principal.credential === 'site_token' ? 'site token' : me.principal.role;
  ctx.out(`${p.green(MARK.ok)} Signed in to ${p.bold(clean(me.organization.name))} as ${role}.`);
  ctx.out(
    `  ${p.dim(
      where === 'keychain'
        ? 'Your token is saved in the system keychain.'
        : 'Your token is saved in a file only you can read.',
    )}`,
  );
  if (await termsAccepted(ctx, token, me)) await firstSite(ctx, token, me, options);
}
