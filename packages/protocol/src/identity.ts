import type { RunChannel } from './machine';

/** A journey's `id`: kebab-case, 2 to 63 characters, starting with a letter. Unique per site. */
export const journeyIdPattern = /^[a-z][a-z0-9-]{1,62}$/;

export function isJourneyId(value: string): boolean {
  return journeyIdPattern.test(value);
}

/**
 * The stable id of the tool an adapter registers for a journey. A journey has one tool, so it is the
 * journey's id. An adapter that needs several could add a suffix, such as `get-quote#2`.
 */
export function toolId(journeyId: string): string {
  return journeyId;
}

/** A tool's name: letters, digits and underscores, starting with a letter, at most 64. */
export const toolNamePattern = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;

/** The name of the tool that says how a call of another is going. A name has at most 64 characters. */
export const statusToolName = (name: string): string => `${name.slice(0, 57)}_status`;

/** A variable's name: letters and digits, starting with a lowercase letter, at most 64. */
export const variableNamePattern = /^[a-z][a-zA-Z0-9]{0,63}$/;

/**
 * What every journey event says about where it came from. Stored history is keyed on `journeyId`,
 * which never changes; names and versions can.
 */
export interface JourneyEventIdentity {
  /** The journey's `id` in code. The only key. */
  journeyId: string;
  /** Names the version of the journey: `hashJourney`, and the compiled machine's `hash`. */
  journeyVersion: string;
  /** `toolId(journeyId)`, when an adapter offers the journey as a tool. */
  toolId?: string;
  /** The tool's name when the event happened. Display only. */
  toolName?: string;
  /** One random UUID per run. */
  runId: string;
  /** The current step: its `id`, or its marker or key. See `stepId`. */
  step: string;
  /** What drove the run. */
  channel: RunChannel;
  /** Who did the step: the channel that performed it, or `page` for input on the page itself. */
  actor?: RunChannel;
  /** The experiment variant, or where the text came from: `settings` or `default`. */
  variant: string;
  /** `null` when running on the defaults in code. */
  settingsVersion: number | null;
}
