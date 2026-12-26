/**
 * The Playwright helper, in a real browser, against a small quote site with three journeys: one
 * that asks for a quote and has to be confirmed, one that only reads, and one opened by link.
 */
import type { JourneyData } from '@stephook/protocol';
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  expectJourney,
  JourneyExpectationError,
  openJourneyLink,
  provideJourneys,
  runJourney,
} from '../src/testing';
import { browserType } from './engine.browser';

const ORIGIN = 'https://quotes.example';

const journeys: JourneyData[] = [
  {
    id: 'get-quote',
    intent: 'create.quote',
    goal: {
      start: { marker: 'quote-form' },
      done: {
        response: {
          url: '/api/quotes',
          method: 'POST',
          status: 201,
          match: { path: 'quote.id', exists: true },
        },
      },
    },
    steps: [
      { fill: 'zip', schema: { type: 'string', pattern: '^\\d{5}$' } },
      { timeout: 500, choose: 'cover', schema: { type: 'string', enum: ['basic', 'full'] } },
      { timeout: 500, click: 'next' },
      { confirm: 'quote-confirm' },
      { read: 'price' },
    ],
  },
  {
    id: 'find-plan',
    intent: 'read.plan',
    goal: { start: { marker: 'plan-form' }, done: { marker: 'plan' } },
    steps: [{ fill: 'topic', schema: { type: 'string' } }, { click: 'search' }, { read: 'plan' }],
  },
  {
    id: 'book-visit',
    intent: 'create.appointment',
    tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
    expose: ['url'],
    start: '/book',
    goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
    steps: [
      { fill: 'day', schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } },
      { click: 'review' },
      { confirm: 'visit-confirm' },
    ],
  },
  {
    id: 'pay-bill',
    intent: 'create.payment',
    goal: { start: { marker: 'pay-form' }, done: { marker: 'paid' } },
    steps: [
      { fill: 'amount', schema: { type: 'string' } },
      { confirm: 'pay', level: 'passkey' },
    ],
  },
  {
    id: 'sign-off',
    intent: 'create.approval',
    goal: { start: { marker: 'sign-form' }, done: { marker: 'signed' } },
    steps: [
      { fill: 'note', schema: { type: 'string' } },
      { confirm: 'sign', level: 'out-of-band', approved: 'signed' },
    ],
  },
] as never;

/** The same journey with its `approved` marker left out. */
const unguarded = {
  ...journeys.find(({ id }) => id === 'sign-off')!,
  steps: [
    { fill: 'note', schema: { type: 'string' } },
    { confirm: 'sign', level: 'out-of-band' },
  ],
} as never as JourneyData;

/** A confirmation the site draws itself: the user answers with its own buttons. */
const confirmation = (key: string, onApprove: string) => `
  const dialog = document.createElement('div');
  dialog.dataset.stephook = '${key}';
  dialog.innerHTML = '<button data-stephook="${key}-approve">Yes, go ahead</button>' +
    '<button data-stephook="${key}-decline">No</button>';
  document.body.append(dialog);
  dialog.querySelector('[data-stephook=${key}-approve]').onclick = () => { dialog.remove(); ${onApprove} };
  dialog.querySelector('[data-stephook=${key}-decline]').onclick = () => dialog.remove();`;

