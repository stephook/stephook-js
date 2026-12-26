/**
 * What an adapter does on the page: find a marked element, and act on it as a person would. It only
 * ever uses a control that a person could use at that moment, and never changes anything else.
 */

import type { StepKind } from '@stephook/protocol';
import {
  allMarked,
  describeMark,
  explainProblem,
  idOf,
  markerProblem,
  type Mark,
  type MarkerProblem,
} from '../markers';

/** Why an element can't be used now. `marking` when the page's markers are what is wrong. */
export type Obstacle = {
  kind: 'not_found' | 'not_operable';
  message: string;
  marking?: MarkerProblem;
};

export function isVisible(element: Element): boolean {
  if (typeof element.checkVisibility !== 'function') return element.isConnected;
  return element.checkVisibility({ visibilityProperty: true });
}

/** The marked element, the visible one first: a page that is changing can hold two. */
export function find(mark: Mark): HTMLElement | undefined {
  const found = allMarked(mark);
  return found.find(isVisible) ?? found[0];
}

export const isShown = (mark: Mark) => allMarked(mark).some(isVisible);

export const isDisabled = (element: Element) =>
  element.matches(':disabled') ||
  element.closest('[aria-disabled="true"], [inert]') !== null ||
  (element as HTMLInputElement).readOnly === true;

/** The labels a click on which reaches the element: many sites hide the radio and style its label. */
export const labelsOf = (element: Element): Element[] => [
  ...((element as HTMLInputElement).labels ?? []),
];

/** Whether something else, such as a cookie banner, is on top of the element. */
export function isCovered(element: Element): boolean {
  const hit = () => {
    const { left, top, width, height } = element.getBoundingClientRect();
    if (width === 0 || height === 0) return undefined;
    return document.elementFromPoint(left + width / 2, top + height / 2);
  };
  const reaches = (at: Element | null | undefined) => {
    // Inside an open shadow root the page only sees its host.
    const root = element.getRootNode();
    const own = root instanceof ShadowRoot ? root.host : element;
    return (
      own.contains(at ?? null) || labelsOf(element).some((label) => label.contains(at ?? null))
    );
  };
  if (typeof document.elementFromPoint !== 'function' || reaches(hit())) return false;
  // Off screen, or under a sticky header: a person would scroll to it.
  element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const at = hit();
  return at !== null && at !== undefined && !reaches(at);
}

/**
 * What stops a person from using the element now, or nothing. An element of the wrong kind for the
 * step, or one of two a person can see with the mark, is not used: one may be a copy, such as in
 * a review that a visitor wrote. One inside the other is the same control.
 */
export function obstacle(mark: Mark, kind: StepKind): Obstacle | undefined {
  const all = allMarked(mark);
  const seen = all.filter((each) => [each, ...labelsOf(each)].some(isVisible));
  const separate = seen.slice(1).some((other) => !seen[0]!.contains(other));
  const marking = markerProblem(kind, all, seen, separate);
  if (marking) {
    return {
      kind: marking.problem === 'missing' ? 'not_found' : 'not_operable',
      message: explainProblem(marking, kind, mark),
      marking,
    };
  }
  const element = find(mark)!;
  const wrong = (why: string): Obstacle => ({
    kind: 'not_operable',
    message: `The element with ${describeMark(mark)} ${why}.`,
  });
  const shown = [element, ...labelsOf(element)].find(isVisible);
  if (shown === undefined) return wrong('is hidden');
  if (isDisabled(element)) return wrong('is disabled');
  if (isCovered(shown)) return wrong('is covered by something else on the page');
  return undefined;
}

/** A value the control can't take. The message is for the agent. */
export class Refused extends Error {}
/** The marked element is not a control this step can use. */
export class NotAControl extends Error {}

const squash = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Runs the events of a press, then the click, which does what the element does. */
export function click(element: HTMLElement): void {
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, detail: 1 };
  const pointer = { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  element.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
  if (element.dispatchEvent(new MouseEvent('mousedown', { ...init, buttons: 1 }))) {
    element.focus({ preventScroll: true });
  }
  element.dispatchEvent(new PointerEvent('pointerup', pointer));
  element.dispatchEvent(new MouseEvent('mouseup', init));
  element.click();
}

const changed = (element: Element) => element.dispatchEvent(new Event('change', { bubbles: true }));

