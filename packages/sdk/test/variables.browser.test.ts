/**
 * Variables, in a real browser: the page says what it knows, and a journey performed on the page or a call
 * of the tool fills it in. The value goes into the field and nowhere else.
 */
import type { Browser, Page } from 'playwright';
import { build } from 'rolldown';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Performs } from '../src/dev-hook';
import type { SentEvent } from '../src/events';
import type { CallResult } from '../src/perform/result';
import type { Stephook } from '../src/shell';
import { browserType } from './engine.browser';
import { expectValid } from './valid';

const ORIGIN = 'https://acme.example';
const NAME = 'Maya Okonkwo-Reyes';
const PHONE = '+15550142887';
const OTHER = '+15559999999';

const text = { type: 'string' };
const steps = {
  name: { fill: 'name', variable: 'customerName', schema: text },
  phone: { fill: 'phone', variable: 'phone', schema: { type: 'string', pattern: '^\\+\\d+$' } },
  day: { fill: 'day', schema: text },
  book: { confirm: 'book' },
};
const orOther = { ...steps.phone, override: true };

const journey = (...list: object[]) => ({
  id: 'book-repair',
  intent: 'create.appointment',
  tool: { name: 'book_repair', description: 'Book a repair.' },
  expose: ['webmcp'],
  start: '/repairs',
  goal: { start: { marker: 'form' }, done: { marker: 'booked' } },
  steps: list,
});

const all = journey(steps.name, steps.phone, steps.day, steps.book);
const open = journey(steps.name, orOther, steps.day, steps.book);

const field = (key: string, attributes = '') =>
  `<label>${key} <input data-stephook="${key}" ${attributes}></label>`;
const book = `<div data-stephook="book"><button type="button" data-stephook="book-approve"
  onclick="document.querySelector('form').outerHTML = '<p data-stephook=booked>Booked</p>'">Book repair</button></div>`;
const form = (fields: string) => `<form data-stephook="form" novalidate>${fields}</form>`;
const garages = `<select data-stephook="garage"><option value="">Pick one
  <option value="1" data-stephook-id="north">North<option value="2" data-stephook-id="harbour">Harbour</select>`;

const pages: Record<string, string> = {
  '/repairs': form(field('name') + field('phone') + field('day') + book),
  '/prefilled': form(field('name', 'value="M. Okonkwo"') + field('phone') + field('day') + book),
  '/garages': form(garages + field('day') + book),
  '/secret': form(
    field('name', 'autocomplete="cc-name"') + field('phone', 'type="checkbox"') + field('day'),
  ),
  '/first': `<div data-stephook="form">${field('day')}<a href="/second" data-stephook="next">Next</a></div>`,
  '/second': form(field('phone') + book),
  // The site has rules of its own, and its message quotes what it refuses.
  '/strict': form(
    field('name') +
      field('phone', 'aria-describedby="why"') +
      '<p id="why"></p>' +
      field('day') +
      '<button data-stephook="next">Next</button>' +
      `<script>
        document.querySelector('form').onsubmit = (event) => {
          event.preventDefault();
          const phone = document.querySelector('[data-stephook=phone]');
          const ok = phone.value.startsWith('+44');
          phone.setAttribute('aria-invalid', String(!ok));
          document.getElementById('why').textContent = ok ? '' : phone.value + ' is not a UK number.';
          if (ok) event.target.insertAdjacentHTML('beforeend', ${JSON.stringify(book)});
        };
      </script>`,
  ),
};

