import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Context } from './context';
import { configDir } from './credentials';

/**
 * Anonymous usage telemetry (ENG-290), as Next.js and Astro do it: on by default, said once on the
 * first run, and easy to turn off. The docs page `cli/telemetry` lists every field; a test fails
 * when an event holds a field that page doesn't name.
 *
 * - **Never in the way.** Sent after the command, with a short timeout, and any failure is ignored.
 * - **Nothing about you or your project.** A random id for this machine, the command, the names of
 *   the flags given (never their values), how long it took and how it ended, and the versions of
 *   the CLI, Node and the operating system.
 */

/** Where telemetry goes. Empty until StepHook's PostHog project exists: then nothing is sent. */
export const POSTHOG = { host: 'https://us.i.posthog.com', key: '' };

/** The longest the CLI waits for telemetry after a command has finished. */
export const TELEMETRY_TIMEOUT_MS = 500;

export const TELEMETRY_DOCS = 'https://docs.stephook.com/cli/telemetry/';

/** One command, as telemetry reports it. */
export interface TelemetryEvent {
  command: string;
  /** The names of the flags given, sorted. Never their values. */
  flags: string[];
  durationMs: number;
  exitCode: number;
  cliVersion: string;
  nodeVersion: string;
  os: string;
  arch: string;
  /** True only in CI where telemetry was turned on. */
  ci: boolean;
}

/** Sends one event for an install id. Made in `cli.ts`; tests pass their own. */
export interface TelemetrySender {
  send(installId: string, event: TelemetryEvent, signal: AbortSignal): Promise<void>;
}

/** What the CLI saves about telemetry, in `telemetry.json` beside the credentials file. */
interface Saved {
  enabled?: boolean;
  installId?: string;
  notified?: boolean;
}

export type TelemetryReason =
  'unavailable' | 'env_disabled' | 'do_not_track' | 'ci' | 'disabled' | 'enabled';

const file = (ctx: Context) => join(configDir(ctx.env), 'telemetry.json');

async function readSaved(ctx: Context): Promise<Saved> {
  try {
    const parsed: unknown = JSON.parse(await readFile(file(ctx), 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Saved) : {};
  } catch {
    return {};
  }
}

async function writeSaved(ctx: Context, saved: Saved) {
  const path = file(ctx);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(saved, null, 2)}\n`, { mode: 0o600 });
}

/** `1`, `true` or `yes`. */
const isOn = (value: string | undefined) => /^(1|true|yes)$/i.test(value?.trim() ?? '');
/** `0`, `false` or `no`. */
const isOff = (value: string | undefined) => /^(0|false|no)$/i.test(value?.trim() ?? '');

/** Whether telemetry would be sent now, and why. The first reason that applies wins. */
export async function telemetryStatus(
  ctx: Context,
): Promise<{ enabled: boolean; reason: TelemetryReason; saved: Saved }> {
  const saved = await readSaved(ctx);
  const result = (enabled: boolean, reason: TelemetryReason) => ({ enabled, reason, saved });
  if (!ctx.telemetry) return result(false, 'unavailable');
  const variable = ctx.env.STEPHOOK_TELEMETRY_DISABLED;
  if (isOn(variable)) return result(false, 'env_disabled');
  if (isOn(ctx.env.DO_NOT_TRACK)) return result(false, 'do_not_track');
  // In CI it is off, unless STEPHOOK_TELEMETRY_DISABLED=0 asks for it.
  if (ctx.env.CI && !isOff(variable)) return result(false, 'ci');
  if (saved.enabled === false) return result(false, 'disabled');
  return result(true, 'enabled');
}

/** Turns telemetry on or off on this machine. */
export async function setTelemetry(ctx: Context, enabled: boolean) {
  const saved = await readSaved(ctx);
  // A person who chose has seen what it is, so no notice follows.
  await writeSaved(ctx, { ...saved, enabled, notified: true });
}

/**
 * Called after a command. On the first run with telemetry on, it prints the notice and sends
 * nothing. After that it sends one event and waits at most `TELEMETRY_TIMEOUT_MS`.
 */
export async function recordCommand(
  ctx: Context,
  event: Omit<TelemetryEvent, 'nodeVersion' | 'os' | 'arch' | 'ci'>,
): Promise<void> {
  try {
    const { enabled, saved } = await telemetryStatus(ctx);
    if (!enabled || !ctx.telemetry) return;
    if (!saved.notified) {
      await writeSaved(ctx, {
        ...saved,
        installId: saved.installId ?? randomUUID(),
        notified: true,
      });
      notice(ctx);
      return;
    }
    let { installId } = saved;
    if (!installId) {
      installId = randomUUID();
      await writeSaved(ctx, { ...saved, installId });
    }
    await ctx.telemetry.send(
      installId,
      {
        ...event,
        nodeVersion: process.versions.node,
        os: process.platform,
        arch: process.arch,
        ci: Boolean(ctx.env.CI),
      },
      AbortSignal.timeout(TELEMETRY_TIMEOUT_MS),
    );
  } catch {
    // Telemetry never fails a command, and never says it couldn't send.
  }
}

/** The one-time notice, on stderr so piped output stays clean. */
function notice(ctx: Context) {
  ctx.err();
  ctx.err('StepHook collects anonymous usage data about the CLI: which command ran, the names of');
  ctx.err('the flags used, how long it took and how it ended, and the CLI, Node and OS versions.');
  ctx.err('Never file paths, project names, code, site keys, tokens or flag values.');
  ctx.err('Turn it off with `stephook telemetry disable` or STEPHOOK_TELEMETRY_DISABLED=1.');
  ctx.err(`Read more: ${TELEMETRY_DOCS}`);
  ctx.err();
}

/** Sends events to PostHog's capture endpoint as anonymous events, with no person profile. */
export function postHogSender(
  fetchImpl: typeof fetch,
  { host, key }: { host: string; key: string },
): TelemetrySender {
  return {
    async send(installId, event, signal) {
      const { command, flags, durationMs, exitCode, cliVersion, nodeVersion, os, arch, ci } = event;
      await fetchImpl(`${host}/i/v0/e/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          api_key: key,
          event: 'cli_command',
          distinct_id: installId,
          properties: {
            command,
            flags,
            duration_ms: durationMs,
            exit_code: exitCode,
            cli_version: cliVersion,
            node_version: nodeVersion,
            os,
            arch,
            ci,
            $process_person_profile: false,
            $geoip_disable: true,
          },
        }),
        signal,
      });
    },
  };
}
