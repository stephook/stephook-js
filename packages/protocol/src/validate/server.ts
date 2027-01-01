import { z } from 'zod';
import {
  PAGE_TOOLS_MAX,
  TOOL_WORDS_MAX,
  WRAPPED_TOOLS_MAX,
  wrappedToolNamePattern,
  type ServerBundle,
  type ServerSync,
} from '../server';
import { codeOf, pathOf, problem, type ValidationError } from './error';

export const wrappedToolName = z.string().regex(wrappedToolNamePattern);

/** The words of one tool. */
export const toolWordsSchema = z.strictObject({
  name: wrappedToolName,
  description: z
    .string()
    .max(TOOL_WORDS_MAX)
    .refine((text) => text.trim() !== '', 'Use a string of text'),
});

/** A list with each tool once. */
const toolsOnce = (max: number) =>
  z
    .array(toolWordsSchema)
    .max(max)
    .superRefine((tools, context) => {
      const seen = new Set<string>();
      tools.forEach(({ name }, index) => {
        if (seen.has(name)) {
          context.addIssue({
            code: 'custom',
            path: [index, 'name'],
            message: `Two tools have the name "${name}"`,
            params: { code: 'duplicate' },
          });
        }
        seen.add(name);
      });
    });

/** The words of a page's tools, in the site bundle. */
export const pageToolsSchema = toolsOnce(PAGE_TOOLS_MAX);

/** The schema of what StepHook signs for a site's servers. */
export const serverBundleSchema = z.strictObject({
  for: z.literal('server'),
  site: z.string().min(1),
  environment: z.string().min(1),
  version: z.int().positive(),
  configHash: z.string().regex(/^[0-9a-f]{64}$/),
  publishedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  tools: toolsOnce(WRAPPED_TOOLS_MAX),
});

/** Loose about fields it doesn't know: a newer SDK may say more. */
const serverSyncSchema = z.object({
  version: z.int().positive().optional(),
  tools: z.array(wrappedToolName).max(WRAPPED_TOOLS_MAX).optional(),
});

export type ServerBundleValidation =
  { ok: true; bundle: ServerBundle } | { ok: false; errors: ValidationError[] };

/** Checks the words for a site's servers. StepHook runs it before it signs. */
export function validateServerBundle(value: unknown): ServerBundleValidation {
  const parsed = serverBundleSchema.safeParse(value);
  if (parsed.success) return { ok: true, bundle: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) =>
      problem(pathOf(issue), codeOf(issue, value), `${issue.message}.`),
    ),
  };
}

/** Reads what a server sent, or `undefined` when it isn't that. */
export function readServerSync(value: unknown): ServerSync | undefined {
  const parsed = serverSyncSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { version, tools } = parsed.data;
  return { ...(version !== undefined && { version }), ...(tools && { tools }) };
}
