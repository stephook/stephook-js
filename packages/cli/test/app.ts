/** A small booking page on localhost, and a project with a draft for it: for `try` and `look`. */
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { FakeStepHook, harness } from './fake';

export const JOURNEY = {
  id: 'book-visit',
  intent: 'create.appointment',
  title: 'Book a visit',
  tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
  start: '/visit',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', examples: ['Monday'] } },
    { confirm: 'send' },
    { waitFor: 'booked' },
  ],
};

export const PAGE = `<!doctype html>
<script src="/sdk.js"></script>
<form data-stephook="visit-form">
  <input aria-label="Day" data-stephook="day" />
  <button type="button" data-stephook="send">Send</button>
</form>
<p hidden data-stephook="booked">Booked</p>
<script>
  document.querySelector('button').onclick = () => {
    if (document.querySelector('input').value === 'never') return console.error('No such day');
    document.querySelector('p').hidden = false;
  };
</script>`;

/** The app under test: where it runs, and what it serves at `/visit` and, for a site that routes with `#`, at `/`. */
export const app = { origin: '', page: PAGE };

let server: Server;

beforeAll(async () => {
  const sdk = await readFile(join(import.meta.dirname, '../../sdk/dist/browser.global.js'));
  server = createServer((req, res) => {
    if (req.url === '/sdk.js') res.setHeader('content-type', 'text/javascript').end(sdk);
    else if (['/', '/visit'].includes(req.url!.split('?')[0]!))
      res.setHeader('content-type', 'text/html').end(app.page);
    else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  app.origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

export async function project(journey: object = JOURNEY, options: { playwright?: boolean } = {}) {
  app.page = PAGE;
  const h = await harness(new FakeStepHook());
  await writeFile(join(h.cwd, 'index.html'), PAGE);
  if (options.playwright !== false) {
    await mkdir(join(h.cwd, 'node_modules/@playwright'), { recursive: true });
    await symlink(
      join(import.meta.dirname, '../node_modules/@playwright/test'),
      join(h.cwd, 'node_modules/@playwright/test'),
      'junction',
    );
  }
  h.type(JSON.stringify(journey));
  expect((await h.run('drafts', 'save', '-')).code).toBe(0);
  const attempt = async (...argv: string[]) => {
    const { code, out } = await h.run('try', ...argv, '--json');
    return { code, data: JSON.parse(out) };
  };
  return { h, attempt };
}
