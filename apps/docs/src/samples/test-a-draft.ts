import { test } from '@playwright/test';
import { expectJourney, runJourney, serveLocalBundle } from '@stephook/sdk/testing';

test('a visitor can get a quote', async ({ page }) => {
  // Before the page loads. It serves the drafts you pulled, or the ones kept on your machine, where
  // `stephook dev` would. Nothing is fetched from StepHook while the test runs.
  await serveLocalBundle(page);
  // Your app, on localhost, from Playwright's webServer.
  await page.goto('/quote');

  const run = await runJourney(page, 'get-quote', { 'zip-code': '94110' });
  expectJourney(run).toMeetGoal();
  expectJourney(run).toGuardConfirmations();
});
