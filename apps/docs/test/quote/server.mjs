// The page that the docs' "Get a quote" example shows, with a server behind its button, so that
// the test samples can run against it as a reader would run them. The markup is read from the page.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { URL } from 'node:url';

const require = createRequire(import.meta.url);
const sdk = join(dirname(require.resolve('@stephook/sdk/package.json')), 'dist/browser.global.js');
const example = readFileSync(
  new URL('../../src/content/docs/examples/get-quote.mdx', import.meta.url),
  'utf8',
);
const [, form] = /```html\n([\s\S]*?)```/.exec(example);

const journey = readFileSync(
  new URL('../../src/samples/get-quote.journey.json', import.meta.url),
  'utf8',
);

/** `start` is how the page gets its journey. */
const page = (start) => `<!doctype html>
<title>Get a quote</title>
${form}
${start}
<script>
  document.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await fetch('/api/quotes', { method: 'POST' });
    document.querySelector('p').textContent = (await response.json()).price;
  });
</script>`;

const serve = (port, html) =>
  createServer((request, response) => {
    if (request.url === '/quote') {
      response.writeHead(200, { 'content-type': 'text/html' }).end(html);
    } else if (request.url === '/sdk.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(sdk));
    } else if (request.url === '/api/quotes' && request.method === 'POST') {
      response.writeHead(201, { 'content-type': 'application/json' }).end('{"price":"$40"}');
    } else {
      response.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');

// The reader's app on their own machine: its journeys come from the pulled file.
serve(5304, page('<script src="/sdk.js" data-site-key="us1_abc123"></script>'));
// Stands in for their deployed site. No test asks StepHook for a bundle, so the page holds it.
serve(
  5305,
  page(
    `<script src="/sdk.js"></script><script>stephook[Symbol.for('stephook.register')](${journey})</script>`,
  ),
);
