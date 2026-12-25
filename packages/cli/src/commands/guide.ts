import type { Context } from '../context';
import { SETUP_GUIDE, SETUP_GUIDE_VERSION } from '../setup-guide';

/** Prints the guided setup, for a coding agent to follow. */
export function guide(ctx: Context): void {
  ctx.report?.({ version: SETUP_GUIDE_VERSION, guide: SETUP_GUIDE });
  ctx.out(SETUP_GUIDE.trimEnd());
}
