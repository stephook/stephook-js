import { basename } from 'node:path';
import { ApiError, client, enc, origin, type Client, type SetupCredential } from './api';
import { isSiteKey, type Project } from './config';
import { CliError, type Context } from './context';
import { linkedSite } from './site';
import { clean } from './ui';

/**
 * Unclaimed sites: a site made with no account, which a person takes into their organization later
 * through a claim link. Its setup token can prepare the site and nothing else, and it ends when the
 * site is claimed or its time is up.
 */

/** The longest name and machine name StepHook takes. */
const NAME_MAX = 80;

const NOT_UNDERSTOOD = 'StepHook sent an answer the CLI does not understand. Update `stephook`.';

const TOKEN = /^shp_[\w-]+$/;

/** Where a site's setup token is kept: in the CLI's own store, beside the sign-in and apart from it. */
const account = (ctx: Context, siteKey: string) => `${origin(ctx)}#${siteKey}`;

/**
 * Keeps the setup token with its end, as `<token>.<seconds>`. One value, so the two can't come
 * apart, and only characters every keychain takes.
 */
async function save(ctx: Context, siteKey: string, token: string, expiresAt: Date) {
  const seconds = Math.floor(expiresAt.getTime() / 1000);
  await ctx.credentials.set(account(ctx, siteKey), `${token}.${seconds}`);
}

/** The setup token this machine holds for a site, if it made the site and nobody has claimed it. */
export async function setupCredential(
  ctx: Context,
  siteKey: string | undefined,
): Promise<SetupCredential | undefined> {
  if (siteKey === undefined || !isSiteKey(siteKey)) return undefined;
  const saved = await ctx.credentials.get(account(ctx, siteKey));
  const [, token, seconds] = /^(.+)\.(\d+)$/.exec(saved ?? '') ?? [];
  if (!token || !TOKEN.test(token)) return undefined;
  return { token, from: 'setup', siteKey, expiresAt: new Date(Number(seconds) * 1000) };
}

/** Drops a setup token that StepHook no longer knows, so the next command uses the sign-in. */
export async function forgetSetup(ctx: Context, cred: SetupCredential) {
  await ctx.credentials.delete(account(ctx, cred.siteKey));
}

/**
 * What to say once a setup token has ended. Before its time was up, only a claim ends it. After, a
 * claim and the deletion look the same from here, so it says both.
 */
export function endedMessage(cred: SetupCredential, signedIn: boolean): string {
  const next = signedIn
    ? 'run the command again: it now uses your sign-in'
    : 'run `stephook login` to carry on';
  if (cred.expiresAt.getTime() > Date.now()) {
    return `The site ${cred.siteKey} was claimed, so its setup token no longer works. If you are in the organization that claimed it, ${next}.`;
  }
  return [
    `The setup token of the site ${cred.siteKey} ended on ${when(cred.expiresAt)}.`,
    `If someone claimed the site, ${next}.`,
    'If nobody did, StepHook has deleted it. Remove `siteKey` from stephook.config.ts and run `stephook link` to start again.',
  ].join('\n');
}

/** `2026-12-26 02:10 UTC`. */
export function when(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** `2026-12-26 02:10 UTC, in 71 hours`, or without the hours once it has passed. */
export function deadline(date: Date): string {
  const hours = Math.floor((date.getTime() - Date.now()) / 3_600_000);
  if (hours < 0) return when(date);
  if (hours === 0) return `${when(date)}, in less than an hour`;
  return `${when(date)}, in ${hours === 1 ? '1 hour' : `${hours} hours`}`;
}

export interface UnclaimedSite {
  name: string;
  siteKey: string;
  expiresAt: Date;
}

/**
 * Makes a site with no account and keeps its setup token. Undefined when StepHook doesn't offer it
 * right now (switched off, at its cap, or refused): the caller signs the person in instead.
 */
export async function makeUnclaimedSite(
  ctx: Context,
  project: Project,
): Promise<UnclaimedSite | undefined> {
  const name = basename(project.root).trim().slice(0, NAME_MAX);
  const machineName = ctx.hostname.trim().slice(0, NAME_MAX);
  let made: { site?: { name?: unknown }; siteKey?: unknown; token?: unknown; expiresAt?: unknown };
  try {
    made = await client(ctx).send('POST', '/unclaimed-sites', {
      ...(name ? { name } : {}),
      ...(machineName ? { machineName } : {}),
    });
  } catch (error) {
    if (error instanceof ApiError) return undefined;
    throw error;
  }
  const { siteKey, token } = made;
  const expiresAt = new Date(String(made.expiresAt));
  if (
    typeof siteKey !== 'string' ||
    !isSiteKey(siteKey) ||
    typeof token !== 'string' ||
    !TOKEN.test(token) ||
    Number.isNaN(expiresAt.getTime())
  ) {
    throw new CliError(NOT_UNDERSTOOD);
  }
  await save(ctx, siteKey, token, expiresAt);
  const given = typeof made.site?.name === 'string' ? clean(made.site.name) : '';
  return { name: given || name || siteKey, siteKey, expiresAt };
}

/** Whether a command may start without an account here: never in CI, where a job wants its token. */
export function mayStartUnclaimed(ctx: Context, project: Project): boolean {
  return !ctx.env.CI && project.config.siteKey === undefined;
}

export interface ClaimLink {
  url: string;
  /** When the link stops working. */
  linkExpiresAt: Date;
  /** When StepHook deletes the site, unless someone claims it. */
  siteExpiresAt: Date;
}

/** Asks for the link a person claims this project's site with. A new link ends the last. */
export async function claimLink(ctx: Context, project: Project): Promise<ClaimLink> {
  const cred = await setupCredential(ctx, project.config.siteKey);
  if (!cred) {
    throw new CliError(
      'There is no unclaimed site here. `stephook claim` is for a site that `stephook link` made on this machine without an account.',
    );
  }
  const api: Client = client(ctx, cred);
  const { site } = await linkedSite(api, project);
  const answer = await api.send<{ url: string; expiresAt: string }>(
    'POST',
    `/sites/${enc(site.id)}/claim-link`,
  );
  // A person is told to open this and sign in, so it must be StepHook's own page.
  if (!URL.canParse(answer.url) || new URL(answer.url).origin !== origin(ctx)) {
    throw new CliError(`StepHook sent a claim link on another site: ${clean(String(answer.url))}`);
  }
  const linkExpiresAt = new Date(answer.expiresAt);
  if (Number.isNaN(linkExpiresAt.getTime())) throw new CliError(NOT_UNDERSTOOD);
  return {
    url: new URL(answer.url).href,
    linkExpiresAt,
    siteExpiresAt: cred.expiresAt,
  };
}

/**
 * This project's setup token, checked with StepHook. Undefined when there is none or it has ended.
 * When StepHook can't be reached, the token is taken to be good.
 */
export async function liveSetup(
  ctx: Context,
  project: Project,
): Promise<SetupCredential | undefined> {
  const cred = await setupCredential(ctx, project.config.siteKey);
  if (!cred) return undefined;
  try {
    await client(ctx, cred).get('/me');
  } catch (error) {
    if (error instanceof ApiError && error.code === SETUP_ENDED) return undefined;
  }
  return cred;
}

/** The code of the error a command ends with when its setup token has ended. */
export const SETUP_ENDED = 'setup_ended';
