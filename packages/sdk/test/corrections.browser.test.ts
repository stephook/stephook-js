/**
 * What the user changes on the page after a call filled it in, in a real browser. Their value stands
 * when the agent calls again with the same arguments, and the answer names the field, never the value.
 */
import type { Browser } from 'playwright';
import { build } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ToolResult } from '../src/index';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';

const text = { type: 'string' };
const steps = {
  day: { fill: 'day', schema: text },
  garage: { choose: 'garage', schema: text },
  wash: { fill: 'wash', optional: true, schema: { type: 'boolean' } },
  code: { fill: 'code', optional: true, schema: text },
};
const journey = (...list: object[]) => ({
  id: 'book-repair',
  intent: 'create.appointment',
  tool: { name: 'book_repair', description: 'Book a repair.' },
  start: '/repairs',
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: [...list, { read: 'booked' }],
});
const all = journey(...Object.values(steps), { confirm: 'book' });
const args = { day: 'Friday', garage: 'north', wash: true, code: 'WINTER' };

const booked = `const { day, garage, wash, code } = Object.fromEntries(new FormData(form));
  form.outerHTML = '<p data-stephook=booked>' + [day, garage, wash, code].join(' ') + '</p>';`;

/** The site refuses a Friday when its button is not the confirmation, and can keep a draft. */
const site = `<!doctype html><body><form data-stephook="form" novalidate>
    <label>Day <input name="day" data-stephook="day" aria-describedby="why"></label><p id="why"></p>
    <button type="button" id="calendar">Pick Saturday</button>
    <label>Garage <select name="garage" data-stephook="garage"><option value="">Pick one
      <option value="north">North<option value="harbour">Harbour</select></label>
    <label>Wash <input type="checkbox" name="wash" data-stephook="wash"></label>
    <label>Code <input name="code" data-stephook="code"></label>
    <button data-stephook="send">Send</button>
    <button type="button" data-stephook="book">Book</button>
  </form><script>
    const form = document.querySelector('form');
    const { day } = form.elements;
    if (location.search === '?draft') {
      day.value = localStorage.day ?? '';
      day.addEventListener('change', () => (localStorage.day = day.value));
    }
    // Like many date pickers: it sets the field and tells nobody.
    document.getElementById('calendar').onclick = () => (day.value = 'Saturday');
    document.querySelector('[data-stephook=book]').onclick = () => { ${booked} };
    form.onsubmit = (event) => {
      event.preventDefault();
      const isFull = day.value === 'Friday';
      day.setAttribute('aria-invalid', String(isFull));
      document.getElementById('why').textContent = isFull ? 'Friday is full.' : '';
      if (!isFull) { ${booked} }
    };
  </script>`;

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
               window.stephook = stephook;
               stephook.init({ journeys: [window.journey] });`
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

async function visit(the: object = all, search = '') {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('https://garage.example/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `${site}<script>window.journey = ${JSON.stringify(the)};</script><script>${script}</script>`,
    }),
  );
  await page.goto(`https://garage.example/repairs${search}`);
  const call = (given: Record<string, unknown> = args): Promise<ToolResult> =>
    page.evaluate(
      (given) =>
        (window as unknown as { stephook: Stephook }).stephook.callTool('book_repair', given),
      given,
    );
  /** Types into a field and leaves it, as the user does. */
  const type = async (label: string, typed: string) => {
    await page.getByLabel(label).fill(typed);
    await page.getByLabel(label).blur();
  };
  const day = () => page.getByLabel('Day').inputValue();
  return { page, call, type, day };
}

const WAITING = 'waiting_for_confirmation';
const changed = (...names: string[]) =>
  expect.stringContaining(
    `The user changed ${names.map((name) => `"${name}"`).join(', ')} on the page`,
  ) as string;
const unchanged = expect.not.stringContaining('The user changed') as string;

