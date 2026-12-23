import { test } from '@playwright/test';
import { expectJourney, runJourney } from '@stephook/sdk/testing';

// The file `stephook pull` wrote. Here it only tells the helper which steps are confirmations: the
// page runs the bundle StepHook serves it.
const journeys = '.stephook/bundle.json';

test('a visitor can get a quote on the test site', async ({ page }) => {
  // Such as https://staging.example.com
  await page.goto(`${process.env.TEST_SITE}/quote`);

  const run = await runJourney(page, 'get-quote', { 'zip-code': '94110' }, { journeys });
  expectJourney(run).toMeetGoal();
});