interface Shop {
  stephook: Stephook;
  events: SentEvent[];
  results: CallResult[];
  known: Record<string, unknown>;
  asked: string[];
  document: {
    modelContext: {
      getTools(): Promise<{ name: string; inputSchema?: unknown }[]>;
      executeTool(tool: unknown, input: object): Promise<string>;
    };
  };
}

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
               window.events = JSON.parse(window.name || '[]');
               stephook.on('event', ({ error, ...event }) => {
                 window.events.push(event);
                 // Kept across pages, and out of the storage these tests look into.
                 window.name = JSON.stringify(window.events);
               });
               window.asked = [];
               const names = ['customerName', 'phone', 'usualGarage'];
               const ask = (name) => {
                 window.asked.push(name);
                 const known = window.known[name];
                 return known?.after ? new Promise((resolve) => setTimeout(resolve, known.after, known.value))
                   : known?.throws ? Promise.reject(new Error('offline')) : known;
               };
               stephook.init({
                 journeys: [window.journey],
                 variables: Object.fromEntries(names.map((name) => [name, () => ask(name)])),
               });`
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
// Firefox takes too long to close with every page of the file still open.
afterEach(() => Promise.all(browser.contexts().map((context) => context.close())));

/** A tab on the site, whose functions answer with what is in `known` when they are asked. */
async function visit(address: string, the: object, known: Record<string, unknown> = {}) {
  const page: Page = await browser.newPage();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body>${pages[new URL(route.request().url()).pathname] ?? ''}
        <script>window.journey = ${JSON.stringify(the)}; window.known = ${JSON.stringify(known)};</script>
        <script>${script}</script></body>`,
    }),
  );
  await page.goto(`${ORIGIN}${address}`);
  const value = (key: string) =>
    page.locator(`[data-stephook=${key}]`).evaluate((each) => (each as HTMLInputElement).value);
  const events = async (type?: string) => {
    const heard = await page.evaluate(() => (window as unknown as Shop).events);
    expectValid(heard);
    return heard.filter((event) => type === undefined || event.type === type);
  };
  /** What came of each variable: the step and the outcome, in order. */
  const told = async () =>
    ((await events('variable')) as unknown as { stepId: string; outcome: string }[]).map(
      ({ stepId, outcome }) => `${stepId}: ${outcome}`,
    );
  /** Someone signs in or out, or a value changes. */
  const set = (given: Record<string, unknown>) =>
    page.evaluate((given) => void Object.assign((window as unknown as Shop).known, given), given);
  const asked = () => page.evaluate(() => (window as unknown as Shop).asked);
  /** Types into a field and leaves it, as the user does. */
  const type = async (key: string, typed: string) => {
    await page.locator(`[data-stephook=${key}]`).fill(typed);
    await page.locator(`[data-stephook=${key}]`).blur();
  };
  const tool = async () => {
    const read = () =>
      page.evaluate(async () => {
        const [first] = await (window as unknown as Shop).document.modelContext.getTools();
        return typeof first?.inputSchema === 'string'
          ? (JSON.parse(first.inputSchema) as unknown)
          : first?.inputSchema;
      });
    await expect.poll(read, { timeout: 5000 }).toBeDefined();
    return (await read()) as {
      properties: Record<string, { description: string }>;
      required: string[];
    };
  };
  const names = () =>
    page.evaluate(async () => {
      const tools = await (window as unknown as Shop).document.modelContext.getTools();
      return tools.map(({ name }) => name);
    });
  const call = async (input: object, status?: string): Promise<CallResult> => {
    if (!status) await tool();
    // The status tool comes just after the answer to the call it is about.
    else await expect.poll(names, { timeout: 5000 }).toContain(status);
    const answer = await page.evaluate(
      async ([given, status]) => {
        const { modelContext } = (window as unknown as Shop).document;
        const tools = await modelContext.getTools();
        const one = status ? tools.find(({ name }) => name === status) : tools[0];
        return modelContext.executeTool(one, given);
      },
      [input, status] as const,
    );
    return JSON.parse(answer) as CallResult;
  };
  /** Nothing the SDK writes, sends or says holds the value. */
  const expectKept = async (secret: string, ...said: unknown[]) => {
    const storage = await page.evaluate(
      () => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }),
    );
    const written = [page.url(), storage, JSON.stringify(await events()), JSON.stringify(said)];
    for (const each of [...written, ...requests]) expect(each).not.toContain(secret);
  };
  /** The page's own code performs the journey, and waits with it. */
  const perform = (input: object = { day: 'Tuesday' }) =>
    page.evaluate((given) => {
      const { stephook } = window as unknown as Shop;
      void (stephook as never as Performs)[Symbol.for('stephook.perform')]!(
        'book-repair',
        given as Record<string, unknown>,
      );
    }, input);
  return { page, value, events, told, set, asked, type, tool, call, perform, expectKept };
}

/** Opens a page and has its own code perform the journey there. */
async function begin(
  address: string,
  the: object,
  known: Record<string, unknown> = {},
  input?: object,
) {
  const visited = await visit(address, the, known);
  await visited.perform(input);
  return visited;
}

const known = { customerName: NAME, phone: PHONE };

