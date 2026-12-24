/**
 * What StepHook reads of a site in `Origin`, under each referrer policy a page may have. StepHook
 * keeps a batch only when that is one of the site's hosts, so a browser that says `null` there loses
 * every result, and nothing says so. Real servers, because a routed request has no network headers
 * to read. CI runs it in Chromium, Firefox and WebKit (`STEPHOOK_BROWSER`).
 */
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { browserType } from './engine.browser';

let browser: Browser;
const servers: Server[] = [];
let site: string;
let ingest: string;
let received: {
  method: string | undefined;
  origin: string | undefined;
  cookie: string | undefined;
  events: string[];
}[] = [];
beforeEach(() => {
  received = [];
});

async function serve(listener: RequestListener) {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  const { output } = await build({
    input: new URL('../src/beacon.ts', import.meta.url).pathname,
    write: false,
    platform: 'browser',
    output: { format: 'iife', name: 'made', codeSplitting: false },
  });
  // Another port is another origin, and cookies don't tell ports apart: one set by the site would
  // reach ingest if the request carried any.
  ingest = await serve((request, response) => {
    const { method, headers } = request;
    let body = '';
    request.on('data', (chunk) => (body += String(chunk)));
    request.on('end', () => {
      const events = body ? (JSON.parse(body) as { events: { type: string }[] }).events : [];
      received.push({
        method,
        origin: headers.origin,
        cookie: headers.cookie,
        events: events.map(({ type }) => type),
      });
      response
        .writeHead(204, { 'access-control-allow-origin': headers.origin ?? '*', vary: 'Origin' })
        .end();
    });
  });
  site = await serve((request, response) => {
    const { pathname, searchParams } = new URL(request.url!, 'http://site');
    const policy = searchParams.get('policy');
    response.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'visitor=1' }).end(
      pathname === '/next'
        ? 'Next'
        : `<!doctype html>${policy ? `<meta name="referrer" content="${policy}">` : ''}
             <script>${output[0].code}</script>`,
    );
  });
  browser = await browserType.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

it.each(['', 'no-referrer', 'same-origin', 'strict-origin'])(
  'names the site to StepHook, with no cookie and no preflight (referrer policy "%s")',
  async (policy) => {
    const page = await browser.newPage();
    await page.goto(`${site}/?policy=${policy}`);
    const add = (type: string) =>
      page.evaluate(
        ([url, each]) => {
          const { createBeacon } = (window as never as { made: typeof import('../src/beacon') })
            .made;
          createBeacon(() => url).add({ type: each } as never);
        },
        [`${ingest}/v1/events`, type] as const,
      );
    const sent = (type: string) => ({
      method: 'POST',
      origin: site,
      cookie: undefined,
      events: [type],
    });

    // As a run ends, with the page still there.
    await add('run_ended');
    await expect.poll(() => received).toEqual([sent('run_ended')]);
    // And as the page is left.
    await add('run_started');
    await page.goto(`${site}/next`);
    await expect.poll(() => received).toEqual([sent('run_ended'), sent('run_started')]);
    await page.close();
  },
  30_000,
);
