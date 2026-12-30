import { basename } from 'node:path';
import { client, describe, origin, type Environment, type Me, type Site } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { clean, MARK, paint, spinner } from '../ui';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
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
export interface DeviceGrant {
  /** The secret that redeems the grant. Never shown or returned. */
  deviceCode: string;
  userCode: string;
  url: string;
  /** The address with the code filled in, when StepHook gives one. */
  completeUrl: string;
  interval: number;
  expiresAt: number;
}

/** Whether the address is on the API's own origin, over https or on this machine. */
function isOwnPage(ctx: Context, address: string): boolean {
  try {
    const url = new URL(address);
    return url.origin === new URL(origin(ctx)).origin;
  } catch {
    return false;
  }
}

/** Starts the device authorization grant (RFC 8628): the person approves this device. */
export async function startDeviceGrant(ctx: Context): Promise<DeviceGrant> {
  const start = await postAuth(ctx, '/device/code', { device_name: `stephook on ${ctx.hostname}` });
  if (!start.ok) throw new CliError('StepHook could not start a sign-in. Try again shortly.');
  const grant = start.body as unknown as DeviceCode;
  // The CLI opens these in a browser, so they must be StepHook's own sign-in pages.
  for (const address of [grant.verification_uri, grant.verification_uri_complete]) {
    if (address !== undefined && !isOwnPage(ctx, address)) {
      throw new CliError(`StepHook sent a sign-in address on another site: ${clean(address)}`);
    }
  }
  return {
    deviceCode: grant.device_code,
    userCode: grant.user_code,
    url: grant.verification_uri,
    completeUrl: grant.verification_uri_complete ?? grant.verification_uri,
    interval: Math.max(grant.interval ?? 5, 1) * 1000,
    expiresAt: Date.now() + grant.expires_in * 1000,
  };
}

/**
 * Asks StepHook whether the person approved, at most `polls` times, waiting the grant's interval
 * before each. Returns the token, or undefined while the person has not answered yet.
 */
export async function pollDeviceGrant(
  ctx: Context,
  grant: DeviceGrant,
  polls = Infinity,
): Promise<string | undefined> {
  for (let poll = 0; poll < polls && Date.now() < grant.expiresAt; poll++) {
    await ctx.sleep(grant.interval);
    const answer = await postAuth(ctx, '/device/token', {
      grant_type: GRANT_TYPE,
      device_code: grant.deviceCode,
    });
    if (answer.ok && typeof answer.body.access_token === 'string') return answer.body.access_token;
    switch (answer.body.error) {
      case 'authorization_pending':
        continue;
      case 'slow_down':
        grant.interval += 5000;
        continue;
      case 'access_denied':
        throw new CliError('The sign-in was denied in the browser.');
      case 'expired_token':
        throw new CliError('The code expired. Run `stephook login` again.');
      default:
        throw new CliError('The sign-in failed. Run `stephook login` again.');
    }
  }
  if (Date.now() >= grant.expiresAt) {
    throw new CliError('The code expired. Run `stephook login` again.');
  }
  return undefined;
}

async function deviceSignIn(ctx: Context): Promise<string> {
  const p = paint(ctx);
  const grant = await startDeviceGrant(ctx);
  ctx.out(`${p.dim('Your one-time code:')}  ${p.bold(p.yellow(grant.userCode))}`);
  if (ctx.interactive) {
    ctx.out(`${p.dim('Opened')} ${p.underline(grant.url)} ${p.dim('in your browser.')}`);
    ctx.out(p.dim('Check the code matches, then sign in or sign up and approve this device.'));
  } else {
    ctx.out(
      `Open ${grant.completeUrl} to sign in or sign up. Check that the page shows this code, and approve this device.`,
    );
  }
  if (ctx.interactive) ctx.open(grant.completeUrl);
  const spin = spinner(ctx, 'Waiting for you to approve in the browser…');
  try {
    return (await pollDeviceGrant(ctx, grant))!;
  } finally {
    spin.stop();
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
  const token = await deviceSignIn(ctx);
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
