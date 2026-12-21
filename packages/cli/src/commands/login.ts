import { basename } from 'node:path';
import { client, describe, origin, type Environment, type Me, type Site } from '../api';
import { loadProject } from '../config';
import { CliError, input, type Context } from '../context';
import { cmd, mark, style } from '../style';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval?: number;
}

async function post(ctx: Context, path: string, body: Record<string, string>) {
  let response: Response;
  try {
    response = await ctx.fetch(`${origin(ctx)}/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(body).toString(),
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

/** Starts the device authorization grant (RFC 8628): the person approves this device. */
export async function startDeviceGrant(ctx: Context): Promise<DeviceGrant> {
  const start = await post(ctx, '/device/code', { device_name: `stephook on ${ctx.hostname}` });
  if (!start.ok) throw new CliError('StepHook could not start a sign-in. Try again shortly.');
  const grant = start.body as unknown as DeviceCode;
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
    const answer = await post(ctx, '/device/token', {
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
  const grant = await startDeviceGrant(ctx);
  ctx.out(`Your code is ${style.bold(grant.userCode)}. Check it matches the one in your browser.`);
  ctx.out(`Open ${style.code(grant.url)} to sign in or sign up, and approve this device.`);
  if (ctx.interactive) ctx.open(grant.completeUrl);
  ctx.out(style.dim('Waiting for approval…'));
  return (await pollDeviceGrant(ctx, grant))!;
}

/** Saves a token from a sign-in and returns who it acts as, and where it was saved. */
export async function saveSignIn(ctx: Context, token: string) {
  const where = await ctx.credentials.set(origin(ctx), token);
  const me = await client(ctx, { token, from: 'login' }).get<Me>('/me');
  return { me, where };
}

/** The first site of a new account: asks for its name and host, and prints its site key. */
async function firstSite(ctx: Context, token: string, me: Me) {
  const api = client(ctx, { token, from: 'login' });
  if (me.principal.credential !== 'user_token' || me.principal.role !== 'admin') return;
  const { sites } = await api.get<{ sites: Site[] }>('/sites');
  if (sites.length > 0) {
    ctx.out(`Your organization has ${sites.length === 1 ? 'a site' : `${sites.length} sites`}.`);
    ctx.out(`Run ${cmd('stephook link')} in your project to use one.`);
    return;
  }
  if (!ctx.interactive) {
    ctx.out(
      'Your organization has no site yet. Add one in the dashboard, then run `stephook link`.',
    );
    return;
  }
  const project = await loadProject(ctx.cwd);
  const suggested = basename(project.root);
  const name = await input(ctx, 'Name your first site', suggested);
  const host = await input(ctx, 'The host it runs on, such as example.com (you can add it later)');
  let created: { site: Site; environment: Environment };
  try {
    created = await api.send('POST', '/sites', {
      name,
      ...(host ? { allowedHosts: [host] } : {}),
    });
  } catch (error) {
    throw new CliError(`Could not add the site.\n${describe(error)}`);
  }
  ctx.out(
    `${mark.ok()} Added ${style.bold(created.site.name)}. Its site key is ${style.code(created.environment.siteKey)}`,
  );
  ctx.out(
    `The site key is public: it goes in your pages. Run ${cmd('stephook link')} to add it to`,
  );
  ctx.out('stephook.config.ts.');
}

export async function login(ctx: Context): Promise<void> {
  if (ctx.env.STEPHOOK_TOKEN) {
    ctx.err('STEPHOOK_TOKEN is set, and commands use it over the sign-in saved here.');
  }
  const token = await deviceSignIn(ctx);
  const { me, where } = await saveSignIn(ctx, token);
  const role = me.principal.credential === 'site_token' ? 'site token' : me.principal.role;
  ctx.out(`${mark.ok()} Signed in to ${style.bold(me.organization.name)} as ${role}.`);
  ctx.out(
    style.dim(
      where === 'keychain'
        ? '  Your token is saved in the system keychain.'
        : '  Your token is saved in a file only you can read.',
    ),
  );
  await firstSite(ctx, token, me);
}
