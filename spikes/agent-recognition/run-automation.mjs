// Visits the spike page with Playwright in the ways scripted agents commonly drive a page, so the
// recorder and the analysis can be checked end to end. These are automation baselines, not
// real agents and not people: those sessions are recorded by hand (see README.md).
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4300';
const runs = 5;

const styles = {
  // Playwright's own fill and click: trusted input events through the browser's input pipeline.
  'automation-playwright-fill': async (page) => {
    await page.locator('[data-stephook=zip]').fill('94103');
    await page.locator('[data-stephook=make]').selectOption('Ford');
    await page.locator('[data-stephook=send]').click();
  },
  // Key by key, as tools that type do.
  'automation-playwright-type': async (page) => {
    await page.locator('[data-stephook=zip]').pressSequentially('94103');
    await page.locator('[data-stephook=make]').selectOption('Ford');
    await page.locator('[data-stephook=send]').click();
  },
  // Values set in script and events dispatched: untrusted, as in-page agents often do.
  'automation-dom-script': async (page) => {
    await page.evaluate(() => {
      const zip = document.querySelector('[data-stephook=zip]');
      zip.value = '94103';
      zip.dispatchEvent(new Event('input', { bubbles: true }));
      const make = document.querySelector('[data-stephook=make]');
      make.value = 'Ford';
      make.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-stephook=send]').click();
    });
  },
  // An agent calling the page's WebMCP tool, through the official polyfill.
  'automation-webmcp': async (page) => {
    await page.evaluate(async () => {
      const [tool] = await document.modelContext.getTools();
      await document.modelContext.executeTool(tool, { zip: '94103', make: 'Ford' });
    });
  },
};

const polyfill = fileURLToPath(import.meta.resolve('@w3c/webmcp-polyfill/auto')).replace(
  /auto\.js$/,
  'polyfill.js',
);
const browser = await chromium.launch();
for (const [label, drive] of Object.entries(styles)) {
  for (let i = 0; i < runs; i++) {
    const page = await browser.newPage();
    if (label === 'automation-webmcp') await page.addInitScript({ path: polyfill });
    await page.goto(`${base}/?label=${label}`);
    await drive(page);
    await page.locator('[data-stephook=result]').waitFor();
    await page.waitForTimeout(200);
    await page.close();
  }
}
await browser.close();
