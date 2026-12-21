/**
 * Links, in a real browser: a page opened with a journey's values after the `#` is filled in, as
 * far as the first confirmation and never past it.
 */
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SentEvent } from '../src/events';
import { browserType } from './engine.browser';
import { bundleUrl, createSigner, served, settingsFor } from './signed';
import { expectValid } from './valid';

const ORIGIN = 'https://shop.example';
const SAVED = 'stephook.run.book-table';

const journey = (changes: Record<string, unknown> = {}) => ({
  id: 'book-table',
  intent: 'create.reservation',
  tool: { name: 'book_table', description: 'Book a table.' },
  expose: ['url'],
  start: '/book',
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'date', schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } },
    { choose: 'guests', schema: { type: 'string', enum: ['2', '4'] } },
    { fill: 'email', schema: { type: 'string', minLength: 3 } },
    { click: 'review' },
    { confirm: 'book' },
  ],
  ...changes,
});

/** The booking form. `review` shows the site's own confirmation, which only the user answers. */
const form = (fields: string) => `
  <a id="top"></a>
  <form data-stephook-key="form" novalidate>
    ${fields}
    <button data-stephook-key="review">Review</button>
  </form>
  <script>
    document.querySelector('form').onsubmit = (event) => {
      event.preventDefault();
      event.target.outerHTML =
        '<div data-stephook-key="book"><button data-stephook-key="book-approve">Book it</button>' +
        '<button data-stephook-key="book-decline">Not now</button></div>';
      document.querySelector('[data-stephook-key=book-approve]').onclick = (click) => {
        click.target.parentElement.outerHTML = '<p data-stephook-key="booked">Booked</p>';
      };
    };
  </script>`;

const fields = `
  <label>Date <input data-stephook-key="date"></label>
  <label>Guests <select data-stephook-key="guests">
    <option value=""><option value="2">Two<option value="4">Four</select></label>
  <label>Email <input data-stephook-key="email"></label>`;

const pages: Record<string, string> = {
  '/book': form(fields),
  '/': form(fields),
  '/other': '<h1>Other</h1>',
  // What a row says and what its form value is are the site's own. Its public id is in the marker.
  '/salon': form(`
    <fieldset><legend>Service</legend>
      <label><input type="radio" name="service" value="17" data-stephook-key="service"
        data-stephook-value="haircut">Cut and finish</label>
      <label><input type="radio" name="service" value="23" data-stephook-key="service"
        data-stephook-value="colour">Haircut colour</label>
    </fieldset>
    <script>
      document.addEventListener('change', ({ target }) => {
        window.picked = target.getAttribute('data-stephook-value');
      });
    </script>`),
  '/secrets': form(`
    <label>Date <input data-stephook-key="date"></label>
    <label>Password <input type="password" data-stephook-key="password"></label>
    <label>Card <span data-stephook-key="card"><input autocomplete="cc-number"></span></label>
    <label>Code <input autocomplete="one-time-code" data-stephook-key="code"></label>`),
  '/first': `
    <div data-stephook-key="form">
      <label>Date <input name="date" data-stephook-key="date"></label>
      <a href="/second?from=first" data-stephook-key="next">Next</a>
    </div>`,
  '/second': form(`
    <label>Email <input data-stephook-key="email"></label>
    <label>Member code <input data-stephook-key="member"></label>`),
  // A link to the next page is pressed for the user. The button that saves is not.
  '/wizard': `
    <div data-stephook-key="form">
      <label>Date <input data-stephook-key="date"></label>
      <a href="/book" data-stephook-key="go">Next</a>
      <button data-stephook-key="save" onclick="window.saved = true">Save</button>
    </div>`,
  '/search': `
    <form data-stephook-key="form" onsubmit="event.preventDefault();
      this.outerHTML = '<p data-stephook-key=results>3 tables</p>'">
      <label>Date <input data-stephook-key="date"></label>
      <button data-stephook-key="search">Search</button>
    </form>`,
};

type Recorded = SentEvent & Record<string, unknown>;

