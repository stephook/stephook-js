import {
  locateSteps,
  markersOf,
  pathText,
  stepId,
  type DocumentPath,
  type JourneyData,
} from '@stephook/protocol';
import {
  validateCatalog,
  validateJourney,
  type ValidationError,
} from '@stephook/protocol/validate';
import { ApiError, client, enc, origin, requireCredential } from './api';
import { runChecks } from './check/rules';
import { loadProject, type Project } from './config';
import { CliError, type Context } from './context';
import { bundleOf, localDrafts, placeOf, saveLocalDraft } from './local';
import { scanMarkers, type ScanResult } from './markers/scan';
import { linkedSite } from './site';

/** What a coding agent may save as a draft. Briefs and settings stay with people. */
export const AGENT_DRAFT_KINDS = ['journey', 'catalog'] as const;
export type AgentDraftKind = (typeof AGENT_DRAFT_KINDS)[number];

export interface DraftIssue {
  /** Where in the document, such as `$.steps[2].fill`. */
  path: string;
  /** The id of the step the issue is in, when it is in one. */
  step?: string;
  message: string;
  /** What is wrong, by a name that never changes. */
  code: string;
}

/** Something that doesn't stop a draft from being saved, and would stop it from working. */
export interface DraftWarning {
  /** The name of the check in `stephook check` that finds it. */
  code: string;
  message: string;
  key?: string;
  step?: string;
}

export type SaveDraftResult =
  | {
      saved: true;
      kind: AgentDraftKind;
      id: string;
      /** Where the draft is now. */
      in: 'this machine' | 'stephook';
      revision?: number;
      dashboardUrl?: string;
      warnings: DraftWarning[];
      /** What to do next, in a sentence. */
      next: string;
    }
  | { saved: false; reason: 'invalid'; issues: DraftIssue[] }
  | { saved: false; reason: 'draft_published' | 'conflict'; message: string };

/** The id of the step that a place such as `['steps', 2, 'fill']` is in. */
export function stepAt(document: unknown, at: DocumentPath): string | undefined {
  const { steps } = (document ?? {}) as Partial<JourneyData>;
  const around = [...locateSteps(steps)].filter((each) => each.at.every((key, i) => key === at[i]));
  // The steps around a place come from the outside in.
  const step = around.at(-1)?.step;
  return step && (stepId(step) || undefined);
}

function issue(document: unknown, at: DocumentPath, code: string, message: string): DraftIssue {
  const step = stepAt(document, at);
  return { path: pathText(at), ...(step ? { step } : {}), message, code };
}

const located = (document: unknown, errors: ValidationError[]): DraftIssue[] =>
  errors.map(({ at, code, message }) => issue(document, at, code, message));

/** Checks a journey or catalog with `@stephook/protocol`, the way a publish would. */
export function checkDraft(kind: AgentDraftKind, document: unknown): DraftIssue[] {
  if (kind === 'catalog') {
    const result = validateCatalog(document);
    return result.ok ? [] : located(document, result.errors);
  }
  const result = validateJourney(document);
  return result.ok ? [] : located(document, result.errors);
}

/** Where a person reviews the draft in the dashboard. */
export function dashboardUrl(ctx: Context, siteId: string, kind: AgentDraftKind, id: string) {
  const site = `${origin(ctx)}/sites/${enc(siteId)}`;
  return kind === 'journey' ? `${site}/journeys/${enc(id)}` : `${site}/journeys`;
}

/** The kind of a document, from what it holds: a journey has steps, a catalog a page and a key. */
export function kindOfDocument(document: unknown): AgentDraftKind | undefined {
  if (!document || typeof document !== 'object') return undefined;
  if ('steps' in document || 'goal' in document) return 'journey';
  return 'url' in document && 'key' in document ? 'catalog' : undefined;
}

