import { z } from 'zod';
import {
  PROMPT_TEXT_MAX,
  PROMPT_VALUES_MAX,
  promptNamePattern,
  PROMPTS_MAX,
  promptValuePattern,
  promptValues,
  type PromptInCode,
} from '../prompt';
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

/** A prompt as it is published. */
export const promptWordsSchema = z.strictObject({
  name: z.string().regex(promptNamePattern),
  text: z
    .string()
    .max(PROMPT_TEXT_MAX)
    .refine((text) => text.trim() !== '', 'Use a string of text')
    .refine(
      (text) => promptValues(text).length <= PROMPT_VALUES_MAX,
      `Use at most ${PROMPT_VALUES_MAX} values`,
    ),
});

/** A list with each name once. */
const once = <Each extends z.ZodType<{ name: string }>>(each: Each, what: string, max: number) =>
  z
    .array(each)
    .max(max)
    .superRefine((all, context) => {
      const seen = new Set<string>();
      all.forEach(({ name }, index) => {
        if (seen.has(name)) {
          context.addIssue({
            code: 'custom',
            path: [index, 'name'],
            message: `Two ${what} have the name "${name}"`,
            params: { code: 'duplicate' },
          });
        }
        seen.add(name);
      });
    });

const toolsOnce = (max: number) => once(toolWordsSchema, 'tools', max);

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
  prompts: once(promptWordsSchema, 'prompts', PROMPTS_MAX).optional(),
  off: z.literal(true).optional(),
});

/** Loose about fields it doesn't know: a newer SDK may say more. */
const serverSyncSchema = z.object({
  version: z.int().positive().optional(),
  tools: z.array(wrappedToolName).max(WRAPPED_TOOLS_MAX).optional(),
  prompts: z
    .array(
      z.object({
        name: z.string().regex(promptNamePattern),
        hasDefault: z.boolean(),
        values: z.array(z.string().regex(promptValuePattern)).max(PROMPT_VALUES_MAX),
        upload: z.literal(true).optional(),
        text: z.string().min(1).max(PROMPT_TEXT_MAX).optional(),
      }),
    )
    .max(PROMPTS_MAX)
    .optional(),
});

export type ServerBundleValidation =
  { ok: true; bundle: ServerBundle } | { ok: false; errors: ValidationError[] };

/** Checks the words for a site's servers. StepHook runs it before it signs. */
export function validateServerBundle(value: unknown): ServerBundleValidation {
  const parsed = serverBundleSchema.safeParse(value);
  if (parsed.success) return { ok: true, bundle: parsed.data as ServerBundle };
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
  const { version, tools, prompts } = parsed.data;
  return {
    ...(version !== undefined && { version }),
    ...(tools && { tools }),
    ...(prompts && { prompts: prompts as PromptInCode[] }),
  };
}
