import { ApiError, client, credential, enc, type Client, type Me } from '../api';
import { loadProject } from '../config';
import { CliError, type Context } from '../context';
import { linkedSite, type Linked } from '../site';
import { clean, MARK, paint, withSpinner, wrap } from '../ui';

/**
 * Publish, roll back and the kill switches: the same routes and, where they fit, the same words as
 * the dashboard. StepHook holds every rule. Nothing here reads a journey from a file: what goes
 * live is the draft written in the dashboard, or a version StepHook already has.
 */

interface Kinds {
  added: string[];
  removed: string[];
  changed: string[];
}

interface Outcome {
  /** False when the environment already served exactly this. */
  released: boolean;
  version: number;
  serial: number;
  killed: { site: boolean; journeys: string[] };
  /** Absent when StepHook couldn't read back what was live before. */
  changes?: { journeys: Kinds; catalogs: Kinds; briefs: Kinds; settings: boolean };
  warnings: { path: (string | number)[]; code: string; message: string }[];
}

const NEEDS_TOKEN =
  'takes a site token with the scope `publish` in STEPHOOK_TOKEN. An admin makes one in the dashboard, under the site’s settings.';

/** The client and the site to release to. Only a `publish` site token may release. */
async function releasing(
  ctx: Context,
  doing: string,
): Promise<{ api: Client; linked: Linked; where: string }> {
  const refused = `A sign-in can’t ${doing}: that ${NEEDS_TOKEN}\nOr do it in the dashboard.`;
  const cred = await credential(ctx);
  // Known without asking StepHook: a saved sign-in may never release.
  if (cred?.from !== 'env') throw new CliError(refused);
  const api = client(ctx, cred);
  const me = await api.get<Me>('/me');
  if (me.principal.credential !== 'site_token') throw new CliError(refused);
  if (me.principal.scope !== 'publish') {
    throw new CliError(
      `STEPHOOK_TOKEN has the scope \`${clean(me.principal.scope)}\`. To ${doing} ${NEEDS_TOKEN}`,
    );
  }
  const linked = await linkedSite(api, await loadProject(ctx.cwd), me);
  const { name, siteKey } = linked.environment;
  return { api, linked, where: `${clean(name)} (${clean(siteKey)})` };
}

/**
 * Says what will happen and asks. With `--yes` it asks nothing; with no one to ask, it stops.
 * Returns whether to go on.
 */
async function confirmed(
  ctx: Context,
  yes: boolean | undefined,
  question: string,
  consequence: string,
): Promise<boolean> {
  if (yes) return true;
  if (!ctx.interactive) {
    throw new CliError(`${question} ${consequence}\nPass --yes to allow it.`, 2);
  }
  ctx.out(wrap(consequence, ctx.columns && Math.min(ctx.columns, 100)));
  if (await ctx.prompt.confirm(question, false)) return true;
  ctx.out('Nothing was changed.');
  return false;
}

/** `journey get-quote, step 2.1: …`, for an issue of a document that stops a publish. */
function issueLine(issue: { path: (string | number)[]; code: string; message: string }): string {
  const [kind, id, ...path] = issue.path;
  let where = issue.path.join('.');
  if (['journey', 'catalog', 'brief', 'settings'].includes(String(kind)) && id !== undefined) {
    // `steps.2.branch.0.steps.1` is step 3.1.2, as the dashboard numbers it.
    const step =
      path[0] === 'steps'
        ? path
            .filter((part) => typeof part === 'number')
            .map((n) => n + 1)
            .join('.')
        : '';
    const rest = step ? `step ${step}` : path.join('.');
    const document = kind === 'settings' ? 'settings' : `${kind} ${id}`;
    where = rest ? `${document}, ${rest}` : document;
  }
  return clean(`${where ? `${where}: ` : ''}${issue.message} (${issue.code})`);
}

/** Sends one release request, and says what an error means for what is live. */
async function send(
  ctx: Context,
  api: Client,
  linked: Linked,
  action: 'publish' | 'rollback' | 'kill',
  body: unknown,
  busy: string,
): Promise<Outcome> {
  const path = `/sites/${enc(linked.site.id)}/environments/${enc(linked.environment.name)}/${action}`;
  const unsure = 'It may still have happened. Running the command again is safe.';
  try {
    return await withSpinner(ctx, busy, () => api.send<Outcome>('POST', path, body));
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'not_publishable') {
        const issues = error.issues.map((issue) => `  ${issueLine(issue)}`);
        throw new CliError([`${error.message}. Nothing changed.`, ...issues].join('\n'));
      }
      // Its one issue repeats the message, so only the code is worth adding.
      if (error.code === 'release_failed') {
        const step = clean(error.issues[0]?.code ?? error.code);
        throw new CliError(`${error.message} (${step})`);
      }
      if (error.status >= 500) throw new CliError(`${error.message} ${unsure}`);
      throw error;
    }
    if (error instanceof CliError) throw new CliError(`${error.message}\n${unsure}`);
    throw error;
  }
}

function printChanges(ctx: Context, changes: Outcome['changes']) {
  if (!changes) return;
  const p = paint(ctx);
  let any = changes.settings;
  for (const kind of ['journeys', 'catalogs', 'briefs'] as const) {
    const { added, changed, removed } = changes[kind];
    const items = [
      ...added.map((id) => p.green(`+ ${clean(id)}`)),
      ...changed.map((id) => p.yellow(`~ ${clean(id)}`)),
      ...removed.map((id) => p.red(`- ${clean(id)}`)),
    ];
    if (items.length === 0) continue;
    any = true;
    ctx.out(`  ${kind.padEnd(8)}  ${wrap(items.join(', '), ctx.columns, 12)}`);
  }
  if (changes.settings) ctx.out('  settings  changed');
  if (!any) ctx.out('  The content is the same as before: it was sent to your pages again.');
}

