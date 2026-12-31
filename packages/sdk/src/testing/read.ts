import type { Page } from '@playwright/test';
import {
  kindsOf,
  locatorOf,
  stepId,
  walkSteps,
  type JourneyData,
  type StepKind,
} from '@stephook/protocol';
import script from './read.page?script';
import type { Asked } from './read.page';

/** What a person could do with an element now. */
export type ElementState = 'visible' | 'hidden' | 'disabled' | 'covered';

/** One `data-stephook` on the page, with every element that has it. */
export interface PageMarker {
  key: string;
  /** The element, such as `<input type="date">`. The visible one, when there are several. */
  element: string;
  /** What the page calls it: its label, or the words on a button. Text from the page. */
  label?: string;
  state: ElementState;
  /** The kinds of step that can act on it. Any element can be waited for or read. */
  steps: StepKind[];
  /** How many elements have the key, when more than one. */
  count?: number;
  /** Their `data-stephook-id`s, at most 20. */
  ids?: string[];
  /** What a `choose` step can pick, at most 20. Text from the page. */
  options?: string[];
  moreOptions?: number;
  /** It takes a password, a payment detail or a one-time code. */
  secret?: true;
}

/** Why a step can't use its element as the page is now. */
export interface StepTrouble {
  step: string;
  key: string;
  value?: string;
  problem: 'missing' | 'wrong_kind' | 'repeated' | Exclude<ElementState, 'visible'>;
}

export interface PageJourney {
  id: string;
  /** Whether this is the page the journey says it starts on. */
  onStartPage: boolean;
  /** Whether the element it starts at shows. */
  canStart: boolean;
  /** The steps that can't use their element yet. An earlier step may well bring it. */
  troubles: StepTrouble[];
}

/** What is marked on a page at one moment. */
export interface PageReading {
  /** The page's address, without its query. */
  address: string;
  /** In the order of the page, at most 100. */
  markers: PageMarker[];
  /** How many keys were left out. */
  more?: number;
  journeys: PageJourney[];
}

/** What the page is asked about a journey. */
const askedOf = (journey: JourneyData): Asked => ({
  id: journey.id,
  start: journey.start,
  shows: journey.goal.start.marker,
  steps: [...walkSteps(journey.steps)].flatMap((step) => {
    const found = locatorOf(step);
    const kind = kindsOf(step)[0];
    return found && kind
      ? [{ step: stepId(step), kind, mark: { marker: found.key, value: found.value } }]
      : [];
  }),
});

/**
 * Reads which markers are on the page now, and which of them a step could use, by the rules the SDK
 * itself has. The page needs no SDK for it. It never returns what a field holds. The StepHook CLI
 * uses it, and its shape may change in any release.
 */
export async function readPage(
  page: Page,
  journeys: readonly JourneyData[] = [],
): Promise<PageReading> {
  // Held by a handle, so that nothing of it stays on the page. What is asked goes as data.
  const reader = await page.evaluateHandle<typeof import('./read.page')>(
    `(() => { ${script}; return pageReader; })()`,
  );
  try {
    const { more, ...found } = await reader.evaluate(
      ({ read }, asked) => read(asked),
      journeys.map(askedOf),
    );
    return { ...found, ...(more > 0 && { more }) };
  } finally {
    await reader.dispose().catch(() => undefined);
  }
}
