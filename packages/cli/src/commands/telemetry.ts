import { CliError, type Context } from '../context';
import { setTelemetry, TELEMETRY_DOCS, telemetryStatus, type TelemetryReason } from '../telemetry';
import { MARK, paint } from '../ui';

/** Why telemetry is off, in words. */
const WHY: Record<Exclude<TelemetryReason, 'enabled'>, string> = {
  unavailable: 'this build of the CLI sends no telemetry',
  env_disabled: 'STEPHOOK_TELEMETRY_DISABLED is set',
  do_not_track: 'DO_NOT_TRACK is set',
  ci: 'it is off in CI unless STEPHOOK_TELEMETRY_DISABLED=0',
  disabled: 'you turned it off with `stephook telemetry disable`',
};

export async function telemetry(ctx: Context, action = 'status'): Promise<void> {
  const p = paint(ctx);
  if (action === 'enable' || action === 'disable') {
    await setTelemetry(ctx, action === 'enable');
    ctx.out(
      action === 'enable'
        ? `${p.green(MARK.ok)} Telemetry is on for this machine. Thank you: it shows us what to fix.`
        : `${p.green(MARK.ok)} Telemetry is off for this machine.`,
    );
    // The saved choice is only one of the switches: say when another one still wins.
    const { enabled, reason } = await telemetryStatus(ctx);
    if (action === 'enable' && !enabled)
      ctx.out(
        `${p.yellow(MARK.warn)} Still off: ${WHY[reason as Exclude<TelemetryReason, 'enabled'>]}.`,
      );
    return;
  }
  if (action !== 'status') {
    throw new CliError(
      `Unknown action: ${action}. Use status, enable or disable.\nUsage: stephook telemetry [status|enable|disable]`,
      2,
    );
  }
  const { enabled, reason } = await telemetryStatus(ctx);
  ctx.out(
    enabled
      ? `${p.green(MARK.ok)} Telemetry is on. Turn it off with \`stephook telemetry disable\`.`
      : `${p.blue(MARK.info)} Telemetry is off: ${WHY[reason as Exclude<TelemetryReason, 'enabled'>]}.`,
  );
  ctx.out(p.dim(`What is sent: ${TELEMETRY_DOCS}`));
}