describe("a run the page's own code starts", { timeout: 30_000 }, () => {
  it('fills in what the page knows beside the values it is given, and keeps it on the page', async () => {
    const { value, told, events, expectKept } = await begin('/repairs', all, known);
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect([await value('name'), await value('phone')]).toEqual([NAME, PHONE]);
    expect(await told()).toEqual(['name: used', 'phone: used']);
    const [started] = await events('run_started');
    for (const event of await events('variable')) expect(event.runId).toBe(started!.runId);
    await expectKept(NAME);
    await expectKept(PHONE);
  });

  it('waits for a function that is slow, such as a request to the server', async () => {
    const slow = { customerName: { after: 300, value: NAME }, phone: { after: 300, value: PHONE } };
    const { value, told } = await begin('/repairs', all, slow);
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect([await value('name'), await value('phone')]).toEqual([NAME, PHONE]);
    expect(await told()).toEqual(['name: used', 'phone: used']);
  });

  it.each([
    ['fails', { throws: true }],
    ['takes too long', { after: 3300, value: PHONE }],
  ])('leaves the field to the user when a function %s, also once it answers', async (_, phone) => {
    const { page, value, told, type } = await begin('/repairs', all, { ...known, phone });
    await expect.poll(() => value('name')).toBe(NAME);
    await page.waitForTimeout(4000);
    expect(await value('phone')).toBe('');
    await type('phone', '+1');
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect(await told()).toEqual(['name: used', 'phone: not_set']);
  });

  it('leaves a field only the site fills in to the user, and goes on with the rest', async () => {
    const none = await begin('/repairs', all, { customerName: NAME });
    await expect.poll(() => none.value('name')).toBe(NAME);
    await none.page.waitForTimeout(300);
    expect(await none.value('phone')).toBe('');
    await none.type('phone', '555 0100');
    await expect.poll(() => none.value('day')).toBe('Tuesday');
    expect(await none.value('phone')).toBe('555 0100');
    expect(await none.told()).toEqual(['name: used', 'phone: not_set']);
  });

  it("sets it with override, and leaves it to the site's value otherwise", async () => {
    const given = await begin('/repairs', open, known, { day: 'Tuesday', phone: OTHER });
    await expect.poll(() => given.value('day')).toBe('Tuesday');
    expect(await given.value('phone')).toBe(OTHER);
    expect(await given.told()).toEqual(['name: used', 'phone: not_needed']);

    const left = await begin('/repairs', open, known);
    await expect.poll(() => left.value('day')).toBe('Tuesday');
    expect(await left.value('phone')).toBe(PHONE);
  });

  it('leaves what a field already holds', async () => {
    const the = { ...all, start: '/prefilled' };
    const { value, told } = await begin('/prefilled', the, known);
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect(await value('name')).toBe('M. Okonkwo');
    expect(await told()).toEqual(['name: not_needed', 'phone: used']);
  });

  it('takes what the page or the user put in the field before, with no variable set', async () => {
    const the = { ...all, start: '/prefilled' };
    const { value, told } = await begin('/prefilled', the, { phone: PHONE });
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect(await value('name')).toBe('M. Okonkwo');
    expect(await told()).toEqual(['name: not_needed', 'phone: used']);
  });

  it('lets a user who is typing finish, also when the answer comes meanwhile', async () => {
    const late = { customerName: NAME, phone: { after: 600, value: PHONE } };
    const { page, value } = await begin('/repairs', all, late);
    await expect.poll(() => value('name')).toBe(NAME);
    const phone = page.locator('[data-stephook=phone]');
    await phone.pressSequentially('+155');
    await page.waitForTimeout(1000);
    await phone.pressSequentially('50100');
    expect(await value('phone')).toBe('+15550100');
    await phone.blur();
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect(await value('phone')).toBe('+15550100');
  });

  it.each([
    ["breaks the step's schema", '555-0142'],
    ['is too long', `+${'1'.repeat(1024)}`],
    ['is no text or number', true],
  ])('leaves the field to the user when the value %s', async (_, phone) => {
    const { page, value, told, type } = await begin('/repairs', all, { ...known, phone });
    await expect.poll(() => value('name')).toBe(NAME);
    await page.waitForTimeout(300);
    expect(await value('phone')).toBe('');
    await type('phone', '+1');
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect(await told()).toEqual(['name: used', 'phone: invalid']);
  });

  it('never fills in a payment field, and never ticks a box', async () => {
    const start = '/secret';
    const card = { ...journey(steps.name, steps.day), intent: 'check.price', start };
    const one = await begin(start, card, known);
    await one.page.waitForTimeout(500);
    expect(await one.value('name')).toBe('');

    const consent = { ...journey({ ...steps.phone, schema: text }), intent: 'check.price', start };
    const two = await begin(start, consent, { phone: 'true' });
    await two.page.waitForTimeout(500);
    expect(await two.page.locator('[data-stephook=phone]').isChecked()).toBe(false);
  });

  it('picks an option by its public id, and leaves an id the page does not list to the user', async () => {
    const garage = { choose: 'garage', variable: 'usualGarage', schema: text };
    const the = { ...journey(garage, steps.day, steps.book), start: '/garages' };
    const one = await begin('/garages', the, { usualGarage: 'harbour' });
    await expect.poll(() => one.value('day')).toBe('Tuesday');
    expect(await one.value('garage')).toBe('2');

    const gone = await begin('/garages', the, { usualGarage: 'closed-garage' });
    await expect.poll(() => gone.told()).toEqual(['garage: refused']);
    expect(await gone.value('garage')).toBe('');
    await gone.page.locator('[data-stephook=garage]').selectOption('1');
    await expect.poll(() => gone.value('day')).toBe('Tuesday');
    await gone.expectKept('closed-garage');
  });

  it('fills in an optional field, and goes on without it when there is nothing', async () => {
    const the = journey({ ...steps.phone, optional: true }, steps.day, steps.book);
    const late = await begin('/repairs', the, { phone: { after: 300, value: PHONE } });
    await expect.poll(() => late.value('day')).toBe('Tuesday');
    expect(await late.value('phone')).toBe(PHONE);

    const never = await begin('/repairs', the);
    await expect.poll(() => never.value('day')).toBe('Tuesday');
    expect(await never.told()).toEqual(['phone: not_set']);
  });

  it('fills in a later page from what that page sets, and stores nothing between', async () => {
    const the = {
      ...journey(steps.day, { click: 'next' }, steps.phone, steps.book),
      start: '/first',
    };
    const { page, value, told, perform, expectKept } = await begin('/first', the, known);
    await page.waitForURL('**/second');
    // The page's code went with the page, so it calls again on this one.
    await perform();
    await expect.poll(() => value('phone')).toBe(PHONE);
    await expect.poll(told).toEqual(['phone: used']);
    await expectKept(PHONE);
  });

  it('asks when it fills a field, and not before', async () => {
    const { page, asked, perform, set, value } = await visit('/repairs', all, known);
    await page.waitForTimeout(300);
    expect(await asked()).toEqual([]);
    await set({ customerName: 'Sam', phone: OTHER });
    await perform();
    await expect.poll(() => value('day')).toBe('Tuesday');
    expect([await value('name'), await value('phone')]).toEqual(['Sam', OTHER]);
  });
});

