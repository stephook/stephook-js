import type { z } from 'zod';
import type { BriefRule } from '../brief';
import { pathText, type DocumentPath } from '../path';

/** What is wrong, by a name that never changes: a tool can act on it, and the message can improve. */
export const validationCodes = [
  /** A field the format needs is not there. */
  'missing_field',
  /** A field the format doesn't have, or no longer has. */
  'unknown_field',
  /** The value is of the wrong type or form, or too long. */
  'invalid_value',
  /** A step has no kind, more than one, or one the format doesn't have. */
  'step_kind',
  /** A step names its element by something other than a marker's key and value. */
  'invalid_marker',
  /** An argument's schema is not valid JSON Schema, or not one its step can use. */
  'invalid_schema',
  /** The step can't be named after its key: it needs an `id`. */
  'needs_id',
  /** Two things that must differ have the same id, or a list names one twice. */
  'duplicate',
  /** The id has a meaning of its own, in a run or in a link. */
  'reserved_id',
  /** A name leads to nothing: no such step, variant or catalog. */
  'unknown_reference',
  /** The journey is offered to agents with no tool name or description. */
  'needs_tool',
  /** The journey is offered by link with no page to start on. */
  'needs_start',
  /** The journey changes something, and there is a way through it with no `confirm`. */
  'needs_confirm',
  /** No step acts on the page. */
  'needs_action',
  /** The confirmation's level doesn't allow this. */
  'confirm_level',
  /** The step can't take its value from a variable, or has `override` without one. */
  'invalid_variable',
  /** Advice: nothing tells the run when an out-of-band approval arrived. */
  'no_approved_marker',
  /** Advice: a link fills in something that moves money or changes an account. */
  'sensitive_link',
  /** Advice: a link or an agent may replace a value of the page in such a journey. */
  'sensitive_override',
] as const;

export type ValidationCode = (typeof validationCodes)[number] | BriefRule;

export interface ValidationError {
  /** For example `$.steps[3].branch[1].steps[0]`. For people: a tool reads `at`. */
  path: string;
  /** The same place as keys: `['steps', 3, 'branch', 1, 'steps', 0]`. */
  at: DocumentPath;
  /** What is wrong. A code never changes; new ones can come. */
  code: ValidationCode;
  message: string;
}

export const problem = (
  at: DocumentPath,
  code: ValidationCode,
  message: string,
): ValidationError => ({ path: pathText(at), at, code, message });

/** Adds problems to a list, one at a time. */
export const reportTo =
  (list: ValidationError[]) =>
  (...of: Parameters<typeof problem>): void =>
    void list.push(problem(...of));

/** The same problem in a document that holds this one at `base`. */
export const within = (
  base: DocumentPath,
  { at, code, message }: Omit<ValidationError, 'path'>,
): ValidationError => problem([...base, ...at], code, message);

/** Zod's path to an issue. A document read from JSON has no symbols for keys. */
export const pathOf = (issue: { path: readonly PropertyKey[] }) =>
  issue.path as readonly (string | number)[];

export const valueAt = (root: unknown, at: DocumentPath): unknown =>
  at.reduce<unknown>(
    (value, key) => (value as Record<string | number, unknown> | null)?.[key],
    root,
  );

/** What kind of problem Zod found in `root`. */
export function codeOf(issue: z.core.$ZodIssue, root: unknown): ValidationCode {
  if (issue.code === 'custom' && issue.params?.code) return issue.params.code as ValidationCode;
  if (issue.code === 'unrecognized_keys') return 'unknown_field';
  return valueAt(root, pathOf(issue)) === undefined ? 'missing_field' : 'invalid_value';
}
