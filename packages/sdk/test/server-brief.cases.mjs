/* global Headers, Request, Response, TextEncoder, URL, btoa, console, crypto */
/**
 * What `brief()` must do, written against nothing but web standards, so the same file runs in
 * Vitest on Node and as a plain script on Bun or Deno: `bun test/server-brief.cases.mjs`.
 */
const ENDPOINT = 'https://cdn.test/v1';
const BUNDLE = `${ENDPOINT}/use1_abc/bundle.json`;
const DAY = 24 * 60 * 60;

const book = {
  id: 'book',
  intent: 'create.appointment',
  title: 'Book a new appointment',
  tool: { name: 'book_appointment', description: 'Book an appointment' },
  expose: ['url'],
  start: '/book',
  goal: { start: { marker: 'booking-form' }, done: { marker: 'booking-done' } },
  steps: [
    { fill: 'date', schema: { type: 'string', format: 'date', description: 'Day of the visit' } },
    { confirm: 'book-button' },
  ],
};

/** The site's bundle, as StepHook publishes it. */
const bundle = (version = 1, rest = {}) => ({
  site: 'use1_abc',
  environment: 'production',
  version,
  configHash: 'ab'.repeat(32),
  publishedAt: '2026-12-14T12:00:00Z',
  expiresAt: new Date(Date.now() + 7 * DAY * 1000).toISOString(),
  allowedHosts: ['salon.example', 'www.salon.example'],
  journeys: [book],
  catalogs: [],
  briefs: [
    { slug: 'book', title: 'Book at the salon', summary: 'Pick a day.', journeys: ['book'] },
  ],
  settings: { journeys: {} },
  killed: { site: false, journeys: [] },
  ...rest,
});

const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** A key as StepHook has one, with nothing but the runtime's own Web Crypto. */
async function createKey(kid) {
  const ecdsa = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
  const pair = await crypto.subtle.generateKey(ecdsa, true, ['sign', 'verify']);
  const key = base64url(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    publicKeys: [{ alg: 'ES256', kid, key }],
    /** The file StepHook serves for a bundle. */
    async sign(content) {
      const bytes = new TextEncoder().encode(JSON.stringify(content));
      const sig = base64url(await crypto.subtle.sign(ecdsa, pair.privateKey, bytes));
      return { payload: base64url(bytes), signatures: [{ alg: 'ES256', kid, sig }] };
    },
  };
}

/** Stands in for StepHook: counts what it is asked, and answers as it is set to. */
function upstream(file) {
  const state = { calls: [], mode: 'ok', etag: '"v1"', file };
  state.fetch = async (input, init = {}) => {
    const url = String(input);
    const asked = new Headers(init.headers).get('If-None-Match');
    state.calls.push({ url, asked });
    if (state.mode === 'down') throw new TypeError('fetch failed');
    if (state.mode === 'error') return new Response('oops', { status: 503 });
    if (state.mode === 'gone' || url !== BUNDLE) return new Response('', { status: 404 });
    if (asked === state.etag) return new Response(null, { status: 304 });
    const body = typeof state.file === 'string' ? state.file : JSON.stringify(state.file);
    return new Response(body, { status: 200, headers: { ETag: state.etag } });
  };
  return state;
}

