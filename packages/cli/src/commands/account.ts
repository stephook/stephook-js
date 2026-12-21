import { client, DEFAULT_ORIGIN, mask, origin, requireCredential, type Me } from '../api';
import type { Context } from '../context';
import { clean, MARK, paint } from '../ui';

export async function logout(ctx: Context): Promise<void> {
  const p = paint(ctx);
  const removed = await ctx.credentials.delete(origin(ctx));
  ctx.out(
    removed
      ? `${p.green(MARK.ok)} Signed out: the token saved here is removed.`
      : `${p.blue(MARK.info)} Not signed in here.`,
  );
  if (ctx.env.STEPHOOK_TOKEN) {
    ctx.out(`${p.yellow(MARK.warn)} STEPHOOK_TOKEN is still set in this shell.`);
  }
}

export async function whoami(ctx: Context): Promise<void> {
  const cred = await requireCredential(ctx);
  const me = await client(ctx, cred).get<Me>('/me');
  const { principal, organization } = me;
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
