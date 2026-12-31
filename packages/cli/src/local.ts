import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { JourneyData, SiteBundle } from '@stephook/protocol';
import {
  dataDir,
  LOCAL_SITE,
  OLD_BUNDLE,
  placeNamed,
  projectPlace,
  type ProjectPlace,
} from '@stephook/protocol/local';
import type { Project } from './config';
import { CliError, type Context } from './context';

/**
 * The drafts and the pulled bundle this machine keeps for a project, outside the repository. A
 * project with no site key uses its local drafts; one with a site key uses what it pulled. The two
 * never mix.
 */

export interface LocalDraft {
  id: string;
  document: Record<string, unknown>;
}

/** What `project.json` holds. */
export interface ProjectInfo {
  /** The folder the drafts are for, as it was last seen. */
  root: string;
  /** Where the developer's app runs, from the last `stephook try`. */
  url?: string;
  /** The site of the last `stephook pull`: the pulled file holds its key, not its name. */
  site?: { key: string; name?: string; keys?: string[] };
}

const place = (ctx: Context, project: Project): ProjectPlace => projectPlace(project.root, ctx.env);

/** The project's folder on this machine. */
export const placeOf = place;

/** A failure to write in the data folder, said so that a person or an agent can get round it. */
function blocked(error: unknown, path: string): CliError {
  const { code } = error as NodeJS.ErrnoException;
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    return new CliError(
      `Can't write to ${path}. StepHook keeps drafts and pulled files there, outside your repository. ` +
        'If a coding agent ran this in a sandbox, let it write to that folder. Or set STEPHOOK_DATA_DIR to a folder it may write to.',
      1,
      'data_folder_blocked',
    );
  }
  return new CliError(`Could not write ${path}: ${(error as Error).message}`);
}