const pages: Record<string, string> = {
  '/': `
    <form data-stephook="quote-form" novalidate onsubmit="return false">
      <label>ZIP <input data-stephook="zip"></label>
      <label>Cover <select data-stephook="cover">
        <option value=""><option value="basic">Basic<option value="full">Full</select></label>
      <button type="button" data-stephook="next">Next</button>
    </form>
    <script>
      document.querySelector('[data-stephook=next]').onclick = () => {
        ${confirmation(
          'quote-confirm',
          `fetch('/api/quotes', { method: 'POST' }).then(async (response) => {
            const { quote } = await response.json();
            document.body.insertAdjacentHTML('beforeend',
              '<p data-stephook="price">' + (quote ? quote.price : 'No quote') + '</p>');
          });`,
        )}
      };
    </script>`,
  '/plans': `
    <form data-stephook="plan-form" onsubmit="return false">
      <label>Topic <input data-stephook="topic"></label>
      <button type="button" data-stephook="search">Search</button>
    </form>
    <script>
      document.querySelector('[data-stephook=search]').onclick = () =>
        document.body.insertAdjacentHTML('beforeend', '<p data-stephook="plan">Plan B</p>');
    </script>`,
  '/book': `
    <form data-stephook="visit-form" onsubmit="return false">
      <label>Day <input data-stephook="day"></label>
      <button type="button" data-stephook="review">Review</button>
    </form>
    <script>
      document.querySelector('[data-stephook=review]').onclick = () => {
        ${confirmation('visit-confirm', `document.body.insertAdjacentHTML('beforeend', '<p data-stephook="booked">Booked</p>');`)}
      };
    </script>`,
  // Paying asks for the account holder's passkey, with user verification.
  '/pay': `
    <form data-stephook="pay-form" onsubmit="return false">
      <label>Amount <input data-stephook="amount"></label>
      <button type="button" data-stephook="pay">Pay</button>
    </form>
    <script>
      document.querySelector('[data-stephook=pay]').onclick = () => {
        const done = () => document.body.insertAdjacentHTML('beforeend', '<p data-stephook="paid">Paid</p>');
        navigator.credentials.get({ publicKey: {
          challenge: new Uint8Array(32), timeout: 1000, userVerification: 'required',
        } }).then(done, done);
      };
    </script>`,
  // Signing off sends a request to the user's phone; the page says when it was approved.
  '/sign': `
    <form data-stephook="sign-form" onsubmit="return false">
      <label>Note <input data-stephook="note"></label>
      <button type="button" data-stephook="sign">Approve on my phone</button>
    </form>
    <script>
      document.querySelector('[data-stephook=sign]').onclick = () => setTimeout(() =>
        document.body.insertAdjacentHTML('beforeend', '<p data-stephook="signed">Approved</p>'), 300);
    </script>`,
};

let browser: Browser;
let script: string;

beforeAll(async () => {
  const { output } = await build({
    input: 'page',
    plugins: [
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page'
            ? `import { stephook } from ${JSON.stringify(new URL('../src/browser.ts', import.meta.url).pathname)};
               stephook.init({ journeys: window.journeys });`
            : null,
      },
    ],
    write: false,
    output: { format: 'iife', codeSplitting: false },
  });
  script = output[0].code;
  browser = await browserType.launch();
  await (await browser.newPage()).close();
}, 60_000);
afterAll(() => browser?.close());

interface Site {
  /** What the quote API answers with. */
  quote?: { status: number; json: object };
  /** Changes to a page's markup, to take a marker away or change it. */
  edit?: (html: string, path: string) => string;
  /** The page holds no journeys of its own: the test provides them. */
  bare?: boolean;
}

