import { test } from '@playwright/test';
import { expectJourney, runJourney, serveLocalBundle } from '@stephook/sdk/testing';

// The file `stephook pull --drafts` wrote. Nothing is fetched from StepHook while the test runs.
const journeys = '.stephook/bundle.json';

test('a visitor can get a quote', async ({ page }) => {
  // Before the page loads: the SDK on localhost finds the pulled file where `stephook dev` would serve it.
  await serveLocalBundle(page, { file: journeys });
  // Your app, on localhost, from Playwright's webServer.
  await page.goto('/quote');

  const run = await runJourney(page, 'get-quote', { 'zip-code': '94110' }, { journeys });
  expectJourney(run).toMeetGoal();
  expectJourney(run).toGuardConfirmations();
});
