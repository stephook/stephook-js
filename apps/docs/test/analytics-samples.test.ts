/**
 * The samples of "Connect your analytics" run on a real page: a visitor finishes a journey, and what
 * leaves the page is checked. PostHog, Amplitude, Mixpanel and Segment run their own library. Google,
 * Plausible and Matomo come as a script from their own servers, so what the page calls stands in.
 */
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { build } from 'rolldown';
import { afterAll, beforeAll, expect, test } from 'vitest';

type Json = Record<string, unknown>;

const journey = {
  id: 'get-quote',
  intent: 'request.quote',
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [{ fill: 'zip', schema: { type: 'string' } }, { click: 'send' }, { read: 'price' }],
};
const shop = `<!doctype html><body>
  <form data-stephook="form">
    <label>ZIP <input data-stephook="zip"></label>
    <button data-stephook="send">Get a quote</button>
  </form>
  <script>
    document.querySelector('form').onsubmit = (event) => {
      event.preventDefault();
      event.target.outerHTML = '<p data-stephook="price">$12</p>';
    };
  </script>`;

/** The page's own setup, before the sample. */
const setups = {
  posthog: `import posthog from 'posthog-js';
    window.posthog = posthog;
    posthog.init('phc_test', { api_host: 'https://posthog.example', autocapture: false });`,
  amplitude: `import * as amplitude from '@amplitude/analytics-browser';
    window.amplitude = amplitude;
    amplitude.init('key', { serverUrl: 'https://amplitude.example/', remoteConfig: { fetchRemoteConfig: false } });`,
  mixpanel: `import mixpanel from 'mixpanel-browser';
    mixpanel.init('token', { api_host: 'https://mixpanel.example', batch_requests: false });`,
  segment: '',
  'google-analytics': 'window.calls = []; window.gtag = (...args) => calls.push(args);',
  'tag-manager': 'window.calls = window.dataLayer = [];',
  plausible: 'window.calls = []; window.plausible = (...args) => calls.push(args);',
  matomo: 'window.calls = window._paq = [];',
  other: 'window.calls = []; window.analytics = { track: (...args) => calls.push(args) };',
};
type Name = keyof typeof setups;

async function bundle(name: Name): Promise<string> {
  const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
  const id = path(`./${name}.entry.js`);
  const first = path(`./${name}.setup.js`);
  // Its own module, so that it runs before the sample, as on a site that has its analytics already.
  const sources: Record<string, string> = {
    // With no account the journey comes from the page. A later `init` can still give `identify`.
    [first]: `import { stephook } from '@stephook/sdk/browser';
      ${setups[name]}
      window.ended = new Promise((resolve) => stephook.on('run_ended', resolve));
      stephook.init({ journeys: [${JSON.stringify(journey)}] });`,
    [id]: `import ${JSON.stringify(first)};
      import ${JSON.stringify(path(`../src/samples/analytics/${name}.ts`))};`,
  };
  const { output } = await build({
    input: id,
    plugins: [
      {
        name: 'entry',
        resolveId: (each) => (each in sources ? each : null),
        load: (each) => sources[each] ?? null,
      },
    ],
    platform: 'browser',
    tsconfig: false,
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  return output[0].code;
}

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser?.close());

/** A visitor finishes the journey by hand. Gives the page, and what it sent to other addresses. */
async function finish(
  name: Name,
): Promise<{ page: Page; sent: string[]; ended: () => Promise<Json> }> {
  const script = await bundle(name);
  // Mixpanel sends nothing from a browser that says it is headless.
  const page = await browser.newPage({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143' });
  page.setDefaultTimeout(10_000);
  const sent: string[] = [];
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.url() === 'https://shop.example/') {
      return route.fulfill({ contentType: 'text/html', body: shop });
    }
    const body = decodeURIComponent(request.postData() ?? '');
    // Mixpanel puts its JSON in base64.
    sent.push(body.startsWith('data=') ? atob(body.slice('data='.length)) : body);
    const settings = { integrations: { 'Segment.io': { apiKey: 'key' } } };
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: new URL(request.url()).hostname === 'cdn.segment.com' ? settings : {},
    });
  });
  await page.goto('https://shop.example/');
  await page.addScriptTag({ content: script });
  await page.getByLabel('ZIP').fill('94103');
  await page.getByText('Get a quote').click();
  const ended = () => page.evaluate(() => (window as unknown as { ended: Promise<Json> }).ended);
  await ended();
  return { page, sent, ended };
}

const run = { journey_id: 'get-quote', channel: 'page', path: 'completed', goal: 'met' };
const timed = { ...run, duration_ms: expect.any(Number) };

test.each<[Name, unknown]>([
  ['google-analytics', ['event', 'stephook_journey_run', timed]],
  ['tag-manager', { event: 'stephook_journey_run', ...timed }],
  ['plausible', ['stephook_journey_run', { props: run }]],
  ['matomo', ['trackEvent', 'StepHook', 'get-quote: completed', 'page', expect.any(Number)]],
  ['other', ['stephook_journey_run', timed]],
])('%s is told of the run', async (name, call) => {
  const { page } = await finish(name);
  expect(await page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toEqual([
    call,
  ]);
});

test.each<Name>(['mixpanel', 'segment'])('%s sends the run from the page', async (name) => {
  const { sent } = await finish(name);
  await expect
    .poll(() => sent.filter((body) => body.includes('stephook_journey_run')), { timeout: 10_000 })
    .toHaveLength(1);
  const [body] = sent.filter((each) => each.includes('stephook_journey_run'));
  for (const [key, value] of Object.entries(run)) expect(body).toContain(`"${key}":"${value}"`);
  expect(body).not.toContain('94103');
});

test('PostHog: the run has the ids PostHog has', async () => {
  const { page, ended } = await finish('posthog');
  const ids = await page.evaluate(() => {
    const { posthog } = window as unknown as {
      posthog: { get_session_id(): string; get_distinct_id(): string };
    };
    return { sessionId: posthog.get_session_id(), personId: posthog.get_distinct_id() };
  });
  expect(ids.personId).toMatch(/^[0-9a-f-]{36}$/);
  expect(await ended()).toMatchObject(ids);
});

test('Amplitude: the run has the ids Amplitude has', async () => {
  const { page, ended } = await finish('amplitude');
  const ids = await page.evaluate(() => {
    const { amplitude } = window as unknown as {
      amplitude: { getSessionId(): number; getDeviceId(): string };
    };
    return { sessionId: String(amplitude.getSessionId()), personId: amplitude.getDeviceId() };
  });
  expect(ids.sessionId).toMatch(/^\d{13}$/);
  expect(await ended()).toMatchObject(ids);
});

test.each<[Name, string]>([
  ['posthog', 'window.posthog.opt_out_capturing();'],
  ['amplitude', 'window.amplitude.setOptOut(true);'],
])('%s: a visitor who opted out has no ids', async (name, optOut) => {
  const before = setups[name];
  setups[name] = `${before} ${optOut}`;
  try {
    const { ended } = await finish(name);
    const event = await ended();
    expect(event).not.toHaveProperty('sessionId');
    expect(event).not.toHaveProperty('personId');
  } finally {
    setups[name] = before;
  }
});