async function open(path = '/', { quote, edit, bare }: Site = {}) {
  const page: Page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.route(`${ORIGIN}/api/quotes`, (route) =>
    route.fulfill(quote ?? { status: 201, json: { quote: { id: 'q-1', price: '$12.40' } } }),
  );
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/api/')) return route.fallback();
    const html = pages[pathname] ?? '<h1>Not found</h1>';
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body>${edit ? edit(html, pathname) : html}
        <script>window.journeys = ${JSON.stringify(bare ? [] : journeys)};</script>
        <script>${script}</script></body>`,
    });
  });
  await page.goto(`${ORIGIN}${path}`);
  return page;
}

/** A page that still has the old attribute names. */
const old = (html: string) =>
  html
    .replaceAll('data-stephook=', 'data-stephook-key=')
    .replaceAll('dataset.stephook ', 'dataset.stephookKey ');

describe('runJourney', { timeout: 30_000 }, () => {
  it('performs the journey as a test, answers the confirmation and reports the run', async () => {
    const page = await open();
    const run = await runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { journeys });
    expect(run).toMatchObject({
      journey: 'get-quote',
      path: 'completed',
      goal: 'met',
      results: { price: '$12.40' },
    });
    expect(run.stoppedAt).toBeUndefined();
    expect(run.events.filter(({ type }) => type === 'run_started')).toMatchObject([
      { channel: 'test' },
    ]);
    // The confirmation was answered by a press a person could make, and nothing else was touched.
    expect(run.events.filter(({ type }) => type === 'confirm')).toMatchObject([
      { answer: 'confirmed' },
    ]);
    expect(await page.inputValue('[data-stephook=zip]')).toBe('10001');
    expectJourney(run).toComplete();
    expectJourney(run).toMeetGoal();
  });

  it('runs a journey, and opens one by link, on a page with the old attribute names', async () => {
    const page = await open('/', { edit: old });
    expect(await page.locator('[data-stephook]').count()).toBe(0);
    const run = await runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { journeys });
    expectJourney(run).toMeetGoal();
    const url = `${ORIGIN}/book#sh.journey=book-visit&sh.day=2027-03-01`;
    await openJourneyLink(await open('/other', { edit: old }), url, {
      fields: { day: '2027-03-01' },
    });
  });

  it('stops at the confirmation when asked to, and presses nothing', async () => {
    const page = await open('/');
    const run = await runJourney(
      page,
      'get-quote',
      { zip: '94110', cover: 'full' },
      { journeys, confirm: 'stop' },
    );
    expect(run).toMatchObject({
      path: 'waiting_for_confirmation',
      stoppedAt: 'quote-confirm',
      confirmations: [],
    });
    await expect(page.locator('[data-stephook=quote-confirm]').count()).resolves.toBe(1);
    await page.close();
  });

  it('declines at the confirmation when asked to', async () => {
    const page = await open();
    const run = await runJourney(
      page,
      'get-quote',
      { zip: '10001', cover: 'basic' },
      { journeys, confirm: 'decline' },
    );
    expect(run).toMatchObject({ path: 'declined', stoppedAt: 'quote-confirm' });
    expectJourney(run).toBeDeclined();
    expect(() => expectJourney(run).toComplete()).toThrow(
      /Journey "get-quote" was expected to complete, but ended declined at step "quote-confirm"/,
    );
    expect(await page.locator('[data-stephook=price]').count()).toBe(0);
  });

  it('reports goal not_met when the quote API answers 422', async () => {
    const page = await open('/', { quote: { status: 422, json: {} } });
    const run = await runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { journeys });
    expect(run).toMatchObject({ path: 'completed', goal: 'not_met' });
    expectJourney(run).toComplete();
    expect(() => expectJourney(run).toMeetGoal()).toThrow(
      'Journey "get-quote" was expected to meet its goal, but ended completed, goal not_met.',
    );
  });

  it('names the journey, the step and the key when a marker is gone', async () => {
    const page = await open('/', {
      edit: (html) => html.replace('data-stephook="cover"', 'data-agent="cover"'),
    });
    const run = await runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { journeys });
    expect(run).toMatchObject({
      path: 'failed',
      stoppedAt: 'cover',
      marker: { key: 'cover', problem: 'missing' },
    });
    expect(() => expectJourney(run).toComplete()).toThrow(
      /Journey "get-quote" was expected to complete, but ended failed at step "cover", which looks for data-stephook="cover": no element on the page has it/,
    );
    expect(() => expectJourney(run).toComplete()).toThrow(JourneyExpectationError);
  });

  it('names the element that was there when it is the wrong kind', async () => {
    const page = await open('/', {
      edit: (html) =>
        html.replace(
          '<button type="button" data-stephook="next">Next</button>',
          '<p data-stephook="next">Next</p>',
        ),
    });
    const run = await runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { journeys });
    expect(run.marker).toMatchObject({ key: 'next', problem: 'wrong_kind' });
    expect(() => expectJourney(run).toComplete()).toThrow(
      /step "next", which looks for data-stephook="next": the element that has it is not one this step can use/,
    );
  });

  it('runs a journey with no confirmation, given by its id alone', async () => {
    const page = await open('/plans');
    const run = await runJourney(page, 'find-plan', { topic: 'rates' });
    expect(run).toMatchObject({ path: 'completed', goal: 'met', results: { plan: 'Plan B' } });
  });

  it('says what to do when the journey waits at a confirmation it does not know', async () => {
    const page = await open();
    await expect(
      runJourney(page, 'get-quote', { zip: '10001', cover: 'full' }, { timeout: 1500 }),
    ).rejects.toThrow(
      /had not finished after 1500 ms; it was at step "quote-confirm".*option `journeys`/s,
    );
  });

  it('says so when the page has no SDK', async () => {
    const page = await browser.newPage();
    await page.goto('about:blank');
    await expect(runJourney(page, 'get-quote', {}, { timeout: 500 })).rejects.toThrow(
      /no StepHook SDK on the page/,
    );
  });

  it('reports a wrong argument without touching the page', async () => {
    const page = await open();
    const run = await runJourney(page, 'get-quote', { zip: 'abc', cover: 'full' }, { journeys });
    expect(run).toMatchObject({
      path: 'not_run',
      error: { kind: 'invalid_arguments', argument: 'zip' },
    });
    expect(await page.inputValue('[data-stephook=zip]')).toBe('');
    expect(() => expectJourney(run).toComplete()).toThrow(/"zip" must match the pattern/);
  });
});

