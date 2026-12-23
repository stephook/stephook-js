import { expect, test } from '@playwright/test';
import {
  expectJourney,
  openJourneyLink,
  runJourney,
  serveLocalBundle,
} from '@stephook/sdk/testing';

// The file `stephook pull` wrote. Nothing is fetched from StepHook while the tests run.
const journeys = '.stephook/bundle.json';

// The SDK on localhost finds the pulled file where `stephook dev` would serve it.
test.beforeEach(({ page }) => serveLocalBundle(page, { file: journeys }));

test('a visitor gets a quote', async ({ page }) => {
  await page.goto('/quote');

  // Performs the journey as a test, and presses the site's own button at the confirm.
  const run = await runJourney(page, 'get-quote', { 'zip-code': '10001' }, { journeys });

  expectJourney(run).toComplete();
  expectJourney(run).toMeetGoal();
  expect(run.results?.['quote-total']).toBeTruthy();
});

test('a link fills the form and stops at the confirm', async ({ page }) => {
  const opened = await openJourneyLink(page, '/quote#sh.journey=get-quote&sh.zip-code=10001', {
    fields: { 'zip-code': '10001' },
  });
  expect(opened.stoppedAt).toBe('share-details');
});
