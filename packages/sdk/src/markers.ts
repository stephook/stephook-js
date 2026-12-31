/**
 * How the runtime finds elements: by the `data-stephook` a developer put on them, and by
 * `data-stephook-id` where a key repeats. There is no other way, and no fallback: an element
 * that is missing, of the wrong kind or marked twice is never replaced by another.
 */
import type { StepKind } from '@stephook/protocol';

/** A key, and the value that narrows it. A step's state has this shape. */
export interface Mark {
  marker: string;
  value?: string | undefined;
}

export const KEY = 'data-stephook';
const VALUE = 'data-stephook-id';

/** Any marked element. */
export const MARKED = `[${KEY}]`;

/** Keys are lowercase letters, digits and hyphens, so they need no escaping. */
export const withKey = (key: string) => `[${KEY}="${key}"]`;

/** The key an element is marked with. */
export const keyOf = (element: Element) => element.getAttribute(KEY);

/** The public id on an element, which tells it from others with its key. */
export const idOf = (element: Element) => element.getAttribute(VALUE);

/** The same for an id, which may hold any text. */
export const withId = (id: string) => `[${VALUE}=${JSON.stringify(id)}]`;

const fits = (element: Element, { value }: Mark) => value === undefined || idOf(element) === value;

/** Every element with the mark, in document order. */
export const allMarked = (mark: Mark): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(withKey(mark.marker))].filter((each) =>
    fits(each, mark),
  );

/** The marked element a node is, or is inside. */
export function markedAround(target: Element, mark: Mark): Element | null {
  const selector = withKey(mark.marker);
  for (let at = target.closest(selector); at !== null;) {
    if (fits(at, mark)) return at;
    at = at.parentElement?.closest(selector) ?? null;
  }
  return null;
}

/** Whether a person can see the element. One that is only scrolled out of view counts. */
export const isVisible = (element: Element) =>
  element.checkVisibility?.({ visibilityProperty: true }) ?? element.getClientRects().length > 0;

/** The element with a mark: the first visible one, or else the first. A changing page can hold two. */
export function find(mark: Mark): HTMLElement | undefined {
  const all = allMarked(mark);
  return all.find(isVisible) ?? all[0];
}

/** The labels a click on which reaches the element: many sites hide the radio and style its label. */
export const labelsOf = (element: Element): Element[] => [
  ...((element as HTMLInputElement).labels ?? []),
];

/** The marked elements a person can see, or whose label they can. */
const shown = (mark: Mark) =>
  allMarked(mark).filter((each) => [each, ...labelsOf(each)].some(isVisible));

/**
 * Whether two separate elements a person can see have the mark. One may be a copy, such as in a
 * review that a visitor wrote. One inside the other is the same control.
 */
export function isAmbiguous(mark: Mark): boolean {
  const [first, ...others] = shown(mark);
  return others.some((other) => !first!.contains(other));
}

/** What is wrong with how a step's element is marked: missing, the wrong kind, or repeated. */
export const problemWith = (kind: StepKind, mark: Mark): MarkerProblem | undefined =>
  markerProblem(kind, allMarked(mark), shown(mark), isAmbiguous(mark));

export const NATIVE = 'input, select, textarea';
/** The options of a custom list. */
export const PICKS = '[role=option], [role=radio], [role=menuitemradio]';

/** The native control an element is or holds. A group of radio buttons gives its first. */
export const controlOf = (element: Element) =>
  (element.matches(NATIVE) ? element : element.querySelector(NATIVE)) as
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;

/** Whether a field has an answer, given or preset. An unticked checkbox is an answer. */
export function hasValue(element: Element, mark?: Mark): boolean {
  // Radio buttons that share a key are one field: any of them may hold the answer.
  if (mark && element.matches('[type=radio]')) {
    return allMarked(mark).some((each) => each.matches(':checked'));
  }
  const control = controlOf(element);
  if (control?.matches('[type=radio]'))
    return element.querySelector(':checked') !== null || control.matches(':checked');
  if (control?.matches('[type=checkbox]')) return true;
  if (control) return control.value !== '';
  if (element.querySelector('[aria-checked=true], [aria-selected=true]')) return true;
  return element.matches(PICKS) ? false : (element.textContent ?? '').trim() !== '';
}