describe('a call of the tool', { timeout: 30_000 }, () => {
  it('is offered no field that only the site fills in, and an optional one with override', async () => {
    const closed = await (await visit('/repairs', all, known)).tool();
    expect(Object.keys(closed.properties)).toEqual(['day']);
    const { properties, required } = await (await visit('/repairs', open, known)).tool();
    expect(required).toEqual(['day']);
    expect(properties.phone!.description).toBe(
      'phone. Filled in by the site when it knows the value. Needed only to use a different one.',
    );
  });

  it('fills in what the page knows, and never says it', async () => {
    const { value, call, told, expectKept } = await visit('/repairs', all, known);
    const result = await call({ day: 'Tuesday' });
    expect(result.status).toBe('waiting_for_confirmation');
    expect([await value('name'), await value('phone')]).toEqual([NAME, PHONE]);
    expect(await told()).toEqual(['name: used', 'phone: used']);
    await expectKept(PHONE, result);
  });

  it('is refused before the page is touched when it gives such a field', async () => {
    const { value, call } = await visit('/repairs', all, known);
    expect(await call({ day: 'Tuesday', phone: OTHER })).toMatchObject({
      status: 'not_run',
      error: {
        kind: 'invalid_arguments',
        argument: 'phone',
        message: 'The site fills in "phone". Call again without it.',
      },
    });
    expect(await value('name')).toBe('');
  });

  it('leaves a field the site has no value for to the user, and goes on in the next call', async () => {
    const { value, call, type, told } = await visit('/repairs', all, { customerName: NAME });
    expect(await call({ day: 'Tuesday' })).toMatchObject({
      status: 'waiting_for_confirmation',
      message:
        'The user fills in "phone" on the page. Tell them. When they write again, call book_repair_status first.',
    });
    expect(await value('day')).toBe('');
    await type('phone', '+1 555');
    expect(await call({ day: 'Tuesday' })).toMatchObject({
      status: 'waiting_for_confirmation',
      message: expect.stringContaining('confirmation') as string,
    });
    expect([await value('phone'), await value('day')]).toEqual(['+1 555', 'Tuesday']);
    expect(await told()).toEqual(['name: used', 'phone: not_set']);
  });

  it('asks the agent for it with override', async () => {
    const { value, call } = await visit('/repairs', open, { customerName: NAME });
    expect(await call({ day: 'Tuesday' })).toMatchObject({
      status: 'rejected',
      error: { kind: 'invalid_arguments', argument: 'phone' },
    });
    expect((await call({ day: 'Tuesday', phone: OTHER })).status).toBe('waiting_for_confirmation');
    expect(await value('phone')).toBe(OTHER);
  });

  const next = { click: 'next' };

  it("leaves a value the site's form refuses to the user, without quoting it", async () => {
    const the = {
      ...journey(steps.name, steps.phone, steps.day, next, steps.book),
      start: '/strict',
    };
    const { call, told, type, page, expectKept } = await visit('/strict', the, known);
    const refused = await call({ day: 'Tuesday' });
    expect(refused).toMatchObject({
      status: 'waiting_for_confirmation',
      message: expect.stringContaining('The user corrects "phone" on the page.') as string,
    });
    expect(await told()).toEqual(['name: used', 'phone: used', 'phone: refused']);
    await expectKept(PHONE, refused);

    await type('phone', '+44 20');
    await page.getByText('Next').click();
    expect(await call({ day: 'Tuesday' })).toMatchObject({
      status: 'waiting_for_confirmation',
      message: expect.stringContaining('"book"') as string,
    });
  });

  it('lets the agent correct it with override, also without quoting it', async () => {
    const the = { ...journey(steps.name, orOther, steps.day, next, steps.book), start: '/strict' };
    const { call, value, expectKept } = await visit('/strict', the, known);
    const refused = await call({ day: 'Tuesday' });
    expect(refused).toMatchObject({
      status: 'rejected',
      error: { kind: 'rejected', argument: 'phone', message: 'The site refused the value.' },
    });
    await expectKept(PHONE, refused);

    // Its own value is another matter: the site's words help it.
    expect(await call({ day: 'Tuesday', phone: OTHER })).toMatchObject({
      status: 'rejected',
      error: { argument: 'phone', message: `${OTHER} is not a UK number.` },
    });
    expect((await call({ day: 'Tuesday', phone: '+442079460000' })).status).toBe(
      'waiting_for_confirmation',
    );
    expect(await value('phone')).toBe('+442079460000');
  });
});

