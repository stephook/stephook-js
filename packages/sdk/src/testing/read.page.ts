/**
 * What `readPage` runs inside the page. The build turns this file, with what it imports, into one
 * script inside `@stephook/sdk/testing`, so it judges an element by the SDK's own rules and adds
 * nothing to what a visitor's page loads.
 */
import type { StepKind } from '@stephook/protocol';
import {
  allMarked,
  describeElement,
  fitsKind,
  idOf,
  keyOf,
  MARKED,
  type Mark,
  isVisible,
  labelsOf,
} from '../markers';
import { isAt } from '../path';
import { choices, isCovered, isDisabled, isSecret, isShown, obstacle } from '../perform/page';
import type { ElementState, PageJourney, PageMarker, StepTrouble } from './read';

/** A journey, with only what the page is asked about. */
export interface Asked {
  id: string;
  start?: string | undefined;
  /** The marker that shows the journey can start. */
  shows: string;
  steps: { step: string; kind: StepKind; mark: Mark }[];
}

export interface Answer {
  address: string;
  markers: PageMarker[];
  more: number;
  journeys: PageJourney[];
}

const MAX_KEYS = 100;
const MAX_LISTED = 20;
const MAX_TEXT = 80;
const ACTING = ['fill', 'choose', 'click', 'confirm'] as const;

const short = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text);

/** What a person could do with the first of these elements that they can see. */
function stateOf(elements: readonly HTMLElement[]): ElementState {
  for (const element of elements) {
    const seen = [element, ...labelsOf(element)].find(isVisible);
    if (seen === undefined) continue;
    if (!ACTING.some((kind) => fitsKind(kind, element))) return 'visible';
    if (isDisabled(element)) return 'disabled';
    return isCovered(seen) ? 'covered' : 'visible';
  }
  return 'hidden';
}

/** What a `choose` step could pick. Never what is typed or picked now. */
function optionsOf(element: HTMLElement, group: HTMLElement[]): string[] {
  // A checkbox on its own is a yes or no, and its value says nothing.
  if (group.length === 1 && element.matches('input[type=checkbox]')) return [];
  if (!fitsKind('choose', element) || group.some(isSecret)) return [];
  return choices(element, group)
    .filter(({ disabled, value }) => !disabled && value !== '')
    .map(({ value, label }) => short(value ?? label));
}

/** What the page calls an element. Never what a field holds, nor a whole section's text. */
function labelOf(element: HTMLElement): string {
  const words = (from: Element | null | undefined) => {
    const copy = from?.cloneNode(true) as Element | undefined;
    // A label can hold its field, and a field's own text is what somebody typed or could pick.
    for (const field of copy?.querySelectorAll('select, textarea, script, style') ?? []) {
      field.remove();
    }
    return (copy?.textContent ?? '').replace(/\s+/g, ' ').trim();
  };
  const named = (element.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => (id === '' ? '' : words(document.getElementById(id))));
  // Radio buttons share one key, and the label of the first is an answer, not the question.
  const isOneOfMany = element.matches('input[type=radio], [role=radio]');
  const isButton = element.matches('button, a, summary, [role=button], [role=link]');
  return (
    [
      named.join(' ').trim(),
      isOneOfMany ? '' : element.getAttribute('aria-label')?.trim(),
      ...(isOneOfMany ? [] : labelsOf(element).map(words)),
      isButton
        ? words(element)
        : words(
            (isOneOfMany ? element.closest('fieldset') : element)?.querySelector(':scope > legend'),
          ),
      element.matches('input[type=submit], input[type=button]')
        ? (element as HTMLInputElement).value.trim()
        : element.getAttribute('placeholder')?.trim(),
    ].find((text) => text) ?? ''
  );
}

function describe(key: string): PageMarker {
  const all = allMarked({ marker: key });
  const element = all.find(isVisible) ?? all[0]!;
  const ids = [...new Set(all.map(idOf))].filter((id) => id !== null);
  const options = optionsOf(element, all);
  const label = labelOf(element);
  return {
    key: short(key),
    element: describeElement(element),
    ...(label !== '' && { label: short(label) }),
    state: stateOf(all),
    steps: ACTING.filter((kind) => fitsKind(kind, element)),
    ...(all.length > 1 && { count: all.length }),
    ...(ids.length > 0 && { ids: ids.slice(0, MAX_LISTED).map(short) }),
    ...(options.length > 0 && { options: options.slice(0, MAX_LISTED) }),
    ...(options.length > MAX_LISTED && { moreOptions: options.length - MAX_LISTED }),
    ...(isSecret(element) && { secret: true as const }),
  };
}

/** Why a step couldn't use its element as the page is now. */
function troubleOf(kind: StepKind, mark: Mark): StepTrouble['problem'] | undefined {
  if (kind === 'waitFor' || kind === 'read') {
    if (isShown(mark)) return undefined;
    return allMarked(mark).length > 0 ? 'hidden' : 'missing';
  }
  const found = obstacle(mark, kind);
  if (found === undefined) return undefined;
  if (found.marking) return found.marking.problem;
  const state = stateOf(allMarked(mark));
  return state === 'visible' ? undefined : state;
}

function ask({ id, start, shows, steps }: Asked): PageJourney {
  const [first] = steps;
  const acts = first && first.kind !== 'waitFor' && first.kind !== 'read';
  return {
    id,
    onStartPage: start === undefined || isAt(start),
    // As `perform` has it: the element that says so shows, or the one the first step acts on.
    canStart: isShown({ marker: shows }) || (acts === true && isShown(first.mark)),
    troubles: steps.flatMap(({ step, kind, mark }) => {
      const problem = troubleOf(kind, mark);
      return problem === undefined
        ? []
        : [
            {
              step,
              key: mark.marker,
              ...(mark.value !== undefined && { value: mark.value }),
              problem,
            },
          ];
    }),
  };
}

/** The page's address without its query, which can hold what somebody typed. */
function address(): string {
  const route = location.hash.split('?')[0]!;
  return `${location.origin}${location.pathname}${route.startsWith('#/') ? route : ''}`;
}

export function read(asked: Asked[]): Answer {
  const { scrollX, scrollY } = window;
  const keys = new Set([...document.querySelectorAll(MARKED)].map((each) => keyOf(each)!));
  const answer = {
    address: address(),
    markers: [...keys].slice(0, MAX_KEYS).map(describe),
    more: Math.max(0, keys.size - MAX_KEYS),
    journeys: asked.map(ask),
  };
  // Looking whether something covers an element can scroll to it.
  scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  return answer;
}