/** The keys a draft uses that aren't written in the source. */
export function missingKeys(
  kind: AgentDraftKind,
  document: Record<string, unknown>,
  scan: ScanResult,
): DraftWarning[] {
  const known = new Set(scan.keys.map(({ key }) => key));
  const uses =
    kind === 'journey'
      ? markersOf(document as unknown as JourneyData)
      : [{ key: String(document.key) }];
  const seen = new Set<string>();
  return uses.flatMap((use) => {
    const { key } = use;
    if (known.has(key) || seen.has(key)) return [];
    seen.add(key);
    return [
      {
        code: 'draft-marker-missing',
        message: `data-stephook-key="${key}" is not in your source yet. Add it to the element, or change the ${kind}.`,
        key,
        ...('step' in use && use.step ? { step: use.step } : {}),
      },
    ];
  });
}

/** Saves a draft on this machine, for a project with no linked site. */
async function saveHere(
  ctx: Context,
  project: Project,
  kind: AgentDraftKind,
  document: Record<string, unknown>,
): Promise<SaveDraftResult> {
  const id = String(document.id);
  await saveLocalDraft(ctx, project, { kind, id, document });
  const scan = await scanMarkers(project.root);
  // The other drafts too: a journey can name a catalog that isn't saved yet.
  const drafts = await localDrafts(placeOf(ctx, project));
  const others = runChecks(bundleOf(drafts), scan)
    .filter(({ check, journey }) => check === 'bundle-invalid' && journey === id)
    .map(({ check, message }) => ({ code: check, message }));
  return {
    saved: true,
    kind,
    id,
    in: 'this machine',
    warnings: [...others, ...missingKeys(kind, document, scan)],
    next:
      kind === 'journey'
        ? `Run \`stephook try ${id}\` to try it on the page.`
        : 'Save the journeys that take their choices from it.',
  };
}

/**
 * Validates a journey or catalog, then saves it: on this machine while no site is linked, or else to
 * the linked site's draft as a coding agent's work. StepHook refuses an agent's change to anything
 * already published, and switches a new journey off, so a person decides what goes live.
 */
export async function saveDraft(
  ctx: Context,
  kind: AgentDraftKind,
  document: unknown,
): Promise<SaveDraftResult> {
  const issues = checkDraft(kind, document);
  if (issues.length > 0) return { saved: false, reason: 'invalid', issues };
  const { id } = document as { id: string };
  const project = await loadProject(ctx.cwd);
  if (!project.config.siteKey) {
    return saveHere(ctx, project, kind, document as Record<string, unknown>);
  }
  const api = client(ctx, await requireCredential(ctx));
  const { site } = await linkedSite(api, project);
  const path = `/sites/${enc(site.id)}/draft/${kind}/${enc(id)}`;
  let revision = 0;
  try {
    revision = (await api.get<{ revision: number }>(path)).revision;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
  try {
    const saved = await api.send<{ revision: number }>(
      'PUT',
      path,
      { body: document, revision },
      { 'stephook-origin': 'agent' },
    );
    return {
      saved: true,
      kind,
      id,
      in: 'stephook',
      revision: saved.revision,
      dashboardUrl: dashboardUrl(ctx, site.id, kind, id),
      warnings: missingKeys(
        kind,
        document as Record<string, unknown>,
        await scanMarkers(project.root),
      ),
      next: 'Run `stephook pull --drafts` to test it here. A person reviews it at dashboardUrl, switches it on and publishes it.',
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'draft_published') {
      return {
        saved: false,
        reason: 'draft_published',
        message: `The ${kind} "${id}" is in a published version, so only a person can change it, in the dashboard: ${dashboardUrl(ctx, site.id, kind, id)}. Save your version under a new id instead, or ask them to make the change.`,
      };
    }
    if (error.code === 'conflict') {
      return {
        saved: false,
        reason: 'conflict',
        message: `Someone changed the ${kind} "${id}" while you were saving it. Nothing was written: read it again and save once more.`,
      };
    }
    if (error.status === 400 && error.issues.length > 0) {
      return {
        saved: false,
        reason: 'invalid',
        issues: error.issues.map(({ path, code, message }) =>
          issue(document, path[0] === 'body' ? path.slice(1) : path, code, message),
        ),
      };
    }
    throw new CliError(error.message);
  }
}