describe('what the user corrects while a call waits for their yes', { timeout: 20_000 }, () => {
  it('stands when the agent calls again, and is what the site gets', async () => {
    const { page, call, type, day } = await visit();
    expect(await call()).toMatchObject({ status: WAITING, message: unchanged });
    await type('Day', 'Saturday');
    for (let i = 0; i < 2; i++) {
      const again = await call();
      expect(again).toMatchObject({ status: WAITING, message: changed('day') });
      expect(JSON.stringify(again)).not.toContain('Saturday');
      expect(await day()).toBe('Saturday');
    }
    await page.getByText('Book').click();
    await expect.poll(() => page.getByText('Saturday north on WINTER').count()).toBe(1);
    await expect
      .poll(() => call(), { timeout: 3000 })
      .toMatchObject({ status: 'completed', message: changed('day') });
  });

  it('is told with the result when they said yes before the agent called again', async () => {
    const { page, call, type } = await visit();
    await call();
    await type('Day', 'Saturday');
    await page.getByText('Book').click();
    await expect.poll(() => page.locator('[data-stephook=booked]').count()).toBe(1);
    await page.waitForTimeout(300);
    expect(await call()).toMatchObject({
      status: 'completed',
      message: changed('day'),
      results: { booked: 'Saturday north on WINTER' },
    });
  });

  it('can be an option, a box they untick, or a field they empty', async () => {
    const { page, call, type } = await visit();
    await call();
    await page.getByLabel('Garage').selectOption('harbour');
    await page.getByLabel('Wash').uncheck();
    await type('Code', '');
    expect(await call()).toMatchObject({
      status: WAITING,
      message: changed('garage', 'wash', 'code'),
    });
    expect(await page.getByLabel('Garage').inputValue()).toBe('harbour');
    expect(await page.getByLabel('Wash').isChecked()).toBe(false);
    expect(await page.getByLabel('Code').inputValue()).toBe('');
  });

  it('also stands when they pick it in a calendar that fires no event', async () => {
    const { page, call, day } = await visit();
    await call();
    await page.getByText('Pick Saturday').click();
    expect(await call()).toMatchObject({ status: WAITING, message: changed('day') });
    expect(await day()).toBe('Saturday');
  });

  it('gives way to a new value from the agent, and is news no more once the agent has it', async () => {
    const { call, type, day } = await visit();
    await call();
    await type('Day', 'Saturday');
    expect((await call({ ...args, day: 'Monday' })).message).toEqual(unchanged);
    expect(await day()).toBe('Monday');
    await type('Day', 'Saturday');
    expect((await call({ ...args, day: 'Saturday' })).message).toEqual(unchanged);
    await type('Day', 'Sunday');
    expect((await call({ ...args, day: 'Saturday' })).message).toEqual(changed('day'));
    expect(await day()).toBe('Sunday');
  });
});

describe('what the user fills in', { timeout: 20_000 }, () => {
  it('stands at a step after the one the call waits at', async () => {
    const the = journey({ confirm: 'send' }, steps.garage, steps.day, { confirm: 'book' });
    const { page, call, type, day } = await visit(the);
    const given = { day: 'Friday', garage: 'north' };
    expect(await call(given)).toMatchObject({ status: WAITING });
    await page.getByLabel('Garage').selectOption('harbour');
    await type('Day', 'Friday');
    await page.getByText('Send').click();
    await page.waitForTimeout(200);
    await type('Day', 'Saturday');
    expect(await call(given)).toMatchObject({ message: changed('garage', 'day') });
    expect(await day()).toBe('Saturday');
    expect(await page.getByLabel('Garage').inputValue()).toBe('harbour');
  });

  it('stands where they correct what the site refused', async () => {
    const { page, call, type } = await visit(journey(steps.day, { click: 'send' }));
    const given = { day: 'Friday' };
    expect(await call(given)).toMatchObject({ status: 'rejected', message: unchanged });
    await type('Day', 'Saturday');
    expect(await call(given)).toMatchObject({ status: 'completed', message: changed('day') });
    expect(await page.locator('[data-stephook=booked]').textContent()).toContain('Saturday');
  });
});

describe('when the page loads again', { timeout: 20_000 }, () => {
  it('fills an empty form in again, and leaves what the user types there', async () => {
    const { page, call, type, day } = await visit();
    await call();
    await page.goto(page.url());
    expect(await call()).toMatchObject({ status: WAITING, message: unchanged });
    expect(await day()).toBe('Friday');
    await page.goto(page.url());
    await type('Day', 'Saturday');
    expect(await call()).toMatchObject({ status: WAITING, message: changed('day') });
    expect(await day()).toBe('Saturday');
  });

  it("keeps the user's correction where the site kept it", async () => {
    const { page, call, type, day } = await visit(all, '?draft');
    await call();
    await type('Day', 'Saturday');
    await page.goto(page.url());
    expect(await day()).toBe('Saturday');
    expect(await call()).toMatchObject({ status: WAITING, message: changed('day') });
    expect(await day()).toBe('Saturday');
    expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain(
      'Saturday',
    );
  });

  it("never puts the agent's value back where the form lost the user's", async () => {
    const { page, call, type, day } = await visit();
    await call();
    await type('Day', 'Saturday');
    await page.goto(page.url());
    const lost = await call();
    expect(lost).toMatchObject({ status: WAITING, message: changed('day') });
    expect(lost.message).toContain('The user fills in "day"');
    expect(await day()).toBe('');
    // The rest of the form is back.
    expect(await page.getByLabel('Garage').inputValue()).toBe('north');
    // The agent has asked, and gives what the user said.
    expect(await call({ ...args, day: 'Saturday' })).toMatchObject({ message: unchanged });
    expect(await day()).toBe('Saturday');
  });
});