/** What a person can press. */
const PRESSABLE =
  'button, a[href], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], summary, [role=button], [role=link], [role=checkbox], [role=menuitem], [role=tab], [role=option]';
/** What takes a typed value. A checkbox takes true or false. */
const FILLABLE =
  'input:not([type=hidden], [type=button], [type=submit], [type=reset], [type=image], [type=radio], [type=file]), textarea, select, [contenteditable]:not([contenteditable=false])';
/** One thing to pick among several. */
export const CHOICE =
  'input[type=radio], input[type=checkbox], [role=radio], [role=checkbox], [role=option], [role=menuitemradio]';
/** A custom list, or the control that opens one elsewhere on the page. */
const LIST = '[role=radiogroup], [role=listbox], [role=combobox], [aria-controls], [aria-owns]';

/** Whether the element is one a step of this kind can use. */
export function fitsKind(kind: StepKind, element: Element): boolean {
  switch (kind) {
    case 'fill':
      return element.matches(FILLABLE);
    case 'choose':
      return (
        element.matches(`select, ${CHOICE}, ${LIST}`) || element.querySelector(CHOICE) !== null
      );
    case 'click':
      return element.matches(PRESSABLE);
    case 'confirm':
      // The site's own control, or its dialog, which holds an approve button with its own key.
      return (
        element.matches(`${PRESSABLE}, [role=switch]`) ||
        element.querySelector(withKey(`${keyOf(element)}-approve`)) !== null
      );
    default:
      return true;
  }
}

/** What a step of each kind needs, for the error that says an element is not it. */
export const kindNeeds: Record<StepKind, string> = {
  fill: 'an input, a textarea, a select or an editable element',
  choose: 'a select, a group of radio buttons, or checkboxes',
  click: 'a button, a link, a checkbox, a radio button or an element with such a role',
  confirm: 'a button, a link, a checkbox or an element with such a role',
  waitFor: 'an element',
  read: 'an element',
  branch: 'an element',
};

/** An element as an error names it, such as `<div>` or `<input type="hidden">`. */
export function describeElement(element: Element): string {
  const type = element.getAttribute('type');
  const role = element.getAttribute('role');
  const name = element.localName;
  return `<${name}${type ? ` type="${type}"` : ''}${role ? ` role="${role}"` : ''}>`;
}

/** A mark as an error names it. */
export const describeMark = ({ marker, value }: Mark) =>
  `${KEY}="${marker}"${value === undefined ? '' : ` ${VALUE}="${value}"`}`;

/** What is wrong with the marking of a step's element. */
export interface MarkerProblem {
  problem: 'missing' | 'wrong_kind' | 'repeated';
  /** What was found: the element, or how many. */
  found: string;
}

/**
 * Checks the elements that carry a step's mark. `shown` are the ones a person can see, and
 * `separate` whether two of those are apart, not one inside the other.
 */
export function markerProblem(
  kind: StepKind,
  all: readonly Element[],
  shown: readonly Element[],
  separate: boolean,
): MarkerProblem | undefined {
  const [first] = all;
  if (first === undefined) return { problem: 'missing', found: 'no element' };
  // One marked element inside another is the same control: the outer one says what kind it is.
  const candidates = (shown.length > 0 ? shown : all).filter(
    (each, _, list) => !list.some((other) => other !== each && other.contains(each)),
  );
  const wrong = candidates.find((each) => !fitsKind(kind, each));
  if (wrong !== undefined) return { problem: 'wrong_kind', found: describeElement(wrong) };
  // Radio buttons or checkboxes may share a key: together they are the one control.
  const isGroup = kind === 'choose' && candidates.every((each) => each.matches(CHOICE));
  if (separate && !isGroup) return { problem: 'repeated', found: `${shown.length} elements` };
  return undefined;
}

/** A sentence for whoever fixes the page. */
export function explainProblem(
  { problem, found }: MarkerProblem,
  kind: StepKind,
  mark: Mark,
): string {
  const named = describeMark(mark);
  if (problem === 'missing') return `No element on the page has ${named}.`;
  if (problem === 'wrong_kind') {
    return `The element with ${named} is ${found}, and a ${kind} step needs ${kindNeeds[kind]}.`;
  }
  return `${found} on the page have ${named}, so none was used. Give each a ${VALUE}, and the step { key, value }.`;
}
