/** What the observer reads from the page. Nothing here writes to it. */
import { controlOf, find, isVisible, markedAround, NATIVE, PICKS, type Mark } from '../markers';

/** Whether an event's target is the marked element, or inside it. */
export const within = (target: Element, mark: Mark) => markedAround(target, mark) !== null;

export function isMarkerVisible(mark: Mark): boolean {
  const element = find(mark);
  return element !== undefined && isVisible(element);
}

const isToggle = (element: Element) => element.matches('input[type=radio], input[type=checkbox]');

/** Whether another element is on top of all of it. Parts outside the window can't tell. */
function isCovered(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  let tested = false;
  for (const [x, y] of [
    [0.5, 0.5],
    [0.1, 0.1],
    [0.9, 0.1],
    [0.1, 0.9],
    [0.9, 0.9],
  ] as const) {
    const hit = document.elementFromPoint(left + width * x, top + height * y);
    if (hit === null) continue;
    tested = true;
    if (element.contains(hit) || hit.contains(element)) return false;
    const label = hit.closest('label');
    if (label && (label.contains(element) || label.control === element)) return false;
  }
  return tested;
}

/** Whether a person could use the element now: shown, enabled and not covered. */
export function isUsable(element: Element): boolean {
  if (!isVisible(element)) return false;
  const control = controlOf(element) ?? element;
  if (control.matches(':disabled') || element.closest('[aria-disabled=true]')) return false;
  return !isCovered(element);
}

/**
 * The checkbox or switch a target is in: the event that changes it, and whether that ticks it.
 * A custom one changes after the click, so its state before it is turned around.
 */
export function boxOf(target: Element): { event: string; ticks: boolean } | undefined {
  if (target.matches('input[type=checkbox]')) {
    return { event: 'change', ticks: (target as HTMLInputElement).checked };
  }
  const box = target.closest('[role=checkbox], [role=switch]');
  return box ? { event: 'click', ticks: box.getAttribute('aria-checked') !== 'true' } : undefined;
}

export const isButton = (element: Element) =>
  element.matches('button, a[href], [role=button], input[type=submit], input[type=button]');

/** What a person reads there: a control's value, or the text as rendered. */
export function textOf(element: Element): string {
  if (element.matches(NATIVE)) return (element as HTMLInputElement).value;
  return (element as HTMLElement).innerText ?? element.textContent ?? '';
}

/**
 * Whether an event gives an answer in a field. A click counts on a radio button, which fires no
 * `change` when it was already picked, and on a custom option.
 */
export function answersField(event: Event, target: Element, marked: Element): boolean {
  if (event.type === 'change') return true;
  if (event.type !== 'click') return false;
  if (isToggle(target)) return true;
  return target.closest(PICKS) !== null && marked.querySelector(NATIVE) === null;
}

/** Whether `target` is an option of a custom list that the marked element opened elsewhere. */
export function isOptionOf(target: Element, marked: Element): boolean {
  const option = target.closest(PICKS);
  if (option === null) return false;
  const opener = marked.matches('[aria-controls], [aria-owns]')
    ? marked
    : marked.querySelector('[aria-controls], [aria-owns]');
  const ids = `${opener?.getAttribute('aria-controls') ?? ''} ${opener?.getAttribute('aria-owns') ?? ''}`;
  return ids.split(/\s+/).some((id) => id !== '' && document.getElementById(id)?.contains(option));
}

/**
 * The site's message for a field it refuses, as WCAG 3.3.1 has it: `aria-invalid`, and a message
 * linked by `aria-errormessage` or `aria-describedby`. `undefined` without both.
 */
export function rejectionOf(marked: Element): string | undefined {
  const invalid = '[aria-invalid]:not([aria-invalid=false], [aria-invalid=""])';
  const field = marked.matches(invalid) ? marked : marked.querySelector(invalid);
  if (field === null) return undefined;
  for (const attribute of ['aria-errormessage', 'aria-describedby']) {
    const message = (field.getAttribute(attribute) ?? '')
      .split(/\s+/)
      .map((id) => (id === '' ? null : document.getElementById(id)))
      .filter((element) => element !== null)
      .filter(isVisible)
      .map((element) => textOf(element).trim())
      .filter(Boolean)
      .join(' ');
    if (message !== '') return message;
  }
  return undefined;
}