/** What every event carries, which these tests do not look at. */
const ENVELOPE = [
  'at',
  'schemaVersion',
  'eventId',
  'source',
  'sdkVersion',
  'install',
  'intent',
  'site',
  'agent',
];

let browser: Browser;
let script: string;
let sign: (bundle: unknown) => Promise<string>;

beforeAll(async () => {
  const signer = await createSigner();
  sign = signer.sign;
  const { output } = await build({
    input: 'page',
    plugins: [
      signer.keys,
      {
        name: 'page',
        resolveId: (id) => (id === 'page' ? id : null),
        load: (id) =>
          id === 'page'
            ? `import { stephook } from ${JSON.stringify(new URL('../src/browser.ts', import.meta.url).pathname)};
               window.stephook = stephook;
               // Events are kept across pages, as a site's own analytics would keep them.
               stephook.on('event', (event) => {
                 const all = JSON.parse(sessionStorage.getItem('events') ?? '[]');
                 all.push({ ...event, ...(event.error && { error: String(event.error) }) });
                 sessionStorage.setItem('events', JSON.stringify(all));
               });
               stephook.init({ journeys: [window.journey], ...window.options });`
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

interface Visit {
  journey?: Record<string, unknown>;
  /** What the site's bundle sets for the journey. Without it the page has no site key. */
  settings?: Record<string, unknown>;
  clock?: boolean;
}

/** A tab on the site. Every page of it starts the SDK, as a site's own bundle would. */
async function visit({ journey: given = journey(), settings, clock = false }: Visit = {}) {
  const page: Page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  if (clock) await page.clock.install();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
  if (settings) {
    const body = await sign(settingsFor('shop', 'book-table', settings));
    await page.route(bundleUrl('shop'), (route) => route.fulfill(served(body)));
  }
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const options = settings ? { siteKey: 'shop' } : {};
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body>${pages[pathname] ?? '<h1>Not found</h1>'}
        <script>history.replaceState({ router: 'kept' }, '');
          window.journey = ${JSON.stringify(given)};
          window.options = ${JSON.stringify(options)};</script>
        <script>${script}</script></body>`,
    });
  });
  const events = async (type?: string) => {
    const all = await page.evaluate(
      () => JSON.parse(sessionStorage.getItem('events') ?? '[]') as Recorded[],
    );
    expectValid(all);
    return all.filter((event) => type === undefined || event.type === type);
  };
  const heard = async (type: string) => {
    await expect.poll(() => events(type), { timeout: 8000 }).not.toHaveLength(0);
    return (await events(type)).map((event) => {
      const own: Record<string, unknown> = { ...event };
      for (const name of ENVELOPE) delete own[name];
      return own;
    });
  };
  const value = (marker: string) =>
    page.evaluate((key) => {
      const marked = document.querySelector(`[data-stephook-key=${key}]`)!;
      const field = marked.matches('input, select') ? marked : marked.querySelector('input')!;
      return (field as HTMLInputElement).value;
    }, marker);
  const saved = () => page.evaluate((key) => sessionStorage.getItem(key), SAVED);
  /** The user presses a button once the link has done `after`: a link never presses one itself. */
  const press = async (text: string, after: string) => {
    const done = async () => (await events('transition')).some(({ stepId }) => stepId === after);
    await expect.poll(done, { timeout: 8000 }).toBe(true);
    await page.getByText(text, { exact: true }).click();
  };
  /** The user presses Review once the link has filled the booking form. */
  const review = (after = 'email') => press('Review', after);
  return { page, requests, events, heard, value, saved, press, review };
}

const LINK = 'sh.journey=book-table&sh.date=2027-03-01&sh.guests=4&sh.email=ana%40mail.example';

describe('a link', { timeout: 30_000 }, () => {
  it('fills the form, stops at the confirmation, and the run completes only once the user presses the button', async () => {
    const { page, events, heard, requests, review } = await visit();
    await page.goto(`${ORIGIN}/book#${LINK}&sh.via=Example%20Agent`);
    // The link fills the form and leaves the site's own buttons alone: Review may change something.
    await expect.poll(async () => (await events('transition')).length).toBe(3);
    await page.waitForTimeout(500);
    expect(await page.getByText('Book it').count()).toBe(0);
    await review();
    await page.getByText('Book it').waitFor();
    expect(await heard('link_performed')).toMatchObject([{ status: 'waiting_for_confirmation' }]);
    expect(await heard('partial_fill')).toEqual([
      {
        type: 'partial_fill',
        journeyId: 'book-table',
        missing: [],
        invalid: [],
        ignored: [],
        unknown: 0,
        via: 'Example Agent',
      },
    ]);
    expect(await heard('run_started')).toMatchObject([{ channel: 'url' }]);
    // The link's own event names the run it started, so the two can be joined.
    const [{ runId }] = (await heard('run_started')) as [{ runId: string }];
    expect(runId).toBeTruthy();
    expect(await heard('link_performed')).toMatchObject([{ runId }]);

    // The link has not touched the button, and nothing presses it but the user.
    await page.waitForTimeout(500);
    expect(await events('run_ended')).toEqual([]);
    expect(await page.locator('[data-stephook-key=booked]').count()).toBe(0);

    await page.getByText('Book it').click();
    expect(await heard('run_ended')).toMatchObject([
      { channel: 'url', path: 'completed', goal: 'met' },
    ]);
    const steps = (await events('transition')).map(({ stepId, cause, isTrusted }) => [
      stepId,
      cause,
      isTrusted,
    ]);
    expect(steps).toEqual([
      // The link's own input is not a person's. The presses of the buttons are.
      ['date', 'done', false],
      ['guests', 'done', false],
      ['email', 'done', false],
      ['review', 'done', true],
      ['book', 'approved', true],
    ]);

    // The values were in no request, and no event holds one, or the link.
    for (const secret of ['2027-03-01', 'ana%40mail.example', 'ana@mail.example', 'sh.journey']) {
      expect(requests.filter((request) => request.includes(secret))).toEqual([]);
      expect(JSON.stringify(await events())).not.toContain(secret);
    }
  });

  it('takes its names out of the address bar once read, and a reload does not run it again', async () => {
    const { page, events, heard, value, review } = await visit();
    await page.goto(`${ORIGIN}/book#${LINK}`);
    await review();
    await page.getByText('Book it').waitFor();
    expect(await page.evaluate(() => location.href)).toBe(`${ORIGIN}/book`);
    expect(await page.evaluate(() => history.state as unknown)).toEqual({ router: 'kept' });
    await heard('link_performed');

    await page.reload();
    await page.waitForTimeout(700);
    expect(await value('date')).toBe('');
    expect(await heard('partial_fill')).toHaveLength(1);
    expect(await events('link_performed')).toHaveLength(1);
  });

  it('never gets past a confirmation, also when settings say it is not required', async () => {
    const { page, events, heard, review } = await visit({
      settings: { confirm: { book: { required: false } } },
    });
    // The page before saves the bundle, so the page with the link starts on it.
    await page.goto(`${ORIGIN}/other`);
    await expect
      .poll(() => page.evaluate(() => Object.keys(localStorage).length), { timeout: 5000 })
      .toBeGreaterThan(0);
    await page.goto(`${ORIGIN}/book#${LINK}`);
    await review();
    await page.getByText('Book it').waitFor();
    expect(await heard('link_performed')).toMatchObject([{ status: 'waiting_for_confirmation' }]);
    await page.waitForTimeout(500);
    expect(await page.locator('[data-stephook-key=booked]').count()).toBe(0);
    expect(await events('run_ended')).toEqual([]);
  });

  it('reads both shapes, and leaves the anchor or the route of the site as it was', async () => {
    const anchor = await visit();
    await anchor.page.goto(`${ORIGIN}/book#top&${LINK}`);
    await anchor.review();
    await anchor.page.getByText('Book it').waitFor();
    expect(await anchor.page.evaluate(() => location.hash)).toBe('#top');

    // A site that routes with `#`: the page is the route inside the hash.
    const route = await visit();
    await route.page.goto(`${ORIGIN}/#/book?tab=2&${LINK}`);
    await route.review();
    await route.page.getByText('Book it').waitFor();
    expect(await route.page.evaluate(() => location.href)).toBe(`${ORIGIN}/#/book?tab=2`);
    expect(await route.heard('run_started')).toMatchObject([{ channel: 'url' }]);
  });

  it('runs when the address bar gets a link later', async () => {
    const { page, heard, review } = await visit();
    await page.goto(`${ORIGIN}/book`);
    await page.evaluate((link) => (location.hash = link), LINK);
    await review();
    await page.getByText('Book it').waitFor();
    expect(await heard('link_performed')).toMatchObject([{ status: 'waiting_for_confirmation' }]);
    expect(await page.evaluate(() => location.hash)).toBe('');
  });

  it('fills what is right and leaves the rest to the user, then goes on', async () => {
    const { page, events, heard, value, review } = await visit();
    await page.goto(
      `${ORIGIN}/book#sh.journey=book-table&sh.date=2027-03-01&sh.guests=zz9&sh.colour=crimson`,
    );
    expect(await heard('partial_fill')).toMatchObject([
      { missing: ['email'], invalid: ['guests'], ignored: [], unknown: 1 },
    ]);
    await expect.poll(() => value('date')).toBe('2027-03-01');
    expect(await value('guests')).toBe('');
    await page.waitForTimeout(300);
    expect(await page.getByText('Book it').count()).toBe(0);

    // The user does the two the link could not, then presses Review.
    await page.getByLabel('Guests').selectOption('2');
    await page.getByLabel('Email').fill('ana@mail.example');
    await page.getByLabel('Email').blur();
    await review();
    await page.getByText('Book it').waitFor();
    const steps = async () => (await events('transition')).map(({ stepId }) => stepId);
    await expect.poll(steps).toEqual(['date', 'guests', 'email', 'review']);
    const all = JSON.stringify(await events());
    for (const text of ['2027-03-01', 'zz9', 'crimson', 'colour', 'ana@']) {
      expect(all).not.toContain(text);
    }
  });

  it('never fills a field for a password, a card or a one-time code', async () => {
    const secret = { type: 'string' };
    const { page, heard, value } = await visit({
      journey: journey({
        start: '/secrets',
        steps: [
          { fill: 'date', schema: { type: 'string' } },
          { fill: 'password', schema: secret },
          { fill: 'card', schema: secret },
          { fill: 'code', schema: secret },
          { click: 'review' },
          { confirm: 'book' },
        ],
      }),
    });
    await page.goto(
      `${ORIGIN}/secrets#sh.journey=book-table&sh.date=2027-03-01&sh.password=hunter2&sh.card=card-number-x&sh.code=one-time-x`,
    );
    expect(await heard('partial_fill')).toMatchObject([
      { missing: [], invalid: [], ignored: ['password', 'card', 'code'], unknown: 0 },
    ]);
    await expect.poll(() => value('date')).toBe('2027-03-01');
    await page.waitForTimeout(300);
    expect([await value('password'), await value('card'), await value('code')]).toEqual([
      '',
      '',
      '',
    ]);
    // Nothing of them is kept for a later page either.
    for (const text of ['hunter2', 'card-number-x', 'one-time-x']) {
      expect(
        await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage })),
      ).not.toContain(text);
    }
  });

  it('runs a journey that changes nothing to its end, once the user presses its button', async () => {
    const { page, heard, press } = await visit({
      journey: journey({
        intent: 'search.reservation',
        start: '/search',
        goal: { start: { marker: 'form' }, done: { marker: 'results' } },
        steps: [{ fill: 'date', schema: { type: 'string' } }, { click: 'search' }],
      }),
    });
    await page.goto(`${ORIGIN}/search#sh.journey=book-table&sh.date=2027-03-01`);
    expect(await heard('link_performed')).toMatchObject([{ status: 'waiting_for_confirmation' }]);
    await press('Search', 'date');
    expect(await heard('run_ended')).toMatchObject([{ path: 'completed', goal: 'met' }]);
  });

  it('presses a link to another page of the site, never a button, whatever the link comes from', async () => {
    const saving = await visit({
      journey: journey({
        start: '/wizard',
        steps: [
          { fill: 'date', schema: { type: 'string' } },
          { click: 'save' },
          { confirm: 'book' },
        ],
      }),
    });
    await saving.page.goto(`${ORIGIN}/wizard#sh.journey=book-table&sh.date=2027-03-01`);
    await expect.poll(() => saving.value('date')).toBe('2027-03-01');
    await saving.page.waitForTimeout(700);
    expect(await saving.page.evaluate(() => (window as { saved?: boolean }).saved)).toBeUndefined();

    const going = await visit({
      journey: journey({
        start: '/wizard',
        steps: [
          { fill: 'date', schema: { type: 'string' } },
          { click: 'go' },
          { id: 'booking', waitFor: { url: '/book' } },
          { fill: 'email', schema: { type: 'string' } },
          { click: 'review' },
          { confirm: 'book' },
        ],
      }),
    });
    await going.page.goto(
      `${ORIGIN}/wizard#sh.journey=book-table&sh.date=2027-03-01&sh.email=ana%40mail.example`,
    );
    await going.page.waitForURL(`${ORIGIN}/book`);
    await expect.poll(() => going.value('email'), { timeout: 8000 }).toBe('ana@mail.example');
  });

  it('fills the pages that follow, and keeps nothing once it is done', async () => {
    const { page, heard, value, saved, review } = await visit({
      journey: journey({
        start: '/first',
        steps: [
          { fill: 'date', schema: { type: 'string' } },
          { click: 'next' },
          { id: 'details', waitFor: { url: '/second' } },
          { fill: 'email', schema: { type: 'string' } },
          { fill: 'member', schema: { type: 'string', format: 'password' } },
          { click: 'review' },
          { confirm: 'book' },
        ],
      }),
    });
    let kept = '';
    page.on('framenavigated', () => void saved().then((text) => (kept ||= text ?? '')));
    await page.goto(
      `${ORIGIN}/first#sh.journey=book-table&sh.date=2027-03-01&sh.email=ana%40mail.example&sh.member=s3cret`,
    );
    // Next is a link to another page of the site, so the link follows it.
    await page.waitForURL(`${ORIGIN}/second?*`);
    await expect.poll(() => value('email'), { timeout: 8000 }).toBe('ana@mail.example');
    // The value for the later page crossed in the tab's storage. The secret one never did.
    const crossed = (await saved()) ?? kept;
    expect(crossed).not.toContain('s3cret');
    expect(await value('member')).toBe('');
    expect(await heard('partial_fill')).toMatchObject([{ ignored: ['member'] }]);

    // The user types the one the link left and presses Review, and the run goes on.
    await page.getByLabel('Member code').fill('s3cret');
    await page.getByLabel('Member code').blur();
    await review('member');
    await page.getByText('Book it').waitFor();
    await expect.poll(async () => (await saved()) ?? '').not.toContain('ana@mail.example');
    await page.getByText('Book it').click();
    expect(await heard('run_ended')).toMatchObject([{ channel: 'url', path: 'completed' }]);
    expect(await saved()).toBeNull();
  });
});