/** Sets a value past the one a framework such as React puts on the element itself. */
function setValue(element: HTMLElement, value: string) {
  const prototype = Object.getPrototypeOf(element) as object;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
}

const isText = (element: Element): element is HTMLInputElement | HTMLTextAreaElement =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement &&
    !['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'image', 'hidden'].includes(
      element.type,
    ));

/**
 * Whether pressing the element only goes to another page of this site: a link with an `href` on
 * the same origin, not inside a form. A link presses only these by itself. Any other button may
 * change something, so the user presses it.
 */
export function isNavigation(element: Element): boolean {
  const anchor = element.closest('a[href]');
  if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute('download')) return false;
  if (element !== anchor && element.closest('button, input, form') !== null) return false;
  try {
    const url = new URL(anchor.href, location.href);
    return url.origin === location.origin && /^https?:$/.test(url.protocol);
  } catch {
    return false;
  }
}

/** A field's name or id that says it takes a payment detail, though its `autocomplete` doesn't. */
const PAYMENT_NAME = /card.?(number|num|no)|cvv|cvc|csc|iban|sort.?code|account.?number/i;

/**
 * Whether the field is for a password, a payment detail or a one-time code, by what the page says
 * of it: its type, its `autocomplete`, or a name or id such as `card_number`, `cvv` or `iban`. A
 * link never fills one.
 */
export function isSecret(element: Element): boolean {
  const field = element.matches('input') ? element : (element.querySelector('input') ?? element);
  const named = `${field.getAttribute('name') ?? ''} ${field.id}`;
  return (
    (field as HTMLInputElement).type === 'password' ||
    /\b(cc-|(current|new)-password|one-time-code)/.test(field.getAttribute('autocomplete') ?? '') ||
    PAYMENT_NAME.test(named)
  );
}

/** What a text field holds now: the user, or the page itself, may have filled it in already. */
export function textIn(element: HTMLElement): string {
  if (isText(element)) return element.value;
  return element.isContentEditable ? squash(element.textContent) : '';
}

/** Whether the page says that what the field holds is wrong, in any way it can. */
export const isWrong = (mark: Mark): boolean =>
  complaint(mark) !== undefined ||
  (find(mark) as HTMLInputElement | undefined)?.validity?.valid === false;

/** Types into a field, or sets a checkbox. */
export function fill(element: HTMLElement, value: unknown): void {
  if (element instanceof HTMLInputElement && element.type === 'checkbox') {
    if (element.checked === (value === true || value === 'true')) changed(element);
    else click(element);
    return;
  }
  if (element instanceof HTMLSelectElement) return choose(element, value);
  if (
    element.isContentEditable ||
    element.matches('[contenteditable]:not([contenteditable=false])')
  ) {
    element.focus({ preventScroll: true });
    element.textContent = String(value);
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: String(value),
      }),
    );
    element.blur();
    // An editable element fires no `change`, and one that never had the focus no `focusout`.
    element.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    return;
  }
  if (!isText(element)) throw new NotAControl('is not a field that takes a value');

  const wanted = String(value);
  if (element.maxLength >= 0 && wanted.length > element.maxLength) {
    throw new Refused(`This field takes at most ${element.maxLength} characters.`);
  }
  const before = element.value;
  element.focus({ preventScroll: true });
  setValue(element, wanted);
  if (element.value === '' && wanted !== '') {
    // A date or number field drops what it can't read. Nothing was sent to the site.
    setValue(element, before);
    throw new Refused(
      `This field takes ${element.type === 'date' ? 'a date as YYYY-MM-DD' : `a ${element.type} value`}.`,
    );
  }
  element.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'insertText',
      data: wanted,
    }),
  );
  changed(element);
  element.blur();
}

interface Choice {
  /** The option's public id: its `data-stephook-id`. */
  id: string | null;
  value: string | undefined;
  label: string;
  disabled: boolean;
  isChosen: boolean;
  pick(): void;
}