describe(
  'when the page loads again while a call waits at the confirmation',
  { timeout: 30_000 },
  () => {
    const waiting = {
      status: 'waiting_for_confirmation',
      message: expect.stringContaining('waiting for confirmation on the page') as string,
    };
    const inForm = async ({ value }: Awaited<ReturnType<typeof visit>>) => [
      await value('name'),
      await value('phone'),
      await value('day'),
    ];

    it('fills the form in again, says no value, and tells it once', async () => {
      const visited = await visit('/repairs', all, known);
      const { page, call, told, expectKept } = visited;
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      await page.goto(page.url());
      expect(await inForm(visited)).toEqual(['', '', '']);
      const again = await call({ day: 'Tuesday' });
      expect(again).toMatchObject(waiting);
      expect(await inForm(visited)).toEqual([NAME, PHONE, 'Tuesday']);
      expect(await told()).toEqual(['name: used', 'phone: used']);
      await expectKept(PHONE, again);
    });

    it('picks the option again', async () => {
      const garage = { choose: 'garage', variable: 'usualGarage', schema: text };
      const the = { ...journey(garage, steps.day, steps.book), start: '/garages' };
      const { page, call, value } = await visit('/garages', the, { usualGarage: 'harbour' });
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      await page.goto(page.url());
      expect(await value('garage')).toBe('');
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      expect(await value('garage')).toBe('2');
    });

    it('uses what the page knows now, and still sees the user change after that', async () => {
      const visited = await visit('/repairs', all, known);
      const { page, call, set } = visited;
      await call({ day: 'Tuesday' });
      await page.goto(page.url());
      await set({ customerName: 'Sam', phone: OTHER });
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      expect(await inForm(visited)).toEqual(['Sam', OTHER, 'Tuesday']);
      await set(known);
      expect((await call({ day: 'Tuesday' })).status).toBe('failed');
      expect((await inForm(visited)).slice(0, 2)).toEqual(['', '']);
    });

    it('leaves a field to the user where the form lost what they put over the variable', async () => {
      const visited = await visit('/repairs', all, known);
      const { page, call, type } = visited;
      await call({ day: 'Tuesday' });
      await type('phone', OTHER);
      await page.goto(page.url());
      expect((await call({ day: 'Tuesday' })).message).toContain('The user fills in "phone"');
      expect(await inForm(visited)).toEqual([NAME, '', 'Tuesday']);
      await type('phone', OTHER);
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      expect(await inForm(visited)).toEqual([NAME, OTHER, 'Tuesday']);
    });

    it('leaves what the user typed, and a field the page knows nothing for', async () => {
      const visited = await visit('/repairs', all, known);
      const { page, call, set, type } = visited;
      await call({ day: 'Tuesday' });
      await page.goto(page.url());
      await set({ phone: undefined });
      await type('name', 'M. Okonkwo');
      expect((await call({ day: 'Tuesday' })).message).toContain('The user fills in "phone"');
      await type('phone', '+1 555');
      expect(await call({ day: 'Tuesday' })).toMatchObject(waiting);
      expect(await inForm(visited)).toEqual(['M. Okonkwo', '+1 555', 'Tuesday']);
    });
  },
);

