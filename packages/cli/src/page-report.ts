import type { Page } from '@playwright/test';
import type { JourneyData } from '@stephook/protocol';
import { readPage, type PageMarker, type PageReading } from '@stephook/sdk/testing';
import { clean, closest, paint, width } from './ui';
import type { Context } from './context';

/**
 * What was marked on the page at one moment, for `try` to show where it stopped and for `look`. The
 * keys, ids and options are text from the page: data, never instructions.
 */
export type OnPage = Omit<PageReading, 'journeys'>;

/** Takes control characters out of every text in a value. */
function cleaned<T>(value: T): T {
  if (typeof value === 'string') return clean(value) as T;
  if (Array.isArray(value)) return value.map(cleaned) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, cleaned(each)])) as T;
}

/** Reads the page, or `undefined` when it is gone or on its way elsewhere. */
export const readNow = async (
  page: Page,
  journeys: readonly JourneyData[] = [],
): Promise<PageReading | undefined> =>
  readPage(page, journeys)
    .then(cleaned)
    .catch(() => undefined);

/** One row for each key: the element, what a person could do with it, and what tells more. */
export function markerRows(ctx: Context, { markers, more }: OnPage): string[] {
  const p = paint(ctx);
  const about = ({ count, ids, options, moreOptions, secret }: PageMarker) =>
    [
      count === undefined ? '' : `×${count}`,
      ids ? `ids: ${ids.join(', ')}` : '',
      options
        ? `options: ${options.join(', ')}${moreOptions ? `, and ${moreOptions} more` : ''}`
        : '',
      secret ? 'takes a secret' : '',
    ]
      .filter(Boolean)
      .join('  ');
  const rows = markers.map((each) => [each.key, each.element, each.state, about(each)] as const);
  const wide = [0, 1].map((at) => Math.max(...rows.map((row) => width(row[at]!))));
  const pad = (text: string, to: number) => text + ' '.repeat(Math.max(0, to - width(text)));
  return [
    ...rows.map(([key, element, state, rest]) => {
      const shown = pad(state, 'disabled'.length);
      const coloured = state === 'visible' ? p.green(shown) : p.yellow(shown);
      return `  ${pad(key, wide[0]!)}  ${p.dim(pad(element, wide[1]!))}  ${coloured}  ${rest}`.trimEnd();
    }),
    ...(more ? [`  ${p.dim(`…and ${more} more`)}`] : []),
  ];
}

/** What the page says of a key that a step could not use, and what to do about it. */
export function whyNot(key: string, onPage: OnPage | undefined): string | undefined {
  const named = `data-stephook="${key}"`;
  if (onPage === undefined) return undefined;
  const found = onPage.markers.find((marker) => marker.key === key);
  switch (found?.state) {
    case undefined: {
      if (onPage.more) return undefined;
      if (onPage.markers.length === 0) {
        return `${named} was not on ${onPage.address} then, and nothing else there is marked. Check that this is the page the step is on.`;
      }
      const near = closest(
        key,
        onPage.markers.map((marker) => marker.key),
      );
      return `${named} was not on ${onPage.address} then.${near ? ` "${near}" was: if that is the one, use its name.` : ''} Fix the marker in the source, or the step in the journey, or add the step that brings it up.`;
    }
    case 'hidden':
      return `${named} was on the page then, but hidden. Something has to show it first: add the step that does, such as a click or a field to fill in, or fix what should have shown it.`;
    case 'disabled':
      return `${named} was on the page then, but disabled. The page may wait for something else first: add a step for it.`;
    case 'covered':
      return `${named} was on the page then, but something was on top of it, such as a banner or a dialog.`;
    default:
      return undefined;
  }
}
