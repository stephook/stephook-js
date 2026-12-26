/**
 * What `readPage` says of a page: which markers it has, what a person could do with each, and which
 * steps couldn't run yet. The page needs no SDK, and nothing of the reading stays on it.
 */
import type { JourneyData } from '@stephook/protocol';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readPage } from '../src/testing';
import { browserType } from './engine.browser';

const ORIGIN = 'https://garage.example';

const PAGE = `
  <form data-stephook="visit-form">
    <input type="date" data-stephook="day" value="2027-01-05">
    <select data-stephook="service"><option value="">Pick one<option value="tyres">Tyres<option>Full service<option disabled>MOT</select>
    <label><input type="radio" name="when" value="am" data-stephook="when" style="display:none">Morning</label>
    <label><input type="radio" name="when" value="pm" data-stephook="when" style="display:none">Afternoon</label>
    <input type="password" data-stephook="pin" value="hunter2">
    <button type="button" data-stephook="book" hidden>Book</button>
    <button type="button" data-stephook="later" disabled>Later</button>
  </form>
  <ul><li data-stephook="garage" data-stephook-id="north">North<li data-stephook="garage" data-stephook-id="south">South</ul>
  <div style="height:3000px"></div>
  <div style="position:relative;width:200px;height:40px"><button data-stephook-key="offer">Offer</button>
    <div style="position:absolute;inset:0;background:white">Cookies</div></div>`;

const journey = (over: object): JourneyData =>
  ({
    id: 'book-visit',
    intent: 'create.appointment',
    start: '/visit',
    goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
    steps: [
      { fill: 'day', schema: { type: 'string' } },
      { choose: 'when', schema: { type: 'string' } },
      { confirm: 'book' },
      { waitFor: 'booked' },
    ],
    ...over,
  }) as never;

let browser: Browser;
beforeAll(async () => {
  browser = await browserType.launch();
}, 60_000);
afterAll(() => browser?.close());

async function open(path: string, html = PAGE): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      // The page's own policy allows no script at all.
      headers: { 'content-security-policy': "script-src 'none'" },
      body: `<!doctype html><body>${html}</body>`,
    }),
  );
  await page.goto(`${ORIGIN}${path}`);
  return page;
}

describe('readPage', { timeout: 30_000 }, () => {
  it('lists each marker with its element, its state, the steps that fit and what it offers', async () => {
    const page = await open('/visit?email=ada@example.com#top');
    const { address, markers } = await readPage(page);
    expect(address).toBe(`${ORIGIN}/visit`);
    const of = Object.fromEntries(markers.map(({ key, ...rest }) => [key, rest]));
    expect(Object.keys(of)).toEqual([
      ...['visit-form', 'day', 'service', 'when', 'pin', 'book', 'later', 'garage', 'offer'],
    ]);
    expect(of['visit-form']).toMatchObject({ element: '<form>', state: 'visible' });
    expect(of.day).toEqual({ element: '<input type="date">', state: 'visible', steps: ['fill'] });
    expect(of.service).toMatchObject({
      steps: ['fill', 'choose'],
      options: ['tyres', 'Full service'],
    });
    // A site often hides the radio button and styles its label.
    expect(of.when).toMatchObject({ state: 'visible', count: 2, options: ['am', 'pm'] });
    expect(of.pin).toMatchObject({ secret: true });
    expect(of.book).toMatchObject({ state: 'hidden', steps: ['click', 'confirm'] });
    expect(of.later).toMatchObject({ state: 'disabled' });
    expect(of.garage).toMatchObject({ count: 2, ids: ['north', 'south'], steps: [] });
    expect(of.offer).toMatchObject({ state: 'covered' });
    await page.close();
  });

  it('returns nothing that a field holds, and leaves nothing on the page', async () => {
    const page = await open('/visit');
    await page.fill('[data-stephook=day]', '2027-02-03');
    const names = () => page.evaluate(() => Object.keys(window).length + scrollY);
    const before = await names();
    const text = JSON.stringify(await readPage(page, [journey({})]));
    expect(text).not.toMatch(/hunter2|2027/);
    expect(await names()).toBe(before);
    await page.close();
  });

  it('says whether a journey can start here, and which steps have no element to use yet', async () => {
    const page = await open('/visit');
    const [here, elsewhere, not] = (
      await readPage(page, [
        journey({}),
        journey({ id: 'b', start: '/other' }),
        journey({
          id: 'c',
          goal: { start: { marker: 'gone' }, done: { marker: 'booked' } },
          steps: [{ click: 'garage' }, { click: { key: 'day', value: 'x' } }],
        }),
      ])
    ).journeys;
    expect(here).toEqual({
      id: 'book-visit',
      onStartPage: true,
      canStart: true,
      troubles: [
        { step: 'book', key: 'book', problem: 'hidden' },
        { step: 'booked', key: 'booked', problem: 'missing' },
      ],
    });
    expect(elsewhere).toMatchObject({ onStartPage: false, canStart: true });
    expect(not!.troubles).toEqual([
      { step: 'garage', key: 'garage', problem: 'wrong_kind' },
      { step: 'day', key: 'day', value: 'x', problem: 'missing' },
    ]);
    await page.close();
  });

  it('keeps the route of a site that routes with #, without what follows it', async () => {
    const page = await open('/#/visit?email=ada@example.com');
    const { address, journeys } = await readPage(page, [journey({})]);
    expect(address).toBe(`${ORIGIN}/#/visit`);
    expect(journeys[0]!.onStartPage).toBe(true);
    await page.close();
  });
});
