import { loadProject } from '../config';
import type { Context } from '../context';
import { claimLink, deadline } from '../unclaimed';
import { MARK, paint, withSpinner } from '../ui';

/** Prints the link a person opens to take this project's unclaimed site into their organization. */
export async function claim(ctx: Context): Promise<void> {
  const p = paint(ctx);
  const project = await loadProject(ctx.cwd);
  const link = await withSpinner(ctx, 'Asking for a claim link…', () => claimLink(ctx, project));
  ctx.out(`${p.green(MARK.ok)} Open this link to claim the site:`);
  ctx.out();
  ctx.out(`  ${p.underline(link.url)}`);
  ctx.out();
  ctx.out(`  ${p.dim(`It works once, until ${deadline(link.linkExpiresAt)}.`)}`);
  ctx.out(
    `  ${p.dim('Sign in or sign up there. An admin claims the site for their organization.')}`,
  );
  ctx.out(`  ${p.dim('Whoever opens it can claim the site, so send it only to that person.')}`);
  ctx.out(`  ${p.dim(`Unclaimed, the site is deleted on ${deadline(link.siteExpiresAt)}.`)}`);
}
