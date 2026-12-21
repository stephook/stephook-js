/**
 * Why events don't wait for the page to be left: on a site whose service worker answers only `GET`
 * requests, as most caching workers do, Chromium drops a beacon sent as the visitor follows a link.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { browserType } from './engine.browser';

const WORKER = `
  self.skipWaiting();
  self.onactivate = (event) => event.waitUntil(clients.claim());
  self.onfetch = (event) => {
    if (event.request.method === 'GET') event.respondWith(fetch(event.request));
  };`;

let browser: Browser;
let server: Server;
let site: string;
const received: string[] = [];

beforeAll(async () => {
  const { output } = await build({
    input: new URL('../src/beacon.ts', import.meta.url).pathname,
    write: false,
    platform: 'browser',
    output: { format: 'iife', name: 'made', codeSplitting: false },
  });
  server = createServer((request, response) => {
    if (request.method === 'POST') {
      let body = '';
      request.on('data', (chunk) => (body += String(chunk)));
      request.on('end', () => {
        received.push(body);
        response.writeHead(204).end();
      });
    } else if (request.url === '/sw.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' }).end(WORKER);
    } else {
      response
        .writeHead(200, { 'content-type': 'text/html' })
        .end(`<a href="/next">Next</a><script>${output[0].code}</script>`);
    }
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await browserType.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

it('a run that ended is sent though the visitor leaves a page behind a service worker', async () => {
  const page = await browser.newPage();
  await page.goto(site);
  await page.evaluate(async () => {
    const controlled = new Promise((done) =>
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }),
    );
    await navigator.serviceWorker.register('/sw.js');
    if (!navigator.serviceWorker.controller) await controlled;
  });
  for (let visit = 1; visit <= 5; visit++) {
    await page.goto(site);
    await page.evaluate(
      (url) =>
        new Promise<void>((ended) => {
          const { createBeacon } = (window as never as { made: typeof import('../src/beacon') })
            .made;
          createBeacon(() => url).add({ type: 'run_ended' } as never);
          setTimeout(ended);
        }),
      `${site}/v1/events`,
    );
    await page.getByText('Next').click();
    await page.waitForURL('**/next');
    await expect.poll(() => received.length).toBe(visit);
  }
}, 30_000);
