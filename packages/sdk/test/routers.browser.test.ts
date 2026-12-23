/**
 * A site that routes with `#`, on the three routers that do it most. The SDK reads a link's names
 * out of the hash before the router does, and the router still shows the right page. A journey's
 * tool comes and goes with the router's pages.
 */
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserType } from './engine.browser';

const ORIGIN = 'https://shop.example';
const routers = {
  'Vue Router, hash mode': 'vue',
  'React Router, HashRouter': 'react',
  'Angular, hash location': 'angular',
};

let browser: Browser;
beforeAll(async () => {
  browser = await browserType.launch();
  await (await browser.newPage()).close();
}, 60_000);
afterAll(() => browser?.close());

async function bundle(name: string) {
  const { output } = await build({
    input: new URL(`./fixtures/routers/${name}.ts`, import.meta.url).pathname,
    write: false,
    platform: 'browser',
    logLevel: 'silent',
    transform: {
      define: {
        'process.env.NODE_ENV': '"production"',
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      },
    },
    output: { format: 'iife', codeSplitting: false },
  });
  return output[0].code;
}

/** Opens the site at an address, with this router. */
async function visit(name: string, address: string) {
  const script = await bundle(name);
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><body><div id="app"></div><app-root></app-root>
        <script>${script.replaceAll('</script', '<\\/script')}</script></body>`,
    }),
  );
  await page.goto(ORIGIN + address);
  return { page, errors };
}

describe('a tool on a site that routes with #', { timeout: 60_000 }, () => {
  for (const [title, name] of Object.entries(routers)) {
    it(`is offered only on its journey's start page under ${title}`, async () => {
      const { page, errors } = await visit(name, '/#/');
      const tools = () =>
        page.evaluate(async () => {
          const { modelContext } = document as unknown as {
            modelContext?: { getTools(): Promise<{ name: string }[]> };
          };
          return ((await modelContext?.getTools()) ?? []).map((tool) => tool.name);
        });
      await page.getByRole('heading', { name: 'Home' }).waitFor();
      await page.waitForTimeout(400);
      expect(await tools()).toEqual([]);
      await page.evaluate(() => (location.hash = '#/book'));
      await page.getByRole('heading', { name: 'Book a table' }).waitFor();
      await expect.poll(tools).toEqual(['book_table']);
      await page.goBack();
      await page.getByRole('heading', { name: 'Home' }).waitFor();
      await expect.poll(tools).toEqual([]);
      expect(errors).toEqual([]);
      await page.close();
    });
  }
});

describe('a link on a site that routes with #', { timeout: 60_000 }, () => {
  for (const [title, name] of Object.entries(routers)) {
    it(`fills the page under ${title}`, async () => {
      const { page, errors } = await visit(
        name,
        '/#/book?sh.journey=book-table&sh.date=2027-03-01',
      );

      // The router shows the page the link names, and the link has filled it.
      await page.getByRole('heading', { name: 'Book a table' }).waitFor();
      await expect
        .poll(() => page.getByLabel('Date').inputValue(), { timeout: 8000 })
        .toBe('2027-03-01');
      const events = () =>
        page.evaluate(() =>
          (window as unknown as { events: { type: string; status?: string }[] }).events
            .filter(({ type }) => type === 'partial_fill' || type === 'link_performed')
            .map(({ type, status }) => `${type} ${status ?? ''}`.trim()),
        );
      await expect
        .poll(events, { timeout: 8000 })
        .toEqual(['partial_fill', 'link_performed waiting_for_confirmation']);
      // Only the link's names are gone. The route is the router's, as it was.
      expect(await page.evaluate(() => location.href)).toBe(`${ORIGIN}/#/book`);

      // The router goes on working.
      await page.evaluate(() => (location.hash = '#/'));
      await page.getByRole('heading', { name: 'Home' }).waitFor();
      expect(errors).toEqual([]);
      await page.close();
    });
  }
});