export function choices(element: HTMLElement, group: HTMLElement[] = [element]): Choice[] {
  if (element instanceof HTMLSelectElement) {
    return [...element.options].map((option) => ({
      id: idOf(option),
      value: option.value,
      label: squash(option.label),
      disabled: option.disabled || option.closest('optgroup')?.disabled === true,
      isChosen: option.selected,
      pick() {
        element.focus({ preventScroll: true });
        setValue(element, option.value);
        element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        changed(element);
        element.blur();
      },
    }));
  }
  const options = 'input[type="radio"], input[type="checkbox"], [role="radio"], [role="option"]';
  // Radio buttons or checkboxes that share a key are one control.
  const marked = element.matches(options) ? group : [];
  const all = new Set([...marked, ...element.querySelectorAll<HTMLElement>(options)]);
  return [...all].map((option) => {
    const label = labelsOf(option)[0] as HTMLElement | undefined;
    const isInput = option instanceof HTMLInputElement;
    return {
      id: idOf(option),
      value: isInput ? option.value : option.dataset.value,
      label: squash(option.getAttribute('aria-label') ?? (label ?? option).textContent),
      disabled: isDisabled(option) || !(isVisible(option) || (label && isVisible(label))),
      isChosen: isInput
        ? option.checked
        : (option.getAttribute('aria-checked') ?? option.getAttribute('aria-selected')) === 'true',
      pick: () => click(isVisible(option) || !label ? option : label),
    };
  });
}

/**
 * Picks from a select, a radio group or a list of options, by value or by the words it shows.
 * `group` is every element that shares the mark. With `byId`, the option is the one whose
 * `data-stephook-id` is the value, and nothing an option shows is matched.
 */
export function choose(
  element: HTMLElement,
  value: unknown,
  group?: HTMLElement[],
  byId = false,
): void {
  const all = choices(element, group);
  if (all.length === 0 && !(element instanceof HTMLSelectElement)) {
    throw new NotAControl('has no options to choose from');
  }
  const wanted = squash(String(value));
  const offered = all.filter(({ disabled }) => !disabled);
  const choice = byId
    ? offered.find((each) => each.id === String(value))
    : (offered.find((each) => each.value === wanted) ??
      offered.find((each) => same(each.label, wanted)));
  if (choice === undefined) {
    const list = byId
      ? offered.flatMap(({ id }) => (id === null ? [] : [id]))
      : offered.filter((each) => each.value !== '').map((each) => each.value ?? each.label);
    throw new Refused(
      `The page doesn't offer "${wanted}".${list.length > 0 ? ` It offers: ${list.slice(0, 50).join(', ')}.` : ''}`,
    );
  }
  if (choice.isChosen) {
    changed(element instanceof HTMLSelectElement ? element : chosenIn(element, group));
  } else choice.pick();
}

const CHOSEN = 'input:checked, [aria-checked="true"], [aria-selected="true"]';

const chosenIn = (element: HTMLElement, group: HTMLElement[] = []) =>
  group.find((each) => each.matches(CHOSEN)) ??
  element.querySelector<HTMLElement>(CHOSEN) ??
  element;

/** Whether the control already has this value. */
export function holds(
  element: HTMLElement,
  value: unknown,
  group?: HTMLElement[],
  byId = false,
): boolean {
  const wanted = squash(String(value));
  if (byId) {
    return choices(element, group).some((each) => each.isChosen && each.id === String(value));
  }
  if (element instanceof HTMLInputElement && element.type === 'checkbox') {
    return element.checked === (wanted === 'true');
  }
  if (isText(element)) return squash(element.value) === wanted;
  if (group === undefined && element.isContentEditable)
    return squash(element.textContent) === wanted;
  return choices(element, group).some(
    (each) => each.isChosen && (each.value === wanted || same(each.label, wanted)),
  );
}

/** The site's message on a field it marks as invalid (WCAG 3.3.1), or nothing if it is not. */
export function complaint(mark: Mark): string | undefined {
  const element = find(mark);
  const invalid = element?.matches('[aria-invalid]:not([aria-invalid="false"])')
    ? element
    : element?.querySelector('[aria-invalid]:not([aria-invalid="false"])');
  if (!invalid || !isVisible(invalid)) return undefined;
  for (const attribute of ['aria-errormessage', 'aria-describedby']) {
    const ids = invalid.getAttribute(attribute)?.split(/\s+/) ?? [];
    const texts = ids
      .map((id) => document.getElementById(id))
      .filter((each) => each !== null && isVisible(each))
      .map((each) => squash(each!.textContent));
    const message = texts.filter(Boolean).join(' ');
    if (message) return message;
  }
  return '';
}
