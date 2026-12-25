import { client, DEFAULT_ORIGIN, mask, origin, requireCredential, type Me } from '../api';
import type { Context } from '../context';
import { postAuth } from './login';
import { clean, MARK, paint } from '../ui';

/** The longest `logout` waits for StepHook, so signing out offline doesn't hang. */
export const REVOKE_TIMEOUT_MS = 10_000;

/** Ends the token on StepHook's side (RFC 7009). False when StepHook didn't confirm it. */
async function revoke(ctx: Context, token: string): Promise<boolean> {
  const signal = AbortSignal.timeout(REVOKE_TIMEOUT_MS);
  try {
    return (await postAuth(ctx, '/token/revoke', { token }, signal)).ok;
  } catch {
    return false;
  }
}

/**
 * Ends the saved sign-in: the token stops working, then the copy here goes. The copy goes even when
 * StepHook can't be reached, because a person who signs out of a machine wants it off the machine;
 * the exit code and the message then say that the token still works.
 */
export async function logout(ctx: Context): Promise<number> {
  const p = paint(ctx);
  const at = origin(ctx);
  const token = await ctx.credentials.get(at);
  const revoked = token !== undefined && (await revoke(ctx, token));
  const removed = await ctx.credentials.delete(at);
  let code = 0;
  if (token === undefined && !removed) {
    ctx.out(`${p.blue(MARK.info)} Not signed in here.`);
  } else if (revoked) {
    ctx.out(
      `${p.green(MARK.ok)} Signed out: the token is cancelled and removed from this machine.`,
    );
  } else {
    ctx.err(
      `${p.yellow(MARK.warn)} The token is removed from this machine, but StepHook did not confirm that it is cancelled. It may work until it expires. To end it now, open ${at}, then Account, and sign out this command line.`,
    );
    code = 1;
  }
  if (ctx.env.STEPHOOK_TOKEN) {
    ctx.out(`${p.yellow(MARK.warn)} STEPHOOK_TOKEN is still set in this shell.`);
  }
  return code;
}

export async function whoami(ctx: Context): Promise<void> {
  const cred = await requireCredential(ctx);
  const me = await client(ctx, cred).get<Me>('/me');
  const { principal, organization } = me;
  ctx.report?.({
    organization: clean(organization.name),
    plan: organization.plan,
    ...(principal.credential === 'site_token'
      ? { credential: 'site token', scope: principal.scope }
      : { credential: 'user token', role: principal.role }),
    token: mask(cred.token),
    from: cred.from === 'env' ? 'STEPHOOK_TOKEN' : 'stephook login',
    ...(origin(ctx) === DEFAULT_ORIGIN ? {} : { stephook: origin(ctx) }),
  });
  const p = paint(ctx);
  const label = (text: string) => p.dim(text.padEnd(14));
  ctx.out(
    `${label('Organization')}${p.bold(clean(organization.name))} (${organization.plan} plan)`,
  );
  if (principal.credential === 'site_token') {
    ctx.out(`${label('Credential')}site token, scope ${principal.scope}, for one site`);
  } else {
    ctx.out(`${label('Credential')}user token, role ${principal.role}`);
  }
  ctx.out(
    `${label('Token')}${mask(cred.token)} from ${cred.from === 'env' ? 'STEPHOOK_TOKEN' : 'stephook login'}`,
  );
  if (origin(ctx) !== DEFAULT_ORIGIN) ctx.out(`${label('StepHook')}${origin(ctx)}`);
}
