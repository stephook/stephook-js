import { stepId, type StepOf } from '@stephook/protocol';
import {
  validateCatalog,
  validateJourney,
  type ValidationError,
} from '@stephook/protocol/validate';
import { ApiError, client, enc, origin, requireCredential } from './api';
import { loadProject } from './config';
import { CliError, type Context } from './context';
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
  code?: string;
}

export type SaveDraftResult =
  | {
      saved: true;
      kind: AgentDraftKind;
      id: string;
      revision: number;
      dashboardUrl: string;
      /** Said of an unclaimed site, whose pages in the dashboard nobody can open yet. */
      note?: string;
    }
  | { saved: false; reason: 'invalid'; issues: DraftIssue[] }
  | { saved: false; reason: 'draft_published' | 'conflict'; message: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The step a path such as `$.steps[2].branch[0].steps[1].fill` is in, by its id. */
export function stepAt(document: unknown, path: string): string | undefined {
  const parts = path.match(/\.[A-Za-z_$][\w$-]*|\[\d+\]/g) ?? [];
  let value: unknown = document;
  let step: unknown;
  let previous = '';
  for (const part of parts) {
    const key = part.startsWith('[') ? Number(part.slice(1, -1)) : part.slice(1);
    value = (value as Record<PropertyKey, unknown> | undefined)?.[key];
    if (typeof key === 'number' && previous === '.steps' && isObject(value)) step = value;
    previous = part;
  }
  if (!isObject(step)) return undefined;
  try {
    return stepId(step as unknown as StepOf<unknown>) || undefined;
  } catch {
    return undefined;
  }
}

function located(document: unknown, errors: ValidationError[]): DraftIssue[] {
  return errors.map(({ path, message }) => {
    const step = stepAt(document, path);
    return { path, ...(step ? { step } : {}), message };
  });
}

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

/**
 * Validates a journey or catalog, then saves it to the linked site's draft as a coding agent's
 * work. StepHook refuses an agent's change to anything already published, and switches a new
 * journey off, so a person decides what goes live.
 */
export async function saveDraft(
  ctx: Context,
  kind: AgentDraftKind,
  document: unknown,
): Promise<SaveDraftResult> {
  const issues = checkDraft(kind, document);
  if (issues.length > 0) return { saved: false, reason: 'invalid', issues };
  const id = (document as { id: string }).id;

  const cred = await requireCredential(ctx);
  const api = client(ctx, cred);
  const { site } = await linkedSite(api, await loadProject(ctx.cwd));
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
      revision: saved.revision,
      dashboardUrl: dashboardUrl(ctx, site.id, kind, id),
      ...(cred.from === 'setup' ? { note: 'The address opens once the site is claimed.' } : {}),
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
        issues: error.issues.map((issue) => {
          const where = `$${issue.path
            .slice(issue.path[0] === 'body' ? 1 : 0)
            .map((key) => (typeof key === 'number' ? `[${key}]` : `.${key}`))
            .join('')}`;
          const step = stepAt(document, where);
          return {
            path: where,
            ...(step ? { step } : {}),
            message: issue.message,
            code: issue.code,
          };
        }),
      };
    }
    throw new CliError(error.message);
  }
}
