import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { JourneyData } from '@stephook/protocol';
import { validateJourney } from '@stephook/protocol/validate';
import { journeyLines } from '@stephook/protocol/sentences';
import { ApiError, client, enc, requireCredential } from '../api';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import {
  AGENT_DRAFT_KINDS,
  dashboardUrl,
  kindOfDocument,
  saveDraft,
  type AgentDraftKind,
} from '../drafts';
import {
  adoptDrafts,
  localDrafts,
  placeOf,
  removeLocalDrafts,
  storedProjects,
  type LocalDraft,
} from '../local';
import { linkedSite } from '../site';
import { clean, count, MARK, paint, wrap } from '../ui';

export const DRAFT_ACTIONS = ['list', 'show', 'save', 'remove', 'clear', 'adopt'] as const;

export interface DraftsOptions {
  action?: string | undefined;
  /** The id, the file or the name that the action is about. */
  target?: string | undefined;
  kind?: string | undefined;
  yes?: boolean | undefined;
}

const USAGE = 'Usage: stephook drafts [show|save|remove|clear|adopt] [id, file or name]';

const named = ({ kind, id }: { kind: string; id: string }) => `the ${kind} "${id}"`;

/** Lists, reads, saves and removes the project's drafts. */
export async function drafts(ctx: Context, options: DraftsOptions): Promise<number> {
  const { action = 'list', target } = options;
  if (options.kind !== undefined && !AGENT_DRAFT_KINDS.includes(options.kind as AgentDraftKind)) {
    throw new CliError(`--kind is one of ${AGENT_DRAFT_KINDS.join(', ')}.`, 2);
  }
  const kind = options.kind as AgentDraftKind | undefined;
  const need = (what: string) => {
    if (target === undefined) throw new CliError(`Name ${what}.\n${USAGE}`, 2);
    return target;
  };
  const project = await loadProject(ctx.cwd);
  switch (action) {
    case 'list':
      await list(ctx, project);
      return 0;
    case 'show':
      await show(ctx, project, need('the draft to show'), kind);
      return 0;
    case 'save':
      return save(ctx, need('the file to save, or - to read it from standard input'), kind);
    case 'remove':
      await remove(ctx, project, need('the draft to remove'), kind);
      return 0;
    case 'clear':
      await clear(ctx, project, options.yes);
      return 0;
    case 'adopt': {
      const p = paint(ctx);
      const moved = await adoptDrafts(ctx, project, need('the project whose drafts to take over'));
      ctx.report?.({ adopted: moved.map(({ kind, id }) => ({ kind, id })) });
      ctx.out(`${p.green(MARK.ok)} Took over ${moved.map(named).join(', ')}.`);
      return 0;
    }
    default:
      throw new CliError(`Unknown action: ${action}.\n${USAGE}`, 2);
  }
}

interface Listed {
  kind: AgentDraftKind;
  id: string;
  title?: string;
  status?: 'draft' | 'live' | 'off';
}

const titleOf = (document: Record<string, unknown>) =>
  typeof document.title === 'string' ? { title: clean(document.title) } : {};