describe('when someone else signs in and the page never loads again', { timeout: 30_000 }, () => {
  const sam = { customerName: 'Sam Lindqvist', phone: OTHER };
  const nobody = { customerName: undefined, phone: undefined };
  const stopped = {
    status: 'failed',
    error: {
      kind: 'unexpected',
      message: expect.stringContaining('The user of this page changed') as string,
    },
  };
  const ends = async (events: (type: string) => Promise<SentEvent[]>) =>
    (await events('run_ended')).map(({ path }) => path);

  it('fills in nothing after a sign-out, with nothing to clear', async () => {
    const { set, call, value } = await visit('/repairs', all, known);
    await set(nobody);
    expect((await call({ day: 'Tuesday' })).message).toContain('The user fills in "name"');
    expect([await value('name'), await value('phone')]).toEqual(['', '']);
  });

  it('stops between two fields, takes back the first, and starts over for the next user', async () => {
    const slow = { ...known, phone: { after: 600, value: PHONE } };
    const { set, call, value, events, expectKept } = await visit('/repairs', all, slow);
    const first = call({ day: 'Tuesday' });
    await expect.poll(() => value('name')).toBe(NAME);
    // The first user's phone is on its way. It is asked for with the name, so both are the same user's.
    expect((await first).status).toBe('waiting_for_confirmation');
    await set(sam);
    const refused = await call({ day: 'Tuesday' });
    expect(refused).toMatchObject(stopped);
    expect([await value('name'), await value('phone')]).toEqual(['', '']);
    await expect.poll(() => ends(events)).toEqual(['abandoned']);
    await expectKept(PHONE, refused);

    expect((await call({ day: 'Tuesday' })).status).toBe('waiting_for_confirmation');
    expect([await value('name'), await value('phone')]).toEqual([sam.customerName, OTHER]);
  });

  it('never puts the details of two users in one form', async () => {
    const the = journey(steps.name, steps.day, steps.phone, steps.book);
    const { set, call, value } = await visit('/repairs', the, known);
    // The agent did not have the day, so the call ends with the name filled in.
    const half = await visit('/repairs', journey(steps.name, { ...orOther }, steps.book), {
      customerName: NAME,
    });
    expect((await half.call({})).status).toBe('rejected');
    expect(await half.value('name')).toBe(NAME);
    await half.set(sam);
    expect(await half.call({})).toMatchObject(stopped);
    expect([await half.value('name'), await half.value('phone')]).toEqual(['', '']);

    expect((await call({ day: 'Tuesday' })).status).toBe('waiting_for_confirmation');
    await set(nobody);
    expect(await call({ day: 'Tuesday' })).toMatchObject(stopped);
    expect(await value('name')).toBe('');
  });

  it('stops in the middle of a call too', async () => {
    const { page, set, call, value } = await visit(
      '/repairs',
      journey(steps.name, steps.day, steps.phone, steps.book),
      known,
    );
    await page.evaluate(() => {
      const phone = document.querySelector<HTMLInputElement>('[data-stephook=phone]')!;
      phone.disabled = true;
    });
    const answer = call({ day: 'Tuesday' });
    await expect.poll(() => value('day')).toBe('Tuesday');
    await set(sam);
    await page.evaluate(() => {
      document.querySelector<HTMLInputElement>('[data-stephook=phone]')!.disabled = false;
    });
    expect(await answer).toMatchObject(stopped);
    expect([await value('name'), await value('phone')]).toEqual(['', '']);
  });

  it('empties what the agent gave for the first user, and keeps what a person typed', async () => {
    const { set, call, value, type } = await visit('/repairs', all, known);
    await call({ day: 'Tuesday' });
    await set(sam);
    expect(await call({ day: 'Friday' })).toMatchObject(stopped);
    expect([await value('name'), await value('phone'), await value('day')]).toEqual(['', '', '']);

    expect((await call({ day: 'Friday' })).status).toBe('waiting_for_confirmation');
    await type('day', 'Monday, please');
    await set(known);
    expect(await call({ day: 'Friday' })).toMatchObject(stopped);
    expect(await value('phone')).toBe('');
    expect(await value('day')).toBe('Monday, please');
  });

  it('keeps what the user typed over it, and does not fill in the rest when it can not tell', async () => {
    const { set, call, value, type } = await visit('/repairs', all, known);
    await call({ day: 'Tuesday' });
    await type('name', 'Someone Else');
    await set(sam);
    expect(await call({ day: 'Tuesday' })).toMatchObject(stopped);
    expect([await value('name'), await value('phone')]).toEqual(['Someone Else', '']);

    const unsure = await visit('/repairs', all, { customerName: NAME });
    await unsure.call({ day: 'Tuesday' });
    await unsure.set({ customerName: { throws: true }, phone: OTHER });
    expect((await unsure.call({ day: 'Tuesday' })).message).toContain('The user fills in "phone"');
    expect(await unsure.value('phone')).toBe('');
  });

  it('says how the last run went, and not what the page said of it', async () => {
    const the = {
      ...journey(steps.name, steps.book, { read: 'booked', schema: text }),
    };
    const { page, set, call, events } = await visit('/repairs', the, known);
    expect((await call({})).status).toBe('waiting_for_confirmation');
    await page.getByText('Book repair').click();
    await expect.poll(() => ends(events)).toEqual(['completed']);
    await set(sam);
    const told = await call({});
    expect(told).toMatchObject({ status: 'completed', goal: 'met' });
    expect(told).not.toHaveProperty('results');
    // The same, less what it says to a call that started nothing.
    const { message, ...rest } = told;
    expect(message).toContain('This call did nothing');
    expect(await call({}, 'book_repair_status')).toEqual(rest);
  });

  it('says the same to the one who asks how it went, however often', async () => {
    const the = {
      ...journey(steps.name, steps.book, { read: 'booked', schema: text }),
    };
    const { page, set, call, events } = await visit('/repairs', the, known);
    await call({});
    await page.getByText('Book repair').click();
    await expect.poll(() => ends(events)).toEqual(['completed']);
    const check = () => call({}, 'book_repair_status');
    expect(await check()).toHaveProperty('results');
    expect(await check()).toHaveProperty('results');
    await set(sam);
    for (let i = 0; i < 2; i++) {
      const told = await check();
      expect(told).toMatchObject({ status: 'completed', goal: 'met' });
      expect(told).not.toHaveProperty('results');
    }
    // Nor when the first user is there again: it is out of the answer for good.
    await set(known);
    expect(await check()).not.toHaveProperty('results');
  });

  it('is told so when it asks how a run is going, and the page is left as it is', async () => {
    const { set, call, value } = await visit('/repairs', all, known);
    await call({ day: 'Tuesday' });
    await set(sam);
    expect(await call({}, 'book_repair_status')).toMatchObject(stopped);
    expect(await value('name')).toBe(NAME);
    expect(await call({ day: 'Tuesday' })).toMatchObject(stopped);
    expect(await value('name')).toBe('');
  });
});