describe('a link is left alone', { timeout: 30_000 }, () => {
  it('when no journey has its id', async () => {
    const { page, heard, events } = await visit({ clock: true });
    await page.goto(`${ORIGIN}/book#sh.journey=book-room&sh.date=2027-03-01`);
    await page.clock.fastForward(11_000);
    expect(await heard('unknown_journey')).toEqual([
      { type: 'unknown_journey', name: 'book-room' },
    ]);
    expect(await events('run_started')).toEqual([]);
    // Its names are gone from the address bar all the same.
    expect(await page.evaluate(() => location.hash)).toBe('');
  });

  it('when the journey starts on another page', async () => {
    const { page, heard, events } = await visit();
    await page.goto(`${ORIGIN}/other#${LINK}`);
    expect(await heard('link_ignored')).toEqual([
      { type: 'link_ignored', journeyId: 'book-table', reason: 'wrong_page' },
    ]);
    expect(await events('partial_fill')).toEqual([]);
  });

  it('when the journey is turned off, or no longer offered by link', async () => {
    for (const [settings, reason] of [
      [{ enabled: false }, 'turned_off'],
      [{ expose: [] }, 'not_exposed'],
    ] as const) {
      const { page, heard, value } = await visit({ settings });
      await page.goto(`${ORIGIN}/other`);
      await expect
        .poll(() => page.evaluate(() => Object.keys(localStorage).length), { timeout: 5000 })
        .toBeGreaterThan(0);
      await page.goto(`${ORIGIN}/book#${LINK}`);
      expect(await heard('link_ignored')).toEqual([
        { type: 'link_ignored', journeyId: 'book-table', reason },
      ]);
      expect(await value('date')).toBe('');
      await page.close();
    }
  });

  it('when a journey that changes something has no confirmation', async () => {
    const { page, heard, value } = await visit({
      journey: journey({
        steps: [{ fill: 'date', schema: { type: 'string' } }, { click: 'review' }],
      }),
    });
    await page.goto(`${ORIGIN}/book#${LINK}`);
    expect(await heard('link_ignored')).toMatchObject([{ reason: 'no_confirm' }]);
    expect(await value('date')).toBe('');
  });

  it("when the page is in another site's frame", async () => {
    const { page } = await visit();
    await page.route('https://other.example/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><iframe src="${ORIGIN}/book#${LINK}" width="700" height="500"></iframe>`,
      }),
    );
    await page.goto('https://other.example/');
    const frame = page.frames().find((each) => new URL(each.url()).origin === ORIGIN)!;
    await frame.waitForSelector('[data-stephook-key=date]');
    await expect
      .poll(() => frame.evaluate(() => sessionStorage.getItem('events') ?? ''), { timeout: 5000 })
      .toContain('framed');
    expect(
      await frame.evaluate(
        () => (document.querySelector('[data-stephook-key=date]') as HTMLInputElement).value,
      ),
    ).toBe('');
  });
});

