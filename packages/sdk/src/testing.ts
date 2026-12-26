/**
 * Test helpers for Playwright: `@stephook/sdk/testing`. Tests only: it drives a page from Node, so
 * it is never bundled into one. Application code never performs a journey; a test does, through
 * the page's own SDK, and the helper presses only what a person could press.
 */
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  throw new Error(
    '@stephook/sdk/testing is for Playwright tests and was loaded in a page. ' +
      'Import the runtime from @stephook/sdk/browser instead.',
  );
}

export { expectJourney, JourneyExpectationError, type JourneyExpectation } from './testing/expect';
export { journeysFrom, provideJourneys, type JourneysSource } from './testing/journeys';
export { openJourneyLink, type LinkOptions, type LinkRun } from './testing/link';
export { serveLocalBundle, type LocalBundleOptions } from './testing/local';
export {
  readPage,
  type ElementState,
  type PageJourney,
  type PageMarker,
  type PageReading,
  type StepTrouble,
} from './testing/read';
export {
  runJourney,
  type ConfirmCheck,
  type JourneyRun,
  type MarkerFault,
  type RunOptions,
} from './testing/run';
export type { HeardEvent } from './testing/page';
export type { PerformError, PerformStatus } from './perform/result';