describe('confirmation levels', { timeout: 30_000 }, () => {
  const chromium = browserType.name() === 'chromium';

  /** Leaves the passkey request out: outside Chromium no virtual authenticator answers it. */
  const noPasskey = (html: string) =>
    html.replace(/navigator\.credentials\.get\([^]*?\)\.then\(done, done\)/, 'done()');

  it('finds that a passkey step asks for a passkey with user verification', async () => {
    const page = await open('/pay', {
      edit: (html, path) => (path === '/pay' && !chromium ? noPasskey(html) : html),
    });
    const run = await runJourney(page, 'pay-bill', { amount: '20' }, { journeys });
    expect(run.path).toBe('completed');
    expect(run.confirmations).toEqual([
      { step: 'pay', level: 'passkey', marker: 'pay', result: chromium ? 'ok' : 'not_checked' },
    ]);
    expectJourney(run).toGuardConfirmations();
  });

  it.each([
    [
      'asks without user verification',
      (html: string) => html.replace("'required'", "'discouraged'"),
    ],
    ['asks for no passkey', noPasskey],
  ])('names the step and the key when its control %s', async (_, edit) => {
    if (!chromium) return;
    const page = await open('/pay', {
      edit: (html, path) => (path === '/pay' ? edit(html) : html),
    });
    const run = await runJourney(page, 'pay-bill', { amount: '20' }, { journeys });
    expect(run.confirmations).toMatchObject([{ step: 'pay', result: 'no_user_verification' }]);
    expect(() => expectJourney(run).toGuardConfirmations()).toThrow(
      /Journey "pay-bill" has a confirmation an agent could pass without the person: step "pay" \(data-stephook="pay"\) is declared `passkey`/,
    );
  });

  it('waits at an out-of-band step until the site shows the approval', async () => {
    const page = await open('/sign');
    const run = await runJourney(page, 'sign-off', { note: 'ok' }, { journeys });
    expect(run).toMatchObject({ path: 'completed', goal: 'met' });
    expect(run.confirmations).toEqual([
      { step: 'sign', level: 'out-of-band', marker: 'sign', result: 'ok' },
    ]);
    expectJourney(run).toGuardConfirmations();
  });

  it('flags an out-of-band step with no approved marker, which a press passes', async () => {
    const page = await open('/sign');
    const run = await runJourney(page, unguarded, { note: 'ok' });
    expect(run.confirmations).toMatchObject([{ result: 'no_approved_marker' }]);
    expect(() => expectJourney(run).toGuardConfirmations()).toThrow(/names no `approved` marker/);
  });
});