async function list(ctx: Context, project: Project): Promise<void> {
  const p = paint(ctx);
  const at = placeOf(ctx, project);
  const here = await localDrafts(at);
  const linked = project.config.siteKey !== undefined;
  let found: Listed[];
  if (linked) {
    const api = client(ctx, await requireCredential(ctx));
    const { site, environment } = await linkedSite(api, project);
    const inventory = await api.get<{
      journeys: {
        id: string;
        title?: string;
        inDraft: boolean;
        live: boolean;
        offInDraft: boolean;
      }[];
      catalogs: { id: string; inDraft: boolean; live: boolean }[];
    }>(`/sites/${enc(site.id)}/environments/${enc(environment.name)}/inventory`);
    found = [
      ...inventory.catalogs
        .filter(({ inDraft }) => inDraft)
        .map(({ id, live }) => ({
          kind: 'catalog' as const,
          id,
          status: live ? ('live' as const) : ('draft' as const),
        })),
      ...inventory.journeys
        .filter(({ inDraft }) => inDraft)
        .map(({ id, title, live, offInDraft }) => ({
          kind: 'journey' as const,
          id,
          ...(title === undefined ? {} : { title: clean(title) }),
          status: live ? ('live' as const) : offInDraft ? ('off' as const) : ('draft' as const),
        })),
    ];
  } else {
    found = here.map(({ kind, id, document }) => ({ kind, id, ...titleOf(document) }));
  }
  const others = (await storedProjects(ctx)).filter(({ name, gone }) => gone && name !== at.name);
  ctx.report?.({
    in: linked ? 'stephook' : 'this machine',
    ...(linked ? {} : { folder: at.dir }),
    drafts: found,
    // Left from before the site was linked: `link` uploads them.
    ...(linked && here.length > 0
      ? { notUploaded: here.map(({ kind, id }) => ({ kind, id })) }
      : {}),
    ...(others.length > 0 ? { ofMissingFolders: others } : {}),
  });
  if (found.length === 0) {
    ctx.out(
      linked
        ? 'The linked site has no drafts.'
        : 'No drafts yet. Ask your coding agent for a journey, or save one with `stephook drafts save <file>`.',
    );
  }
  const width = Math.max(0, ...found.map(({ id }) => id.length));
  for (const { kind, id, title, status } of found) {
    const more = [kind, title, status].filter(Boolean).join(', ');
    ctx.out(`${p.cyan(id.padEnd(width))}  ${p.dim(more)}`);
  }
  if (!linked && found.length > 0) ctx.out(p.dim(`\nKept in ${at.dir}`));
  if (linked && here.length > 0) {
    ctx.out(
      `${p.yellow(MARK.warn)} ${count(here.length, 'draft is', 'drafts are')} still on this machine only. Run ${p.cyan('stephook link')} to upload ${here.length === 1 ? 'it' : 'them'}.`,
    );
  }
  if (others.length > 0) {
    ctx.out('\nDrafts of folders that are gone. If you moved one here, take its drafts over:');
    for (const { name, root, drafts: n } of others) {
      ctx.out(
        `  ${p.cyan(`stephook drafts adopt ${name}`)}  ${p.dim(`${count(n, 'draft')}, ${root}`)}`,
      );
    }
  }
}

/** The one local draft with this id. */
function pick(all: LocalDraft[], id: string, kind: AgentDraftKind | undefined): LocalDraft {
  const found = all.filter((draft) => draft.id === id && (!kind || draft.kind === kind));
  if (found.length > 1) {
    throw new CliError(`There is a journey and a catalog named "${id}". Pass --kind.`, 2);
  }
  if (!found[0]) {
    throw new CliError(`No draft is named "${id}". \`stephook drafts\` lists them.`, 1, 'no_draft');
  }
  return found[0];
}