const equal = (actual, expected, what) => {
  if (actual !== expected) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

const holds = (text, part, what) => {
  if (!text.includes(part)) throw new Error(`${what}: ${JSON.stringify(text)} lacks "${part}"`);
};

const LINK = 'Link: https://salon.example/book#sh.journey=book&sh.date=<date>';

export const cases = {
  async 'writes the brief from the signed bundle, as plain text'({ brief, get, stephook }) {
    const response = await get('/steps/book');
    equal(response.status, 200, 'status');
    equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8', 'type');
    equal(response.headers.get('Cache-Control'), 'public, max-age=60', 'cache');
    equal(/^"1\.\d+\.\d+\.\d+.*"$/.test(response.headers.get('ETag')), true, 'etag');
    equal(response.headers.get('X-Content-Type-Options'), 'nosniff', 'nosniff');
    const text = await response.text();
    holds(text, '# Book at the salon\n\nPick a day.\n', 'title and summary');
    holds(text, '## Book a new appointment', 'journey');
    holds(text, LINK, 'link');
    equal(stephook.calls[0].url, BUNDLE, 'asked');
    equal(brief.length, 2, 'takes a request and options');
  },

  async 'answers HEAD with the headers and no body'({ get }) {
    const response = await get('/steps/book', { method: 'HEAD' });
    equal(response.status, 200, 'status');
    equal(response.headers.has('ETag'), true, 'etag');
    equal(await response.text(), '', 'body');
  },

  async 'asks StepHook once within the time a bundle is kept, whatever the brief'({
    get,
    stephook,
  }) {
    await get('/steps/book');
    await get('/steps/book');
    await get('/steps/other');
    equal(stephook.calls.length, 1, 'calls');
  },

  async 'asks once for calls that come together'({ get, stephook }) {
    const all = await Promise.all([get('/steps/book'), get('/steps/book'), get('/steps/book')]);
    equal(all.map(({ status }) => status).join(), '200,200,200', 'statuses');
    equal(stephook.calls.length, 1, 'calls');
  },

  async 'asks again with If-None-Match, and keeps its copy on 304'({ get, stephook, later }) {
    const first = await (await get('/steps/book')).text();
    later(61);
    const response = await get('/steps/book');
    equal(stephook.calls.length, 2, 'calls');
    equal(stephook.calls[1].asked, '"v1"', 'If-None-Match');
    equal(response.status, 200, 'status');
    equal(await response.text(), first, 'body');
    // The 304 counts as a fresh answer.
    await get('/steps/book');
    equal(stephook.calls.length, 2, 'calls after');
  },

  async 'serves a new text once StepHook has a new release'({ get, stephook, later, key }) {
    const before = (await get('/steps/book')).headers.get('ETag');
    stephook.etag = '"v2"';
    stephook.file = await key.sign(
      bundle(2, { briefs: [{ ...bundle().briefs[0], title: 'Changed' }] }),
    );
    later(61);
    const response = await get('/steps/book');
    equal(response.headers.get('ETag') === before, false, 'etag');
    holds(await response.text(), '# Changed\n', 'body');
  },

  async 'answers 304 to a reader that has the same copy'({ get }) {
    const etag = (await get('/steps/book')).headers.get('ETag');
    const response = await get('/steps/book', { headers: { 'If-None-Match': etag } });
    equal(response.status, 304, 'status');
    equal(await response.text(), '', 'body');
    equal(
      (await get('/steps/book', { headers: { 'If-None-Match': '"v0"' } })).status,
      200,
      'other',
    );
  },

  async 'serves from the last good bundle when StepHook fails'({ get, stephook, later }) {
    await get('/steps/book');
    for (const mode of ['down', 'error']) {
      stephook.mode = mode;
      later(61);
      const response = await get('/steps/book');
      equal(response.status, 200, `status when ${mode}`);
      holds(await response.text(), LINK, `body when ${mode}`);
    }
  },

  async 'answers 502 when StepHook fails and there is no copy'({ get, stephook }) {
    stephook.mode = 'down';
    equal((await get('/steps/book')).status, 502, 'status');
    // It asks again at once when StepHook is back.
    stephook.mode = 'ok';
    equal((await get('/steps/book')).status, 200, 'status after');
  },

  async 'serves nothing from a file StepHook did not sign'({ get, stephook, key, stranger }) {
    const good = await key.sign(bundle());
    const other = await key.sign(bundle(1, { briefs: [] }));
    const files = {
      'not signed at all': bundle(),
      'not JSON': '{',
      'signed by another key': await stranger.sign(bundle()),
      'with its content changed': { ...good, payload: other.payload },
      'with no signature': { ...good, signatures: [] },
      'for another site': await key.sign(bundle(1, { site: 'use1_other' })),
      'past the time it was signed for': await key.sign(
        bundle(1, { expiresAt: '2026-12-21T00:00:00Z' }),
      ),
      'with no time it is signed until': await key.sign(bundle(1, { expiresAt: undefined })),
    };
    for (const [what, file] of Object.entries(files)) {
      stephook.file = file;
      equal((await get('/steps/book')).status, 502, what);
    }
  },

  async 'keeps the bundle it has when StepHook serves one that fails a check'({
    get,
    stephook,
    later,
    key,
    stranger,
  }) {
    stephook.etag = '"v2"';
    stephook.file = await key.sign(bundle(2));
    await get('/steps/book');
    const worse = { ...book, start: '/elsewhere' };
    const files = {
      'signed by another key': await stranger.sign(bundle(3, { journeys: [worse] })),
      // Genuine, but older than the one in use.
      'an earlier release': await key.sign(bundle(1, { journeys: [worse] })),
    };
    for (const [what, file] of Object.entries(files)) {
      stephook.etag = `"${what}"`;
      stephook.file = file;
      later(61);
      const response = await get('/steps/book');
      equal(response.status, 200, what);
      holds(await response.text(), LINK, what);
    }
  },

  async 'stops serving from a bundle once its time is over'({ get, stephook, later }) {
    await get('/steps/book');
    stephook.mode = 'down';
    later(6 * DAY);
    equal((await get('/steps/book')).status, 200, 'still counts');
    later(2 * DAY);
    equal((await get('/steps/book')).status, 502, 'past its time');
  },

  async 'writes links to the host the request came to, when the site lists it'({ get }) {
    const at = async (origin) => (await get('/steps/book', {}, {}, origin)).text();
    holds(await at('https://www.salon.example'), 'https://www.salon.example/book#', 'listed');
    holds(await at('https://WWW.salon.example'), 'https://www.salon.example/book#', 'any case');
    // A host the site doesn't list, such as the name a proxy calls the server by.
    holds(await at('https://internal:8080'), 'https://salon.example/book#', 'not listed');
    equal((await at('https://evil.example')).includes('evil.example'), false, 'never another');
  },

  async 'answers 404 for a brief the bundle does not have'({ get, stephook }) {
    equal((await get('/steps/nope')).status, 404, 'status');
    equal((await get('/steps/nope')).status, 404, 'status again');
    equal(stephook.calls.length, 1, 'calls');
  },

  async 'stops serving a brief whose journeys are all stopped or switched off'({
    get,
    stephook,
    later,
    key,
  }) {
    const stops = [
      { killed: { site: false, journeys: ['book'] } },
      { settings: { journeys: { book: { enabled: false } } } },
    ];
    await get('/steps/book');
    for (const [index, stop] of stops.entries()) {
      stephook.etag = `"stop ${index}"`;
      stephook.file = await key.sign(bundle(2 + index, stop));
      later(61);
      equal((await get('/steps/book')).status, 404, JSON.stringify(stop));
    }
  },

  async 'stops serving briefs for a site StepHook no longer has'({ get, stephook, later }) {
    await get('/steps/book');
    stephook.mode = 'gone';
    later(61);
    equal((await get('/steps/book')).status, 404, 'status');
    stephook.mode = 'down';
    later(61);
    equal((await get('/steps/book')).status, 404, 'no old copy comes back');
  },

  async 'answers 404 without asking for a path that is no brief'({ get, stephook }) {
    const paths = ['/steps', '/steps/book/more', '/other/book', '/steps/Book', '/steps/a.b'];
    for (const path of paths) equal((await get(path)).status, 404, path);
    equal((await get(`/steps/${'a'.repeat(65)}`)).status, 404, 'long slug');
    equal(stephook.calls.length, 0, 'calls');
  },

  async 'reads the slug after a longer prefix, or after the first segment with none'({
    get,
    stephook,
  }) {
    equal((await get('/for/agents/book', {}, { prefix: '/for/agents/' })).status, 200, 'long');
    equal((await get('/agents/book', {}, { prefix: '/for/agents' })).status, 404, 'short');
    equal((await get('/anything/book/', {}, { prefix: undefined })).status, 200, 'default');
    equal((await get('/book', {}, { prefix: undefined })).status, 404, 'one segment');
    equal(stephook.calls.length, 1, 'calls');
  },

  async 'answers 405 to any other method'({ get, stephook }) {
    const response = await get('/steps/book', { method: 'POST', body: 'x' });
    equal(response.status, 405, 'status');
    equal(response.headers.get('Allow'), 'GET, HEAD', 'allow');
    equal(stephook.calls.length, 0, 'calls');
  },

  async 'keeps the time a bundle is kept for as set'({ get, stephook, later }) {
    const response = await get('/steps/book', {}, { ttlSeconds: 5 });
    equal(response.headers.get('Cache-Control'), 'public, max-age=5', 'cache');
    later(6);
    await get('/steps/book', {}, { ttlSeconds: 5 });
    equal(stephook.calls.length, 2, 'calls');
  },

  async 'takes an endpoint written with a slash at its end'({ get, stephook }) {
    await get('/steps/book', {}, { endpoint: `${ENDPOINT}//` });
    equal(stephook.calls[0].url, BUNDLE, 'asked');
  },

  async 'serves the text `stephook dev` wrote, from this machine only'({ get, stephook }) {
    const dev = 'http://127.0.0.1:4319';
    stephook.fetch = async (input) => {
      stephook.calls.push({ url: String(input) });
      return new Response('# From this machine\n', { status: 200, headers: { ETag: '"dev"' } });
    };
    globalThis.fetch = stephook.fetch;
    const response = await get('/steps/book', {}, { endpoint: dev });
    equal(await response.text(), '# From this machine\n', 'body');
    equal(response.headers.get('ETag'), '"dev"', 'etag');
    equal(stephook.calls[0].url, `${dev}/use1_abc/briefs/book`, 'asked');
    // Anywhere else, a text nobody signed is never asked for and never served.
    equal((await get('/steps/book')).status, 502, 'elsewhere');
    equal(stephook.calls[1].url, BUNDLE, 'asked elsewhere');
  },

  async 'works as the fetch handler of a worker'({ brief, stephook, key }) {
    const worker = {
      fetch: (request) =>
        brief(request, { siteKey: 'use1_abc', endpoint: ENDPOINT, publicKeys: key.publicKeys }),
    };
    const response = await worker.fetch(new Request('https://salon.example/steps/book'));
    holds(await response.text(), LINK, 'body');
    equal(stephook.calls.length, 1, 'calls');
  },
};

/** Runs one case with a fresh memory, a stand-in for StepHook and a clock that can be moved. */
export async function run(name, { brief, clearBriefs }) {
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  const [key, stranger] = await Promise.all(['test', 'stranger'].map(createKey));
  const stephook = upstream(await key.sign(bundle()));
  let ahead = 0;
  clearBriefs();
  globalThis.fetch = stephook.fetch;
  Date.now = () => realNow() + ahead;
  try {
    await cases[name]({
      brief,
      stephook,
      key,
      stranger,
      later: (seconds) => void (ahead += seconds * 1000),
      get: (path, init = {}, options = {}, origin = 'https://salon.example') =>
        brief(new Request(`${origin}${path}`, init), {
          siteKey: 'use1_abc',
          prefix: '/steps',
          endpoint: ENDPOINT,
          publicKeys: key.publicKeys,
          ...options,
        }),
    });
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}

// As a script, on any runtime: run every case against the built package.
const main = globalThis.process?.argv?.[1] ?? globalThis.Deno?.mainModule ?? '';
if (main.endsWith('server-brief.cases.mjs')) {
  const server = await import(new URL('../dist/server.js', import.meta.url).href);
  for (const name of Object.keys(cases)) await run(name, server);
  console.log(`ok ${Object.keys(cases).length}`);
}