/** Writes a file whole or not at all, so a page never reads half of one. */
export async function writeWhole(path: string, content: string): Promise<void> {
  const part = `${path}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    await writeFile(part, content, { mode: 0o600 });
    await rename(part, path);
  } catch (error) {
    await rm(part, { force: true }).catch(() => undefined);
    throw blocked(error, path);
  }
}

async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Makes the project's folder, for this user alone, and notes which project it is for. */
export async function openPlace(ctx: Context, project: Project): Promise<ProjectPlace> {
  const at = place(ctx, project);
  try {
    await mkdir(at.drafts, { recursive: true, mode: 0o700 });
  } catch (error) {
    throw blocked(error, at.dir);
  }
  const info = await readInfo(at);
  if (info?.root !== project.root) await writeInfo(at, { ...info, root: project.root });
  return at;
}

export async function readInfo(at: ProjectPlace): Promise<ProjectInfo | undefined> {
  const info = await readJson(at.info);
  return typeof info?.root === 'string' ? (info as unknown as ProjectInfo) : undefined;
}

export const writeInfo = (at: ProjectPlace, info: ProjectInfo): Promise<void> =>
  writeWhole(at.info, `${JSON.stringify(info, null, 2)}\n`);

const fileOf = (at: ProjectPlace, id: string) => join(at.drafts, `journey.${id}.json`);

/** An id that is safe as part of a file's name. The format allows no other. */
const FILE = /^journey\.([a-z0-9][a-z0-9-]*)\.json$/;

/** The project's local drafts, by id. */
export async function localDrafts(at: ProjectPlace): Promise<LocalDraft[]> {
  const names = await readdir(at.drafts).catch(() => [] as string[]);
  const found: LocalDraft[] = [];
  for (const name of names.sort()) {
    const match = FILE.exec(name);
    if (!match) continue;
    const document = await readJson(join(at.drafts, name));
    if (!document) {
      throw new CliError(
        `The draft ${join(at.drafts, name)} is not JSON. Remove the file, or save the draft again.`,
        1,
        'draft_unreadable',
      );
    }
    found.push({ id: match[1]!, document });
  }
  return found;
}

/** The bundle that a set of local drafts makes, as `stephook pull --drafts` would write one. */
export function bundleOf(drafts: LocalDraft[]): SiteBundle & { draft: true } {
  const content = {
    journeys: drafts.map(({ document }) => document as unknown as JourneyData),
    settings: { journeys: {} },
    killed: { site: false, journeys: [] },
  };
  return {
    site: LOCAL_SITE,
    environment: 'local',
    draft: true,
    version: 1,
    configHash: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
    publishedAt: new Date().toISOString(),
    ...content,
  };
}

/**
 * Writes the bundle again when the drafts have changed, or removes it when none is left. A command
 * that only reads writes nothing when it is in step already.
 */
async function rebuild(at: ProjectPlace): Promise<void> {
  const drafts = await localDrafts(at);
  const current = await readJson(at.bundle);
  if (drafts.length === 0) {
    if (current?.site === LOCAL_SITE) await rm(at.bundle, { force: true });
    return;
  }
  const bundle = bundleOf(drafts);
  if (current?.site === LOCAL_SITE && current.configHash === bundle.configHash) return;
  await writeWhole(at.bundle, `${JSON.stringify(bundle, null, 2)}\n`);
}

export async function saveLocalDraft(
  ctx: Context,
  project: Project,
  draft: LocalDraft,
): Promise<{ created: boolean }> {
  const at = await openPlace(ctx, project);
  const path = fileOf(at, draft.id);
  const created = !existsSync(path);
  await writeWhole(path, `${JSON.stringify(draft.document, null, 2)}\n`);
  await rebuild(at);
  return { created };
}

/** Removes some local drafts and brings the bundle in step. */
export async function removeLocalDrafts(
  at: ProjectPlace,
  drafts: Pick<LocalDraft, 'id'>[],
): Promise<void> {
  for (const { id } of drafts) await rm(fileOf(at, id), { force: true });
  await rebuild(at);
}

export type ProjectBundle = {
  file: string;
  /** Local drafts, what was pulled, or what an earlier CLI pulled into the repository. */
  from: 'drafts' | 'pulled' | 'old';
};

/** The site a pulled bundle is for, as far as this machine knows it. */
export async function pulledSite(
  ctx: Context,
  project: Project,
  key: unknown,
): Promise<{ name?: string; keys?: string[] } | undefined> {
  const site = (await readInfo(place(ctx, project)))?.site;
  return site?.key === key ? site : undefined;
}

/**
 * The bundle a command reads for this project, or `undefined` when there is none. With no site key
 * and some local drafts it is made of them, afresh, so a draft edited by hand counts too.
 */
export async function projectBundle(
  ctx: Context,
  project: Project,
): Promise<ProjectBundle | undefined> {
  const at = place(ctx, project);
  if (!project.config.siteKey && (await localDrafts(at)).length > 0) {
    await rebuild(at);
    return { file: at.bundle, from: 'drafts' };
  }
  if (existsSync(at.bundle)) {
    const site = (await readJson(at.bundle))?.site;
    // Drafts are uploaded once a site is linked, and another site's file says nothing of this one.
    const { siteKey } = project.config;
    if (site !== LOCAL_SITE && (!siteKey || site === undefined || site === siteKey)) {
      return { file: at.bundle, from: 'pulled' };
    }
  }
  const old = join(project.root, OLD_BUNDLE);
  return existsSync(old) ? { file: old, from: 'old' } : undefined;
}

export interface StoredProject {
  name: string;
  /** The folder the drafts were made for. */
  root: string;
  /** Whether that folder is gone. */
  gone: boolean;
  drafts: number;
}

/** Every project on this machine that has local drafts. */
export async function storedProjects(ctx: Context): Promise<StoredProject[]> {
  const names = await readdir(join(dataDir(ctx.env), 'projects')).catch(() => [] as string[]);
  const all: StoredProject[] = [];
  for (const name of names.sort()) {
    const at = placeNamed(name, ctx.env);
    const files = await readdir(at.drafts).catch(() => [] as string[]);
    const drafts = files.filter((file) => FILE.test(file)).length;
    if (drafts === 0) continue;
    const root = (await readInfo(at))?.root ?? '';
    all.push({ name, root, gone: root === '' || !existsSync(root), drafts });
  }
  return all;
}

/**
 * Moves another project's drafts to this one, for a folder that was moved or renamed. It overwrites
 * nothing: it stops when this project has a draft with the same id.
 */
export async function adoptDrafts(
  ctx: Context,
  project: Project,
  name: string,
): Promise<LocalDraft[]> {
  const from = placeNamed(basename(name), ctx.env);
  const at = await openPlace(ctx, project);
  if (from.dir === at.dir) throw new CliError('Those drafts are already this project’s.', 2);
  const drafts = await localDrafts(from);
  if (drafts.length === 0) {
    throw new CliError(
      `No drafts are kept under "${name}". \`stephook drafts\` lists what there is.`,
      1,
      'no_draft',
    );
  }
  const own = new Set((await localDrafts(at)).map(({ id }) => id));
  const clash = drafts.filter(({ id }) => own.has(id));
  if (clash.length > 0) {
    throw new CliError(
      `This project already has ${clash.map(({ id }) => `the journey "${id}"`).join(' and ')}, so nothing was moved. Remove yours first with \`stephook drafts remove <id>\`.`,
      1,
      'draft_exists',
    );
  }
  for (const { id, document } of drafts) {
    await writeWhole(fileOf(at, id), `${JSON.stringify(document, null, 2)}\n`);
  }
  await rebuild(at);
  await removeLocalDrafts(from, drafts);
  return drafts;
}
