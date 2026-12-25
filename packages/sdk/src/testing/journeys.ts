import { readFileSync } from 'node:fs';
import { findBundle } from '@stephook/protocol/local';
import type { JourneyData, SignedBundle, SiteBundle } from '@stephook/protocol';
import type { Page } from '@playwright/test';
import { listen } from './page';

/**
 * Where the helper learns what a journey's steps are, so that it knows which step is a `confirm`:
 * the journeys themselves, a site bundle, a signed bundle as `stephook pull` leaves it, or the path
 * of a file holding either. Nothing is fetched, and a signature is not checked: this is test data.
 */
export type JourneysSource = readonly JourneyData[] | SiteBundle | SignedBundle | string;

function isSigned(value: unknown): value is SignedBundle {
  return typeof value === 'object' && value !== null && 'payload' in value && 'signatures' in value;
}

/** The journeys a source holds. */
export function journeysFrom(source: JourneysSource): JourneyData[] {
  let value: unknown = source;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(readFileSync(value, 'utf8'));
    } catch (error) {
      throw new Error(
        `Could not read journeys from "${source as string}": ${(error as Error).message}`,
        { cause: error },
      );
    }
  }
  if (isSigned(value)) {
    value = JSON.parse(Buffer.from((value as SignedBundle).payload, 'base64url').toString('utf8'));
  }
  if (Array.isArray(value)) return value as JourneyData[];
  const journeys = (value as { journeys?: unknown } | null)?.journeys;
  if (Array.isArray(journeys)) return journeys as JourneyData[];
  throw new Error(
    'Journeys must be an array of journeys, a site bundle or a signed bundle, or the path of a file with one of them.',
  );
}

const served = new WeakMap<Page, string>();

/** Remembers which file `serveLocalBundle` serves to a page. */
export function rememberServed(page: Page, file: string): void {
  served.set(page, file);
}

/**
 * The journey with this id in the file the page is served, or else in the project's own local
 * drafts or pulled file. `undefined` when there is none: a page can hold journeys of its own.
 */
export function ownJourney(page: Page, id: string): JourneyData | undefined {
  const file = served.get(page) ?? findBundle(process.cwd())?.file;
  if (file === undefined) return undefined;
  try {
    return journeysFrom(file).find((each) => each.id === id);
  } catch {
    return undefined;
  }
}

/**
 * Gives the page's SDK these journeys, as fixture data for a test. Journeys are written in the
 * dashboard and served in the site bundle, so an example app holds none: its test supplies them
 * here instead. They are registered as soon as the page sets `window.stephook`, on every page
 * load of this page, and on the page that is already open.
 */
export async function provideJourneys(page: Page, source: JourneysSource): Promise<void> {
  const journeys = journeysFrom(source);
  await page.addInitScript(listen, journeys);
  await page.evaluate(listen, journeys).catch(() => undefined);
}
