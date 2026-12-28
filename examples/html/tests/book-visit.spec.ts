import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { provideJourneys } from '@stephook/sdk/testing';
import fixture from '../fixtures/book-visit.json' with { type: 'json' };

// The journey is a test fixture. In production it is written in the dashboard and served in the
// site bundle, so nothing in the page holds it.
const journey = fixture as unknown as Record<string, unknown>;

const require = createRequire(import.meta.url);
const sdk = dirname(require.resolve('@stephook/sdk/package.json'));
const polyfill = join(dirname(require.resolve('@w3c/webmcp-polyfill/auto')), 'polyfill.js');
const cdn = {
  'https://cdn.jsdelivr.net/npm/@stephook/sdk@*/dist/browser.global.js': join(
    sdk,
    'dist/browser.global.js',
  ),
  'https://cdn.jsdelivr.net/npm/@w3c/webmcp-polyfill@0.2.2/dist/polyfill.js': polyfill,
};

/** Serves the CDN files from this repository, so the test needs no network. */
async function offline(page: Page, replace: Record<string, string> = {}) {
  for (const [url, file] of Object.entries(cdn)) {
    await page.route(url, (route) =>
      route.fulfill({
        body: replace[url] ?? readFileSync(file),
        contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': '*' },
      }),
    );
  }
}

/** The browser's WebMCP, which the page's SDK or the polyfill provides. */
interface Agent {
  getTools(): Promise<{ name: string }[]>;
  executeTool(tool: object, args: object): Promise<string>;
}

/** The page's tools, as its own code gets them from the SDK. */
interface Chat {
  tools(): Promise<{ name: string }[]>;
  callTool(name: string, args: object): Promise<object>;
}

/** What the SDK reported when the run ended. Listens before the confirmation is pressed. */
async function watchRuns(page: Page) {
  await page.waitForFunction(() => 'stephook' in window);
  await page.evaluate(() => {
    const held = window as unknown as {
      runs: { path: string; goal: string }[];
      stephook: { on(type: 'event', handler: (event: Record<string, string>) => void): void };
    };
    held.runs = [];
    held.stephook.on('event', ({ type, path, goal }) => {
      if (type === 'run_ended' && path && goal) held.runs.push({ path, goal });
    });
  });
  return () => page.evaluate(() => (window as unknown as { runs: unknown[] }).runs);
}

const approve = (page: Page) => page.locator('[data-stephook="visit-confirm-approve"]');

test("the site's own chatbot calls the tool, which waits for the person to confirm", async ({
  page,
}) => {
  await offline(page);
  await provideJourneys(page, [journey] as never);

  await page.goto('/');
  const runs = await watchRuns(page);

  // What the page's own code does: take the list for its model, then run the call it asks for.
  const answer = await page.evaluate(async () => {
    const { stephook } = window as unknown as { stephook: Chat };
    const [tool] = await stephook.tools();
    return stephook.callTool(tool!.name, { day: '2027-03-01', service: 'tyres' });
  });
  expect(answer).toMatchObject({ status: 'waiting_for_confirmation' });
  await expect(page.locator('[data-stephook="day"]')).toHaveValue('2027-03-01');

  // Nothing is booked until the person presses the site's own confirm button.
  await expect(page.locator('[data-stephook="booked"]')).toHaveCount(0);
  await approve(page).click();
  await expect(page.locator('[data-stephook="booked"]')).toHaveText('Booked for 2027-03-01.');
  await expect.poll(runs).toEqual([{ path: 'completed', goal: 'met' }]);
});

test('an agent calls the WebMCP tool, which waits for the person to confirm', async ({ page }) => {
  await offline(page);
  await provideJourneys(page, [journey] as never);
  await page.goto('/');
  const runs = await watchRuns(page);

  // What an agent does: list the page's tools, then call one. The tool may take a moment to show.
  const tools = () =>
    page.evaluate(async () => {
      const agent = (document as unknown as { modelContext?: Agent }).modelContext;
      return (await agent?.getTools())?.map(({ name }) => name) ?? [];
    });
  const call = (name: string, args: object = {}) =>
    page.evaluate(
      async ([wanted, input]) => {
        const agent = (document as unknown as { modelContext: Agent }).modelContext;
        const tool = (await agent.getTools()).find(({ name }) => name === wanted);
        return JSON.parse(await agent.executeTool(tool!, input));
      },
      [name, args] as const,
    );
  const args = { day: '2027-03-02', service: 'service' };
  await expect.poll(tools).toEqual(['book_visit']);

  // The tool fills the real form and stops at the site's confirmation.
  expect(await call('book_visit', args)).toMatchObject({ status: 'waiting_for_confirmation' });
  await expect(page.locator('[data-stephook="day"]')).toHaveValue('2027-03-02');
  await expect(page.locator('[data-stephook="booked"]')).toHaveCount(0);

  // The person answers; the agent asks how it went and gets the finished run.
  await approve(page).click();
  await expect
    .poll(() => call('book_visit_status'), { timeout: 5000 })
    .toMatchObject({ status: 'completed', goal: 'met' });
  await expect.poll(runs).toEqual([{ path: 'completed', goal: 'met' }]);
});

test('the browser refuses the script when it is not the one the hash names', async ({ page }) => {
  await offline(page, {
    'https://cdn.jsdelivr.net/npm/@stephook/sdk@*/dist/browser.global.js': 'window.stephook = {};',
  });
  await page.goto('/');
  expect(await page.evaluate(() => 'stephook' in window)).toBe(false);
});
