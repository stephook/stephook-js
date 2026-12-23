/** The example in the repository's README, run in a real browser as a reader would copy it. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { browserType } from './engine.browser';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const readme = read('../../../README.md');

/** The one code block in the README that is in this language and holds this text. */
function block(language: string, holds: string): string {
  const found = [...readme.matchAll(/```(\w+)\n([\s\S]*?)```/g)]
    .filter(([, name, text]) => name === language && text!.includes(holds))
    .map(([, , text]) => text!.trim());
  expect(found, `${language} block with ${holds}`).toHaveLength(1);
  return found[0]!;
}

const script = readFileSync(new URL('../dist/browser.global.js', import.meta.url));
const CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/@stephook\/sdk@[\d.]+\/dist\/browser\.global\.js/;

/** The journey step 3 describes. The product team builds it in the dashboard, not in the page. */
const journey = {
  id: 'book-visit',
  intent: 'create.appointment',
  tool: { name: 'book_visit', description: 'Book a visit to the garage.' },
  expose: ['url'],
  start: '/book',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', format: 'date' } },
    { choose: 'service', schema: { type: 'string', enum: ['tyres', 'full-service'] } },
    { confirm: 'book' },
  ],
};

let browser: Browser;
beforeAll(async () => void (browser = await browserType.launch()));
afterAll(() => browser?.close());

it("opens the README's link on the README's form, and stops at the site's own button", async () => {
  // The tag pins the published file. The build under test stands in for it, with its own hash;
  // scripts/check-sri.mjs checks the pinned hash against npm.
  const tag = block('html', '<script')
    .replace(/sha384-[^"]+/, `sha384-${createHash('sha384').update(script).digest('base64')}`)
    .replace('YOUR_SITE_KEY', 'us1_abc123');
  const body = `<!doctype html>${block('html', '<form')}
    ${tag}
    <script>
      window.events = [];
      window.submits = 0;
      document.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        window.submits += 1;
        document.body.insertAdjacentHTML('beforeend', '<p data-stephook-key="booked">Booked</p>');
      });
      stephook.on('event', ({ type, path, goal, status }) => events.push({ type, path, goal, status }));
      stephook.register(${JSON.stringify(journey)});
    </script>`;

  const tab = await browser.newPage();
  await tab.route('**/*', (route) => {
    const url = route.request().url();
    const headers = { 'access-control-allow-origin': '*' };
    if (CDN.test(url)) {
      return route.fulfill({ body: script, contentType: 'text/javascript', headers });
    }
    if (url.startsWith('https://garage.example/')) {
      return route.fulfill({ body, contentType: 'text/html' });
    }
    // StepHook has no bundle for this made-up site key.
    return route.fulfill({ status: 404, headers });
  });
  const events = () =>
    tab.evaluate(() => (window as never as { events: Record<string, unknown>[] }).events);
  const submits = () => tab.evaluate(() => (window as never as { submits: number }).submits);

  await tab.goto(block('text', '#sh.journey='));
  await expect
    .poll(async () => (await events()).map(({ type }) => type))
    .toContain('link_performed');
  expect(await tab.getByLabel('Day').inputValue()).toBe('2027-03-01');
  expect(await tab.getByLabel('Service').inputValue()).toBe('tyres');
  expect((await events()).find(({ type }) => type === 'link_performed')).toMatchObject({
    status: 'waiting_for_confirmation',
  });
  expect(await submits()).toBe(0);

  await tab.getByRole('button', { name: 'Book' }).click();
  await expect
    .poll(async () => (await events()).find(({ type }) => type === 'run_ended'))
    .toMatchObject({ path: 'completed', goal: 'met' });
  expect(await submits()).toBe(1);
});

it("starts the SDK as the docs' type-checked sample does", () => {
  const sample = read('../../../apps/docs/src/samples/install-browser.ts').trim();
  expect(block('ts', 'stephook.init').replace('YOUR_SITE_KEY', 'us1_abc123')).toBe(sample);
});

it('shows the size limit CI holds the SDK to', () => {
  const [everyPage] = JSON.parse(read('../.size-limit.json')) as { limit: string }[];
  expect(readme).toContain(`Size: at most ${everyPage!.limit} gzipped`);
  expect(readme).toContain(`at_most_${everyPage!.limit.replace(' ', '_')}`);
});