/** What stays off, which a publish and a rollback never change. */
function printKilled(ctx: Context, { site, journeys }: Outcome['killed']) {
  const off = [...(site ? ['the whole site'] : []), ...journeys.map(clean)];
  if (off.length === 0) return;
  const p = paint(ctx);
  const undo = `\`stephook kill ${site ? '--site' : '<journey id>'} --undo\``;
  ctx.out(`${p.yellow(MARK.warn)} Still switched off: ${off.join(', ')}. ${undo} switches it on.`);
}

function printWarnings(ctx: Context, warnings: Outcome['warnings']) {
  if (warnings.length === 0) return;
  const p = paint(ctx);
  ctx.out(`${p.yellow(MARK.warn)} Worth a look. These stopped nothing:`);
  for (const warning of warnings) ctx.out(`  ${issueLine(warning)}`);
}

export async function publish(
  ctx: Context,
  options: { note?: string | undefined; yes?: boolean | undefined },
): Promise<void> {
  const p = paint(ctx);
  const { api, linked, where } = await releasing(ctx, 'publish');
  const go = await confirmed(
    ctx,
    options.yes,
    `Publish the draft to ${where}?`,
    'Agents get the new version within about a minute. A page that is already open carries on with the old one. What is switched off stays off.',
  );
  if (!go) return;
  const note = options.note?.trim();
  const outcome = await send(ctx, api, linked, 'publish', note ? { note } : {}, 'Publishing…');
  if (outcome.released) {
    ctx.out(
      `${p.green(MARK.ok)} Version ${outcome.version} is live in ${where}, as release ${outcome.serial}.`,
    );
    printChanges(ctx, outcome.changes);
  } else {
    ctx.out(
      `${p.green(MARK.ok)} Nothing to publish: the draft is live, as version ${outcome.version}.`,
    );
  }
  printWarnings(ctx, outcome.warnings);
  printKilled(ctx, outcome.killed);
}

export async function rollback(
  ctx: Context,
  options: { version?: string | undefined; yes?: boolean | undefined },
): Promise<void> {
  const usage = 'Usage: stephook rollback <version> [--yes]';
  if (options.version === undefined) throw new CliError(`Name a version.\n${usage}`, 2);
  if (!/^[1-9]\d{0,8}$/.test(options.version)) {
    throw new CliError(`Not a version: ${options.version}. A version is a number, such as 3.`, 2);
  }
  const version = Number(options.version);
  const p = paint(ctx);
  const { api, linked, where } = await releasing(ctx, 'roll back');
  const go = await confirmed(
    ctx,
    options.yes,
    `Make version ${version} live in ${where} again?`,
    `This makes a new release with the content of version ${version}. Your draft stays as it is, and what is switched off stays off.`,
  );
  if (!go) return;
  const outcome = await send(ctx, api, linked, 'rollback', { version }, 'Going live…');
  if (outcome.released) {
    ctx.out(
      `${p.green(MARK.ok)} Version ${version} is live again in ${where}, as release ${outcome.serial}.`,
    );
    printChanges(ctx, outcome.changes);
  } else {
    ctx.out(`${p.green(MARK.ok)} Version ${version} is already live in ${where}.`);
  }
  printWarnings(ctx, outcome.warnings);
  printKilled(ctx, outcome.killed);
}

export async function kill(
  ctx: Context,
  options: {
    journey?: string | undefined;
    site?: boolean | undefined;
    undo?: boolean | undefined;
    yes?: boolean | undefined;
  },
): Promise<void> {
  const { journey, site, undo } = options;
  if ((journey === undefined) === !site) {
    throw new CliError(
      'Name one journey, or pass --site for the whole site.\nUsage: stephook kill [journey id] [--site] [--undo] [--yes]',
      2,
    );
  }
  const p = paint(ctx);
  const off = !undo;
  const name = site ? 'the whole site' : clean(journey!);
  const { api, linked, where } = await releasing(
    ctx,
    off ? 'switch anything off' : 'switch anything back on',
  );
  const question = off ? `Switch off ${name} in ${where}?` : `Switch ${name} back on in ${where}?`;
  const consequence = off
    ? `${
        site
          ? 'Agents stop getting every journey, and every brief comes down, within about a minute.'
          : 'Agents stop getting this journey within about a minute. It leaves its briefs too, and a brief with no other journey comes down.'
      } This acts on what is live, not on your draft. It stays off, through later publishes too, until someone switches it back on.`
    : `Agents get ${
        site ? 'the journeys and briefs' : 'this journey and its briefs'
      } of what is live within about a minute. Your draft is not published.${
        site ? ' A journey that was switched off by itself stays off.' : ''
      }`;
  if (!(await confirmed(ctx, options.yes, question, consequence))) return;

  const target = site ? { site: true } : { journey };
  const outcome = await send(
    ctx,
    api,
    linked,
    'kill',
    { ...target, on: off },
    off ? 'Switching off…' : 'Switching on…',
  );
  const state = off ? 'switched off' : 'switched back on';
  const subject = site ? 'The whole site' : name;
  if (outcome.released) {
    ctx.out(
      `${p.green(MARK.ok)} ${subject} is ${state} in ${where}, as release ${outcome.serial}.`,
    );
  } else {
    const already = off ? 'switched off' : 'on';
    ctx.out(`${p.green(MARK.ok)} ${subject} is already ${already} in ${where}. Nothing changed.`);
  }
  if (undo) printKilled(ctx, outcome.killed);
}
