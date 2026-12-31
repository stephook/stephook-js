import {
  intentLabel,
  intentObjects,
  intents,
  intentVerbs,
  intentWrites,
  parseIntent,
  type Intent,
} from '@stephook/protocol';
import type { PageMarker } from '@stephook/sdk/testing';
import type { StepDraft } from './draft';
import { schemaFor } from './schema';

/** A first version of a journey, from what is marked on the page. No AI: only what elements are. */

export interface First {
  start?: string;
  done?: string;
  steps: StepDraft[];
  /** What is marked and not in it, and why. */
  leftOut: { key: string; why: string }[];
}

/** An element that holds others. A form with a checkbox in it would pass for a list. */
const HOLDS_OTHERS = /^<(form|main|section|article|dialog|header|footer|nav)\b/;

export function firstVersion(markers: readonly PageMarker[], intent: Intent): First {
  const steps: StepDraft[] = [];
  const leftOut: First['leftOut'] = [];
  const acting = markers.filter(
    ({ steps: kinds, element }) => kinds.length > 0 && !HOLDS_OTHERS.test(element),
  );
  const still = markers.filter((marker) => !acting.includes(marker));
  const buttons = acting.filter(
    ({ steps: kinds, element, count, ids }) =>
      !kinds.includes('fill') &&
      !kinds.includes('choose') &&
      kinds.includes('click') &&
      !element.startsWith('<a') &&
      (count === undefined || ids === undefined),
  );
  const last = buttons.at(-1);
  for (const marker of acting) {
    const { key, element, secret } = marker;
    const isBox = element.includes('type="checkbox"');
    if (secret) leftOut.push({ key, why: 'a secret is for the visitor to type' });
    else if (marker.steps.includes('choose') && !(isBox && marker.options === undefined)) {
      steps.push({ choose: key, schema: schemaFor(marker)! });
    } else if (marker.steps.includes('fill')) steps.push({ fill: key, schema: schemaFor(marker)! });
    else if (!buttons.includes(marker)) {
      leftOut.push({
        key,
        why: element.startsWith('<a') ? 'it is a link' : 'it is on several elements',
      });
    } else steps.push(marker === last && intentWrites(intent) ? { confirm: key } : { click: key });
  }
  const start =
    still.find(({ state }) => state !== 'hidden') ??
    markers.find(({ state }) => state !== 'hidden');
  const done = still.findLast((marker) => marker.state === 'hidden' && marker !== start);
  if (done && !intentWrites(intent) && steps.length > 0) {
    steps.push({ read: done.key, schema: { type: 'string' } });
  }
  return {
    ...(start ? { start: start.key } : {}),
    ...(done ? { done: done.key } : {}),
    steps,
    leftOut,
  };
}

/** What people call things that the list of tasks calls something else. */
const ALSO: Record<string, string> = {
  book: 'create reservation appointment',
  reserve: 'create reservation',
  buy: 'create order',
  sign: 'create account',
  join: 'create subscription account',
  subscribe: 'create subscription',
  contact: 'request enquiry',
  ask: 'request enquiry quote',
  apply: 'create application',
  find: 'search',
  see: 'view',
  get: 'check',
  price: 'quote',
  refund: 'create return',
  update: 'change',
  delete: 'cancel',
  log: 'sign_in account',
  visit: 'appointment',
  table: 'reservation',
  ticket: 'reservation',
};

/** Every kind of task, those that share the most words with what was typed first. */
export function intentsFor(title: string): { value: Intent; label: string; hint: string }[] {
  const typed = title.toLowerCase().match(/[a-z]+/g) ?? [];
  const words = typed.flatMap((word) => [word, ...(ALSO[word]?.split(' ') ?? [])]);
  const score = (intent: Intent) => {
    const { verb, object } = parseIntent(intent);
    return words.filter((word) => word === verb || word === object).length;
  };
  return intents
    .map((value) => {
      const { verb, object } = parseIntent(value);
      const about =
        object === 'other' ? intentVerbs[verb].description : intentObjects[object].description;
      return { value, label: intentLabel(value), hint: about };
    })
    .map((choice, at) => ({ choice, at, score: score(choice.value) }))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .map(({ choice }) => choice);
}

/** An id from what a person typed: `Book a visit` is `book-a-visit`. */
export function idFrom(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug.length < 2 ? 'my-journey' : slug;
}

export const toolNameFrom = (id: string) => id.replaceAll('-', '_');