describe('openJourneyLink', { timeout: 30_000 }, () => {
  const link = `${ORIGIN}/book#sh.journey=book-visit&sh.day=2027-03-01`;

  it('fills the form and stops at the first button, which it never presses', async () => {
    const page = await open('/other');
    const opened = await openJourneyLink(page, link, { fields: { day: '2027-03-01' } });
    expect(opened).toMatchObject({
      journey: 'book-visit',
      stoppedAt: 'review',
      left: { missing: [], invalid: [], ignored: [], unknown: 0 },
    });
    expect(await page.locator('[data-stephook=visit-confirm]').count()).toBe(0);
    expect(await page.locator('[data-stephook=booked]').count()).toBe(0);
  });

  it("looks only at the linked journey's events, not at another journey's run that ended", async () => {
    const page = await open('/other');
    // A person's own run of another journey ends as the link's page loads.
    await page.addInitScript(() => {
      if (location.pathname !== '/book') return;
      const w = window as unknown as { __stephookTest?: { events: unknown[] } };
      (w.__stephookTest ??= { events: [] }).events.push(
        { type: 'run_ended', journeyId: 'find-plan', outcome: { path: 'completed' } },
        { type: 'transition', journeyId: 'find-plan', to: 'plan' },
      );
    });
    const opened = await openJourneyLink(page, link, { fields: { day: '2027-03-01' } });
    expect(opened).toMatchObject({ journey: 'book-visit', stoppedAt: 'review' });
  });

  it('hears all of a page that loads, however much the page before had said', async () => {
    const page = await open('/other');
    await page.evaluate(() => {
      const w = window as unknown as { __stephookTest?: { events: unknown[] } };
      (w.__stephookTest ??= { events: [] }).events.push(...Array(20).fill({ type: 'sdk_error' }));
    });
    const opened = await openJourneyLink(page, link, { timeout: 5000 });
    expect(opened).toMatchObject({ journey: 'book-visit', stoppedAt: 'review' });
  });

  it('fails with the field when the form was not filled as expected', async () => {
    const page = await open('/other');
    await expect(openJourneyLink(page, link, { fields: { day: '2027-04-01' } })).rejects.toThrow(
      'Journey "book-visit", opened by link, did not fill data-stephook="day" as expected: it holds "2027-03-01", not "2027-04-01".',
    );
  });

  it('fails when the link was not acted on', async () => {
    const page = await open('/other');
    await expect(
      openJourneyLink(page, `${ORIGIN}/other#sh.journey=book-visit&sh.day=2027-03-01`, {
        timeout: 4000,
      }),
    ).rejects.toThrow(/was ignored: wrong_page/);
  });

  it('fails with the key when the link could not fill a field', async () => {
    const page = await open('/other', {
      edit: (html, path) =>
        path === '/book' ? html.replace('data-stephook="day"', 'data-agent="day"') : html,
    });
    await expect(openJourneyLink(page, link)).rejects.toThrow(
      /did not stop at a confirmation \(step "day" looks for data-stephook="day": missing\)/,
    );
  });
});

describe('provideJourneys', { timeout: 30_000 }, () => {
  it('registers fixture journeys on a page that holds none, open now or loaded later', async () => {
    const page = await open('/other', { bare: true });
    await provideJourneys(page, journeys);
    const opened = await openJourneyLink(
      page,
      `${ORIGIN}/book#sh.journey=book-visit&sh.day=2027-03-01`,
      {
        fields: { day: '2027-03-01' },
      },
    );
    expect(opened).toMatchObject({ journey: 'book-visit', stoppedAt: 'review' });
    // A page opened after the call is given them too.
    const fresh = await browser.newPage();
    await provideJourneys(fresh, journeys);
    await fresh.route(`${ORIGIN}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><body>${pages['/book']}<script>window.journeys = [];</script><script>${script}</script></body>`,
      }),
    );
    await fresh.goto(`${ORIGIN}/book`);
    const later = await runJourney(fresh, 'book-visit', { day: '2027-03-02' }, { journeys });
    expect(later).toMatchObject({ path: 'completed', goal: 'met' });
  });
});

describe('the entry point', () => {
  it('throws when it is loaded in a page', async () => {
    vi.resetModules();
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {});
    try {
      await expect(import('../src/testing')).rejects.toThrow(/is for Playwright tests/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