async function readRemote(
  ctx: Context,
  project: Project,
  id: string,
  kind: AgentDraftKind | undefined,
): Promise<LocalDraft & { url: string }> {
  const api = client(ctx, await requireCredential(ctx));
  const { site } = await linkedSite(api, project);
  for (const each of kind ? [kind] : AGENT_DRAFT_KINDS) {
    try {
      const { body } = await api.get<{ body: Record<string, unknown> }>(
        `/sites/${enc(site.id)}/draft/${each}/${enc(id)}`,
      );
      return { kind: each, id, document: body, url: dashboardUrl(ctx, site.id, each, id) };
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  return { ...pick([], id, kind), url: '' };
}

async function show(
  ctx: Context,
  project: Project,
  id: string,
  kind: AgentDraftKind | undefined,
): Promise<void> {
  const p = paint(ctx);
  const draft = project.config.siteKey
    ? await readRemote(ctx, project, id, kind)
    : pick(await localDrafts(placeOf(ctx, project)), id, kind);
  // The document alone, so that it can be changed and handed back to `drafts save` as it is.
  ctx.report?.(draft.document);
  const { document } = draft;
  if (draft.kind === 'catalog') {
    ctx.out(p.bold(id));
    ctx.out(`The rows with the key ${String(document.key)} on the page ${String(document.url)}.`);
    return;
  }
  ctx.out(p.bold(clean(String(document.title ?? id))));
  // A person may have an unfinished draft in the dashboard, which has no sentences yet.
  if (validateJourney(document).ok) {
    for (const line of journeyLines(document as unknown as JourneyData)) ctx.out(clean(line));
  } else {
    ctx.out('This draft is not finished, so it can’t be read out. See it with --json.');
  }
  ctx.out();
  ctx.out(
    p.dim(
      'url' in draft
        ? `Change it at ${String(draft.url)}`
        : `To change it: stephook drafts show ${id} --json > ${id}.json, then stephook drafts save ${id}.json`,
    ),
  );
}

async function save(
  ctx: Context,
  file: string,
  given: AgentDraftKind | undefined,
): Promise<number> {
  const p = paint(ctx);
  let text: string;
  try {
    text =
      file === '-'
        ? await ctx.stdin()
        : await readFile(isAbsolute(file) ? file : join(ctx.cwd, file), 'utf8');
  } catch {
    throw new CliError(`No file at ${file}.`, 1, 'no_file');
  }
  let document: unknown;
  try {
    // Windows PowerShell writes a byte order mark at the start of a file it makes.
    document = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new CliError(
      `${file === '-' ? 'Standard input' : file} is not JSON: ${(error as Error).message}`,
      1,
      'not_json',
    );
  }
  const kind = given ?? kindOfDocument(document);
  if (!kind) {
    throw new CliError(
      'This is neither a journey, which has steps, nor a catalog, which has a url and a key.',
      1,
      'unknown_kind',
    );
  }
  const result = await saveDraft(ctx, kind, document);
  ctx.report?.(result);
  if (!result.saved) {
    if (result.reason === 'invalid') {
      ctx.err(`${p.red(MARK.fail)} Not saved: ${count(result.issues.length, 'mistake')}.`);
      for (const { path, step, message } of result.issues) {
        ctx.err(`  ${wrap(clean(message), ctx.columns, 2)}`);
        ctx.err(`  ${p.dim(`${path}${step ? `, step ${step}` : ''}`)}`);
      }
    } else {
      ctx.err(`${p.red(MARK.fail)} ${clean(result.message)}`);
    }
    return 1;
  }
  const where =
    result.in === 'stephook' ? ' to the linked site’s draft, switched off' : ' on this machine';
  ctx.out(`${p.green(MARK.ok)} Saved ${named(result)}${where}.`);
  for (const { message } of result.warnings) {
    ctx.out(`${p.yellow(MARK.warn)} ${wrap(clean(message), ctx.columns, 2)}`);
  }
  if (result.dashboardUrl) ctx.out(`  ${p.dim('Review it at')} ${result.dashboardUrl}`);
  else ctx.out(`${p.blue(MARK.info)} ${result.next}`);
  return 0;
}

/** Said when a person asks to delete what StepHook holds. */
const inDashboard = (what: string) =>
  new CliError(
    `${what} A draft in StepHook is deleted in the dashboard, by a person.`,
    1,
    'not_here',
  );

async function remove(
  ctx: Context,
  project: Project,
  id: string,
  kind: AgentDraftKind | undefined,
): Promise<void> {
  const p = paint(ctx);
  const at = placeOf(ctx, project);
  const all = await localDrafts(at);
  if (project.config.siteKey && !all.some((draft) => draft.id === id)) {
    throw inDashboard(`No draft named "${id}" is on this machine.`);
  }
  const draft = pick(all, id, kind);
  await removeLocalDrafts(at, [draft]);
  ctx.report?.({ removed: [{ kind: draft.kind, id }] });
  ctx.out(`${p.green(MARK.ok)} Removed ${named(draft)} from this machine.`);
}

async function clear(ctx: Context, project: Project, yes: boolean | undefined): Promise<void> {
  const p = paint(ctx);
  const at = placeOf(ctx, project);
  const all = await localDrafts(at);
  if (all.length === 0) {
    if (project.config.siteKey) throw inDashboard('No drafts are on this machine.');
    ctx.report?.({ removed: [] });
    ctx.out('There are no drafts to remove.');
    return;
  }
  const question = `Remove ${all.map(named).join(', ')} from this machine?`;
  if (!yes) {
    if (!ctx.interactive) {
      throw new CliError(`${question} Pass --yes to allow it.`, 2, 'needs_yes');
    }
    if (!(await ctx.prompt.confirm(question, false))) {
      ctx.out('Nothing was removed.');
      return;
    }
  }
  await removeLocalDrafts(at, all);
  ctx.report?.({ removed: all.map(({ kind, id }) => ({ kind, id })) });
  ctx.out(`${p.green(MARK.ok)} Removed ${count(all.length, 'draft')} from this machine.`);
}
