/**
 * How the runtime finds elements: by the `data-stephook` a developer put on them, and by
 * `data-stephook-id` where a key repeats. There is no other way, and no fallback: an element
 * that is missing, of the wrong kind or marked twice is never replaced by another.
 *
 * Up to 0.8 the attributes were `data-stephook-key` and `data-stephook-value`. Those still work,
 * for now. On an element that has both, the new one counts.
 */
import type { StepKind } from '@stephook/protocol';

/** A key, and the value that narrows it. A step's state has this shape. */
export interface Mark {
  marker: string;
  value?: string | undefined;
}

const KEY = 'data-stephook';
const VALUE = 'data-stephook-id';
const OLD_KEY = 'data-stephook-key';
const OLD_VALUE = 'data-stephook-value';

/** Any marked element. */
export const MARKED = `[${KEY}],[${OLD_KEY}]`;

/** Keys are lowercase letters, digits and hyphens, so they need no escaping. */
export const withKey = (key: string) => `[${KEY}="${key}"],[${OLD_KEY}="${key}"]:not([${KEY}])`;

/** The key an element is marked with. */
export const keyOf = (element: Element) =>
  element.getAttribute(KEY) ?? element.getAttribute(OLD_KEY);

/** The public id on an element, which tells it from others with its key. */
export const idOf = (element: Element) =>
  element.getAttribute(VALUE) ?? element.getAttribute(OLD_VALUE);

/** The same for an id, which may hold any text. */
export const withId = (id: string) => {
  const text = JSON.stringify(id);
  return `[${VALUE}=${text}],[${OLD_VALUE}=${text}]:not([${VALUE}])`;
};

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
