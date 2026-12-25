/**
 * The rules about a journey that a page, a server and the CLI all go by. Each is written here once,
 * so that they never disagree.
 */
import type { SiteBundle } from './bundle';
import type { JourneyData, JsonSchema } from './journey';
import type { Settings } from './settings';
import { locatorOf, stepId, locateSteps } from './walk';

/**
 * Whether the bundle stops a journey: the whole site or the journey is stopped, or settings switch
 * it off. A targeting rule can still switch one on for the visitors it matches.
 */
export function isStopped(
  bundle: Pick<SiteBundle, 'killed' | 'settings'> | undefined,
  journeyId: string,
): boolean {
  if (!bundle) return false;
  const { killed, settings } = bundle;
  if (killed.site || killed.journeys.includes(journeyId)) return true;
  // An id such as `constructor` must not find what every object has.
  return (
    Object.hasOwn(settings.journeys, journeyId) && settings.journeys[journeyId]?.enabled === false
  );
}

/** The adapters a journey is offered through: its own `expose`, unless settings replace it. */
export function exposeOf(
  journey: JourneyData,
  settings: Settings | undefined,
): NonNullable<JourneyData['expose']> {
  const changed =
    settings && Object.hasOwn(settings.journeys, journey.id)
      ? settings.journeys[journey.id]
      : undefined;
  return changed?.expose ?? journey.expose ?? [];
}

/** Whether an argument's schema says it is a secret. A link and a brief never carry one. */
export const isSecret = (schema: JsonSchema): boolean =>
  schema.format === 'password' || schema.writeOnly === true;

/**
 * Whether a text matches a schema's `pattern`. One that is no regular expression rules nothing out,
 * as in an HTML field: the site still checks what it is sent.
 */
export function fitsPattern(text: string, pattern: string): boolean {
  try {
    return new RegExp(pattern, 'u').test(text);
  } catch {
    return true;
  }
}

/**
 * Whether a host, with or without a port, is the reader's own machine: `localhost`, a name under
 * `.localhost`, `127.0.0.0/8` or `::1`.
 */
export function isLoopback(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === '::1') return true;
  const name = lower.replace(/:\d+$/, '');
  if (name === 'localhost' || name.endsWith('.localhost') || name === '[::1]') return true;
  const parts = name.split('.');
  return (
    parts.length === 4 &&
    parts[0] === '127' &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) < 256)
  );
}

/** A marker key a journey uses, and the step that names it. The goal's markers have no step. */
export interface MarkerUse {
  key: string;
  step?: string;
}

/**
 * Every marker key a journey uses, in document order: what its steps act on, what its branches and
 * its out-of-band confirmations wait for, and what its goal looks for. A key can come up twice.
 * It takes an unfinished draft too.
 */
export function markersOf(journey: JourneyData): MarkerUse[] {
  const found: MarkerUse[] = [];
  for (const { step } of locateSteps(journey.steps)) {
    const id = stepId(step);
    const keys = [
      locatorOf(step)?.key,
      // The element the site shows once approval arrives.
      step.approved,
      ...(Array.isArray(step.branch) ? step.branch : []).map((each) => each?.when?.marker),
    ];
    for (const key of keys) if (typeof key === 'string') found.push({ key, step: id });
  }
  for (const end of [journey.goal?.start, journey.goal?.done]) {
    if (typeof end?.marker === 'string') found.push({ key: end.marker });
  }
  return found;
}

/** A variable a journey uses, and the step that takes its value. */
export interface VariableUse {
  name: string;
  step: string;
}

/**
 * Every variable a journey takes a value from, in document order. A name can come up twice. It
 * takes an unfinished draft too.
 */
export function variablesOf(journey: Pick<JourneyData, 'steps'>): VariableUse[] {
  return [...locateSteps(journey.steps)].flatMap(({ step }) =>
    typeof step.variable === 'string' ? [{ name: step.variable, step: stepId(step) }] : [],
  );
}