describe('a link to a journey that takes an id from a catalog', { timeout: 30_000 }, () => {
  const salon = journey({
    start: '/salon',
    steps: [
      { choose: 'service', from: 'services', schema: { type: 'string' } },
      { click: 'review' },
      { confirm: 'book' },
    ],
  });
  const chosen = (page: Page) =>
    page.evaluate(() => (window as unknown as { picked?: string }).picked ?? null);

  it('picks the row whose data-stephook-value is the id', async () => {
    const { page, heard, review } = await visit({ journey: salon });
    await page.goto(`${ORIGIN}/salon#sh.journey=book-table&sh.service=haircut`);
    await review('service');
    await page.getByText('Book it').waitFor();
    expect(await chosen(page)).toBe('haircut');
    expect(await heard('link_performed')).toMatchObject([{ status: 'waiting_for_confirmation' }]);
  });

  it('matches neither the words a row shows nor its form value', async () => {
    for (const id of ['Cut%20and%20finish', '17']) {
      const { page, heard } = await visit({ journey: salon });
      await page.goto(`${ORIGIN}/salon#sh.journey=book-table&sh.service=${id}`);
      await heard('partial_fill');
      await page.waitForTimeout(300);
      expect(await chosen(page)).toBeNull();
      await page.close();
    }
  });

  it('leaves the choice to the user when no row has the id, then goes on', async () => {
    const { page, events, heard, review } = await visit({ journey: salon });
    await page.goto(`${ORIGIN}/salon#sh.journey=book-table&sh.service=massage`);
    await expect
      .poll(async () => (await heard('partial_fill')).at(-1))
      .toMatchObject({ invalid: ['service'] });
    await page.waitForTimeout(300);
    expect(await chosen(page)).toBeNull();
    expect(await page.getByText('Book it').count()).toBe(0);

    await page.getByLabel('Haircut colour').check();
    await review('service');
    await page.getByText('Book it').waitFor();
    expect(await chosen(page)).toBe('colour');
    // No event says which id the link had, or which the user picked.
    const all = JSON.stringify(await events());
    for (const text of ['massage', 'colour', 'haircut']) expect(all).not.toContain(text);
  });
});
