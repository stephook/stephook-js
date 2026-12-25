import { test } from '@playwright/test';
import { expectJourney, runJourney } from '@stephook/sdk/testing';

test('a visitor can get a quote on the test site', async ({ page }) => {
  // Such as https://staging.example.com. The page runs the bundle StepHook serves it. The helper
  // reads what you pulled only to learn which steps are confirmations.
  await page.goto(`${process.env.TEST_SITE}/quote`);

  const run = await runJourney(page, 'get-quote', { 'zip-code': '94110' });
  expectJourney(run).toMeetGoal();
});
