import { expect, test } from '@playwright/test';
import { expectJourney, runJourney, serveLocalBundle } from '@stephook/sdk/testing';

// Serves your local drafts, or what you pulled, where `stephook dev` would. Nothing is fetched from
// StepHook while the tests run.
test.beforeEach(({ page }) => serveLocalBundle(page));

test('a visitor gets a quote', async ({ page }) => {
  await page.goto('/quote');

  // Performs the journey as a test, and presses the site's own button at the confirm.
  const run = await runJourney(page, 'get-quote', { 'zip-code': '10001' });

  expectJourney(run).toComplete();
  expectJourney(run).toMeetGoal();
  expect(run.results?.['quote-total']).toBeTruthy();
});
