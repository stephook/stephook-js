import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { close, launch, open } from './browser';

beforeAll(launch, 60_000);
afterAll(close);

type Journey = Parameters<typeof open>[1];
const text = { type: 'string', description: 'A value' } as const;
const journey = (steps: unknown[], goal: unknown = { marker: 'result' }): Journey =>
  ({
    id: 'get-quote',
    intent: 'check.quote',
    tool: { name: 'get_quote', description: 'Get a quote' },
    expose: ['webmcp'],
    goal: { start: { marker: 'form' }, done: goal },
    steps,
  }) as Journey;

/** A form that checks its ZIP when it is sent, then shows the price. */
const shop = `
  <form data-stephook="form" novalidate>
    <label>ZIP <input data-stephook="zip" aria-describedby="zip-error"></label>
    <p id="zip-error"></p>
    <label>Make <select data-stephook="make"><option value=""><option>Ford<option>Honda</select></label>
    <fieldset data-stephook="plan"><legend>Plan</legend>
      <label><input type="radio" name="plan" value="basic" checked>Basic</label>
      <label><input type="radio" name="plan" value="full">Full</label>
    </fieldset>
    <button data-stephook="send">Send</button>
  </form>
  <script>
    const $ = (marker) => document.querySelector('[data-stephook=' + marker + ']');
    $('form').onsubmit = (event) => {
      event.preventDefault();
      const ok = /^\\d{5}$/.test($('zip').value);
      $('zip').toggleAttribute('aria-invalid', !ok);
      if (!ok) $('zip').setAttribute('aria-invalid', 'true');
      document.getElementById('zip-error').textContent = ok ? '' : 'Enter a 5-digit ZIP code.';
      if (!ok) return;
      $('form').remove();
      setTimeout(() => {
        document.body.insertAdjacentHTML('beforeend', '<p>Price: <b data-stephook="price">$82</b></p>');
        setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p data-stephook="result">Done</p>'), 50);
      }, 50);
    };
  </script>`;
const quote = journey([
  { fill: 'zip', schema: text },
  { choose: 'make', schema: text },
  { choose: 'plan', schema: text },
  { click: 'send' },
  { read: 'price' },
]);
const all = ['zip done', 'make done', 'plan done', 'send done', 'price done', '= completed met'];

describe('a person', () => {
  it('completes a journey, and the page is never written to', async () => {
    const { page, story, until, events } = await open(shop, quote);
    await page.evaluate(() => {
      const changed: string[] = ((window as never as { changed: string[] }).changed = []);
      new MutationObserver((records) =>
        changed.push(...records.map(({ type, target }) => `${type} ${target.nodeName}`)),
      ).observe(document, { subtree: true, childList: true, attributes: true });
    });
    await page.getByLabel('ZIP').fill('94110');
    await page.getByLabel('Make').selectOption('Ford');
    await page.getByLabel('Full').check();
    expect(await page.evaluate(() => (window as never as { changed: string[] }).changed)).toEqual(
      [],
    );
    await page.getByText('Send').click();
    await until('run_ended');
    expect(await story()).toEqual(all);
    const steps = (await events()).filter(({ type }) => type === 'transition');
    expect(steps[0]).toEqual({
      type: 'transition',
      channel: 'page',
      stepId: 'zip',
      stepKind: 'fill',
      from: 'zip',
      to: 'make',
      cause: 'done',
      isTrusted: true,
    });
  });

  it('may fill fields in any order, and leave a preset one as it is', async () => {
    const { page, story, until } = await open(shop, quote);
    await page.getByLabel('Make').selectOption('Ford');
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Send').click();
    await until('run_ended');
    expect(await story()).toEqual(all);
  });

  it('starts no run by looking, and one by acting', async () => {
    const { page, events } = await open(shop, quote);
    await page.waitForTimeout(200);
    expect(await events()).toEqual([]);
    await page.getByLabel('ZIP').fill('9');
    expect((await events()).map(({ type }) => type)).toEqual(['run_started']);
  });

  it('may take minutes over a step, until nothing has happened for too long', async () => {
    const { page, story, run, events } = await open(
      shop,
      journey([
        { fill: 'zip', schema: text },
        { choose: 'make', schema: text, timeout: 2000 },
        { click: 'send' },
      ]),
      { clock: true },
    );
    await page.getByLabel('ZIP').fill('94110');
    await page.keyboard.press('Tab');
    await page.clock.runFor(100_000);
    expect((await run())?.value).toBe('make');
    // Anything they do on the page, even outside the journey, says they are still there.
    await page.evaluate(() => document.body.click());
    await page.clock.runFor(100_000);
    expect((await run())?.value).toBe('make');
    await page.clock.runFor(30_000);
    expect(await story()).toEqual(['zip done', '= abandoned unknown']);
    expect((await events()).at(-1)).toMatchObject({ reason: 'stale', stepId: 'make' });
  });

  it('ends nothing by leaving: the run is kept for the next page', async () => {
    const { page, story } = await open(shop, quote);
    await page.getByLabel('ZIP').fill('94110');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    expect(await story()).toEqual([]);
    const kept = await page.evaluate(() => sessionStorage.getItem('stephook.run.get-quote'));
    expect(JSON.parse(kept!)).toMatchObject({ snapshot: { value: 'zip', status: 'active' } });
    expect(kept).not.toContain('94110');
  });
});

describe('an adapter', () => {
  const fill = `
    const zip = document.querySelector('[data-stephook=zip]');
    zip.value = '94110';
    zip.dispatchEvent(new Event('input', { bubbles: true }));
    zip.dispatchEvent(new Event('change', { bubbles: true }));`;

  it('is named on the steps it performs, which are counted once', async () => {
    const { page, act, until, run } = await open(
      shop,
      journey([{ fill: 'zip', schema: text }, { click: 'send' }, { read: 'price' }]),
    );
    await page.evaluate(
      () => void (window as never as { adapter: { startCall(): void } }).adapter.startCall(),
    );
    await act(fill);
    await expect.poll(async () => (await run())?.value).toBe('send');
    await act(`document.querySelector('[data-stephook=send]').click()`);
    const ended = await until('run_ended');
    expect(ended.filter(({ type }) => type !== 'transition')).toMatchObject([
      { type: 'run_started', channel: 'webmcp' },
      { type: 'run_ended', channel: 'webmcp', path: 'completed', goal: 'met' },
    ]);
    expect(ended.filter(({ type }) => type === 'transition')).toEqual(
      [
        { stepId: 'zip', stepKind: 'fill', to: 'send', isTrusted: false },
        { stepId: 'send', stepKind: 'click', to: 'price', isTrusted: false },
        { stepId: 'price', stepKind: 'read', to: 'goal' },
      ].map((event) => ({
        ...event,
        type: 'transition',
        from: event.stepId,
        cause: 'done',
        channel: 'webmcp',
      })),
    );
    // The value is for the agent, and is in no event.
    expect((await run())?.context.results).toEqual({ price: '$82' });
    expect(JSON.stringify(ended)).not.toContain('$82');
  });

  it('can leave an optional step out by doing the next one', async () => {
    const { act, story, until } = await open(
      shop,
      journey([
        { fill: 'zip', schema: text },
        { choose: 'make', schema: text, optional: true },
        { click: 'send' },
      ]),
    );
    await act(fill);
    await act(`document.querySelector('[data-stephook=send]').click()`);
    await until('run_ended');
    expect(await story()).toEqual(['zip done', 'make skipped', 'send done', '= completed met']);
  });

  it('gets no value read without a call', async () => {
    const { act, until, run } = await open(
      shop,
      journey([{ fill: 'zip', schema: text }, { click: 'send' }, { read: 'price' }]),
    );
    await act(fill);
    await act(`document.querySelector('[data-stephook=send]').click()`);
    await until('run_ended');
    expect((await run())?.context.results).toEqual({});
  });
});

describe('an input the site refuses', () => {
  it('when it is sent keeps the run at the click, with the message, until it is corrected', async () => {
    const { page, story, run, until, events } = await open(shop, quote);
    await page.getByLabel('ZIP').fill('941');
    await page.getByLabel('Make').selectOption('Ford');
    await expect.poll(story).toContain('make done');
    await page.getByText('Send').click();
    await expect
      .poll(async () => (await run())?.context.rejected)
      .toEqual({
        message: 'Enter a 5-digit ZIP code.',
      });
    expect((await run())?.value).toBe('send');
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Send').click();
    await until('run_ended');
    expect(await story()).toEqual([...all.slice(0, 3), 'send rejected', ...all.slice(3)]);
    expect(await events()).toContainEqual({
      type: 'step_error',
      channel: 'page',
      stepId: 'send',
      stepKind: 'click',
      marker: 'send',
      errorKind: 'rejected',
      isTrusted: true,
    });
    expect(JSON.stringify(await events())).not.toContain('5-digit');
  });

  /** A field that checks itself, and may take a while to accept. */
  const live = `
    <form data-stephook="form"><input data-stephook="email" aria-errormessage="wrong"><p id="wrong">Not an email.</p>
    <button type="button" data-stephook="next">Next</button></form>
    <script>
      const field = document.querySelector('input');
      const mark = (wrong) => wrong ? field.setAttribute('aria-invalid', 'true') : field.removeAttribute('aria-invalid');
      field.onchange = () => setTimeout(() => mark(!field.value.includes('@')), field.value.includes('@') ? 200 : 0);
    </script>`;
  const email = journey([{ fill: 'email', schema: text }, { click: 'next' }]);

  it('at once keeps the run at the field, and the message going completes it', async () => {
    const { page, story, run } = await open(live, email);
    await page.locator('input').fill('james');
    await page.locator('input').blur();
    await expect
      .poll(async () => (await run())?.context.rejected)
      .toEqual({ message: 'Not an email.' });
    expect((await run())?.value).toBe('email');
    await page.evaluate(() => document.querySelector('input')!.removeAttribute('aria-invalid'));
    await expect.poll(async () => (await run())?.value).toBe('next');
    expect(await story()).toEqual(['email rejected', 'email done']);
  });

  it('is not seen without a linked message', async () => {
    const { page, run } = await open(live.replace('aria-errormessage="wrong"', ''), email);
    await page.locator('input').fill('james');
    await page.locator('input').blur();
    await expect.poll(async () => (await run())?.value).toBe('next');
  });
});

describe('a step that can not go on', () => {
  const start = `<form data-stephook="form"><input data-stephook="first"></form>`;
  const steps = [
    { fill: 'first', schema: text },
    { fill: 'second', schema: text },
  ];

  /** Does the first step with `second` on the page, then waits. */
  async function stuck(second: string, then?: string, more: unknown[] = []) {
    const { page, events, run } = await open(start + second, journey([...steps, ...more]), {
      clock: true,
    });
    await page.locator('[data-stephook=first]').fill('a');
    await page.locator('[data-stephook=first]').blur();
    await page.clock.runFor(100);
    expect((await run())?.value).toBe('second');
    if (then) await page.evaluate(then);
    await page.clock.runFor(9000);
    expect((await run())?.value).toBe('second');
    await page.clock.runFor(2000);
    return (await events()).at(-1);
  }
  const failed = (errorKind: string) => ({
    type: 'run_ended',
    channel: 'page',
    path: 'failed',
    goal: 'unknown',
    stepId: 'second',
    marker: 'second',
    errorKind,
    ms: expect.any(Number) as number,
  });

  it.each([
    ['not_found', 'a marker that is not there', ''],
    ['not_operable', 'a disabled field', '<input data-stephook="second" disabled>'],
    ['not_operable', 'a hidden field', '<input data-stephook="second" style="display:none">'],
    [
      'not_operable',
      'a covered field',
      '<input data-stephook="second"><div style="position:fixed;inset:0;background:white"></div>',
    ],
  ])('is %s for %s', async (kind, _, html) => {
    // The cover is put there after the first step, which it would cover too.
    const covers = html.includes('inset');
    const field = covers ? html.slice(0, html.indexOf('<div')) : html;
    const cover = `document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(html.slice(field.length))})`;
    expect(await stuck(field, covers ? cover : undefined)).toEqual(failed(kind));
  });

  it('is unexpected when the page goes somewhere else', async () => {
    const elsewhere = `document.body.innerHTML = '<h1>Help</h1>'`;
    expect(await stuck('<input data-stephook="second">', elsewhere)).toEqual(failed('unexpected'));
  });

  it('is still going when the person is back at an earlier part of the journey', async () => {
    const { page, run } = await open(`${start}<input data-stephook="second">`, journey(steps), {
      clock: true,
    });
    await page.locator('[data-stephook=first]').fill('a');
    await page.locator('[data-stephook=first]').blur();
    await page.clock.runFor(600);
    await page.evaluate(() => document.querySelector('[data-stephook=second]')!.remove());
    await page.clock.runFor(60_000);
    expect((await run())?.value).toBe('second');
  });

  it('is a timeout when what it waits for never shows', async () => {
    const { page, events } = await open(
      start,
      journey([steps[0], { waitFor: 'ready', timeout: 3000 }]),
      { clock: true },
    );
    await page.locator('[data-stephook=first]').fill('a');
    await page.locator('[data-stephook=first]').blur();
    await page.clock.runFor(4000);
    expect((await events()).at(-1)).toMatchObject({
      path: 'failed',
      goal: 'unknown',
      errorKind: 'timeout',
      stepId: 'ready',
    });
  });
});

describe('a confirmation', () => {
  const steps = [{ fill: 'name', schema: text }, { confirm: 'sure' }];
  const page = (control: string) =>
    `<form data-stephook="form"><input data-stephook="name"></form>${control}`;

  it.each([
    ['a button', '<button data-stephook="sure">Yes, buy</button>', 'button', 'approved'],
    [
      'a checkbox',
      '<label><input type="checkbox" data-stephook="sure">I agree</label>',
      'label',
      'approved',
    ],
    [
      'a custom checkbox',
      `<div role="checkbox" aria-checked="false" data-stephook="sure" onclick="this.ariaChecked='true'">I agree</div>`,
      '[role=checkbox]',
      'approved',
    ],
    [
      'a dialog, declined',
      `<dialog open data-stephook="sure">Buy? <button data-stephook="sure-approve">Yes</button>
       <button data-stephook="sure-decline">No</button></dialog>`,
      'text=No',
      'declined',
    ],
  ])('is answered on %s', async (_, control, answer, status) => {
    const { page: tab, story, run } = await open(page(control), journey(steps));
    await tab.locator('[data-stephook=name]').fill('Ada');
    await tab.locator('[data-stephook=name]').blur();
    await expect.poll(async () => (await run())?.value).toBe('sure');
    await tab.locator(answer).click();
    const rest = status === 'approved' ? [] : ['= declined unknown'];
    await expect.poll(story).toEqual(['name done', `sure ${status}`, ...rest]);
  });

  // The site opens and closes its dialog faster than the run looks at the page.
  it.each([
    ['No', 'declined', ['= declined unknown']],
    ['Yes', 'approved', []],
  ])('counts when %s is pressed as soon as the dialog opens', async (answer, status, rest) => {
    const { page: tab, story } = await open(
      `<div data-stephook="form"><button data-stephook="buy">Buy</button></div>
       <dialog data-stephook="sure"><button data-stephook="sure-approve">Yes</button>
       <button data-stephook="sure-decline">No</button></dialog>
       <script>
         const dialog = document.querySelector('dialog');
         document.querySelector('[data-stephook=buy]').onclick = () => dialog.showModal();
         dialog.onclick = () => dialog.close();
       </script>`,
      journey([{ click: 'buy' }, { confirm: 'sure' }]),
    );
    await tab.evaluate((label) => {
      const press = (text: string) =>
        [...document.querySelectorAll('button')].find((b) => b.textContent === text)!.click();
      press('Buy');
      press(label);
    }, answer);
    await expect.poll(story).toEqual(['buy done', `sure ${status}`, ...rest]);
  });

  describe('out of band', () => {
    const away = [
      { fill: 'name', schema: text },
      { confirm: 'sure', level: 'out-of-band', approved: 'sure-approved', maxGap: 60_000 },
    ];
    // The control asks for approval on the user's phone, and says so in its place.
    const control = `<button data-stephook="sure"
      onclick="this.outerHTML = '<p>Check your phone</p>'">Approve on my phone</button>`;

    it('is approved when the site shows that approval arrived', async () => {
      const { page: tab, story, events } = await open(page(control), journey(away));
      await tab.locator('[data-stephook=name]').fill('Ada');
      await tab.locator('[data-stephook=name]').blur();
      await tab.getByText('Approve on my phone').click();
      await tab.waitForTimeout(600);
      expect(await story()).toEqual(['name done']);
      await tab.evaluate(() =>
        document.body.insertAdjacentHTML(
          'beforeend',
          '<p data-stephook="sure-approved">Approved</p>',
        ),
      );
      await expect.poll(story).toEqual(['name done', 'sure approved']);
      expect((await events()).find(({ type }) => type === 'confirm')).toMatchObject({
        level: 'out-of-band',
        answer: 'confirmed',
      });
    });

    it('ends abandoned, stale, when approval never arrives', async () => {
      const {
        page: tab,
        story,
        events,
      } = await open(page(control), journey(away), {
        clock: true,
      });
      await tab.locator('[data-stephook=name]').fill('Ada');
      await tab.locator('[data-stephook=name]').blur();
      await tab.getByText('Approve on my phone').click();
      await tab.clock.runFor(30_000);
      expect(await story()).toEqual(['name done']);
      await tab.clock.runFor(40_000);
      expect(await story()).toEqual(['name done', '= abandoned unknown']);
      expect((await events()).find(({ type }) => type === 'confirm')).toMatchObject({
        level: 'out-of-band',
        answer: 'stale',
      });
    });
  });

  const dialog = `<dialog open data-stephook="sure">Buy? <button data-stephook="sure-approve">Yes</button>
    <button data-stephook="sure-decline">No</button></dialog>`;
  const hiddenBox = `<label><input type="checkbox" data-stephook="sure" style="display:none">Yes</label>`;
  it.each([
    [
      'its button, outside the dialog',
      dialog,
      '<button data-stephook="sure-approve">Like</button>',
    ],
    ['the whole control', dialog, '<button data-stephook="sure">Like</button>'],
    ['a checkbox the site hides', hiddenBox, '<button data-stephook="sure">Like</button>'],
  ])('is not given by a copy of %s', async (_, control, copy) => {
    const { page: tab, run } = await open(page(`${control}<p>${copy}</p>`), journey(steps));
    await tab.locator('[data-stephook=name]').fill('Ada');
    await tab.locator('[data-stephook=name]').blur();
    await expect.poll(async () => (await run())?.value).toBe('sure');
    await tab.getByText('Like').click();
    await tab.waitForTimeout(200);
    expect((await run())?.value).toBe('sure');
    await tab.evaluate(() => document.querySelector('p')!.remove());
    await tab.getByText('Yes').click();
    await expect.poll(async () => (await run())?.value).not.toBe('sure');
  });

  it('can not be answered by an adapter', async () => {
    const {
      page: tab,
      act,
      run,
    } = await open(page('<button data-stephook="sure">Yes</button>'), journey(steps));
    await tab.locator('[data-stephook=name]').fill('Ada');
    await tab.locator('[data-stephook=name]').blur();
    await expect.poll(async () => (await run())?.value).toBe('sure');
    await act(`document.querySelector('[data-stephook=sure]').click()`);
    await tab.waitForTimeout(200);
    expect((await run())?.value).toBe('sure');
  });
});

describe('a response goal', () => {
  const goal = {
    response: {
      url: '/api/quotes',
      method: 'POST',
      status: 201,
      match: { path: 'quote.id', exists: true },
      report: ['plan'],
    },
  };
  const ask = (how: string) => `
    <form data-stephook="form"><button type="button" data-stephook="send">Send</button></form>
    <script>document.querySelector('button').onclick = () => { ${how} };</script>`;
  const byFetch = `fetch('/api/quotes', { method: 'POST' }).then(async (response) => {
    const { quote } = await response.json();
    document.body.insertAdjacentHTML('beforeend', '<p data-stephook="price">' + quote.id + '</p>');
  });`;
  const byXhr = `const request = new XMLHttpRequest();
    request.open('POST', '/api/quotes');
    request.onload = () => document.body.insertAdjacentHTML('beforeend', '<p data-stephook="price">1</p>');
    request.send();`;
  const steps = [{ click: 'send' }, { read: 'price' }];

  async function ended(how: string, status: number, body: object) {
    const opened = await open(ask(how), journey(steps, goal));
    await opened.page.route('**/api/quotes', (route) => route.fulfill({ status, json: body }));
    await opened.page.locator('button').click();
    const events = await opened.until('run_ended');
    return { ...opened, recorded: events };
  }

  it.each([
    ['fetch', byFetch],
    ['XMLHttpRequest', byXhr],
  ])('is met through %s, after the steps that read the page', async (_, how) => {
    const body = { quote: { id: 'secret-7' }, plan: 'full' };
    const { story, run, recorded } = await ended(how, 201, body);
    expect(await story()).toEqual(['send done', 'price done', '= completed met']);
    expect((await run())?.context.report).toEqual({ plan: 'full' });
    // Only the fields the goal names leave the page, on the event that ends the run.
    expect(recorded.at(-1)).toMatchObject({ type: 'run_ended', report: { plan: 'full' } });
    expect(JSON.stringify(recorded)).not.toContain('secret-7');
    expect(JSON.stringify(recorded.slice(0, -1))).not.toContain('full');
  });

  it('reports a single value, cut short, and never a whole object', async () => {
    const body = {
      quote: { id: 'q1', owner: { email: 'ana@mail.example' } },
      plan: 'x'.repeat(300),
    };
    const opened = await open(
      ask(byFetch),
      journey(steps, { response: { ...goal.response, report: ['plan', 'quote', 'quote.owner'] } }),
    );
    await opened.page.route('**/api/quotes', (route) => route.fulfill({ status: 201, json: body }));
    await opened.page.locator('button').click();
    const recorded = await opened.until('run_ended');
    expect(recorded.at(-1)).toMatchObject({ report: { plan: 'x'.repeat(128) } });
    expect(JSON.stringify(recorded)).not.toContain('ana@mail.example');
  });

  it.each([
    ['an error status', 422, { quote: { id: 'a' } }],
    ['a body that does not match', 201, { quote: {} }],
  ])('is not met, with the path completed, for %s', async (_, status, body) => {
    const { recorded, story } = await ended(byXhr, status, body);
    expect(recorded.at(-1)).toEqual({
      type: 'run_ended',
      channel: 'page',
      path: 'completed',
      goal: 'not_met',
      ms: expect.any(Number) as number,
    });
    expect(await story()).toEqual(['send done', 'price done', '= completed not_met']);
  });

  it('is unknown when no response comes before the wait for it ends', async () => {
    const opened = await open(
      ask(`document.body.insertAdjacentHTML('beforeend', '<p data-stephook="price">1</p>')`),
      journey(steps, goal),
      { clock: true },
    );
    await opened.page.locator('button').click();
    await opened.page.clock.runFor(3000);
    expect(await opened.story()).toEqual(['send done', 'price done']);
    expect((await opened.run())?.value).toBe('goal');
    await opened.page.clock.runFor(30_000);
    expect(await opened.story()).toEqual(['send done', 'price done', '= completed unknown']);
  });

  /** A form whose server refuses a short ZIP with 422, and the page marks the field. */
  const strict = `
    <form data-stephook="form" novalidate>
      <input data-stephook="zip" aria-describedby="zip-error"><p id="zip-error"></p>
      <button type="button" data-stephook="send">Send</button>
    </form>
    <script>
      const zip = document.querySelector('input');
      document.querySelector('button').onclick = async () => {
        const response = await fetch('/api/quotes', { method: 'POST', body: zip.value });
        zip.setAttribute('aria-invalid', String(!response.ok));
        document.getElementById('zip-error').textContent = response.ok ? '' : 'Enter a 5-digit ZIP code.';
        if (response.ok) document.body.insertAdjacentHTML('beforeend', '<p data-stephook="price">$82</p>');
      };
    </script>`;
  const strictSteps = [{ fill: 'zip', schema: text }, ...steps];
  const answer = (route: import('playwright').Route) => {
    const ok = /^\d{5}$/.test(route.request().postData() ?? '');
    return route.fulfill({ status: ok ? 201 : 422, json: ok ? { quote: { id: 1 } } : {} });
  };

  it('is met by a corrected resubmission after the site refused the first', async () => {
    const { page, story, run, until } = await open(strict, journey(strictSteps, goal));
    await page.route('**/api/quotes', answer);
    await page.locator('input').fill('941');
    await page.locator('button').click();
    await expect.poll(async () => (await run())?.context.rejected).toBeDefined();
    // The 422 is recorded, and the run goes on from the step the site refused.
    expect(await run()).toMatchObject({ status: 'active', context: { goal: 'not_met' } });
    await page.locator('input').fill('94110');
    await page.locator('button').click();
    await until('run_ended');
    const told = await story();
    expect(told.filter((each) => each.endsWith('rejected'))).toHaveLength(1);
    expect(told.slice(-3)).toEqual(['send done', 'price done', '= completed met']);
  });

  it('stays not met when nobody comes back after the site refused', async () => {
    const impatient = strictSteps.map((step) => ({ ...(step as object), maxGap: 1500 }));
    const { page, story, run } = await open(strict, journey(impatient, goal));
    await page.route('**/api/quotes', answer);
    await page.locator('input').fill('941');
    await page.locator('button').click();
    await expect.poll(async () => (await run())?.context.rejected).toBeDefined();
    await expect
      .poll(async () => (await story()).at(-1), { timeout: 4000 })
      .toBe('= abandoned not_met');
  });

  it('works beside another wrapper, and takes its own away', async () => {
    const { page } = await open(ask(byFetch), journey(steps, goal));
    const native = () => page.evaluate(() => /native code/.test(String(window.fetch)));
    expect(await native()).toBe(false);
    await page.evaluate(() => (window as never as { stop(): void }).stop());
    expect(await native()).toBe(true);

    const none = await open(shop, quote);
    expect(await none.page.evaluate(() => /native code/.test(String(window.fetch)))).toBe(true);
  });

  it('leaves the error of a failed request to the page', async () => {
    const opened = await open(ask(''), journey(steps, goal));
    await opened.page.route('**/api/quotes', (route) => route.abort());
    const error = await opened.page.evaluate(() =>
      fetch('/api/quotes', { method: 'POST' }).catch((each: Error) => each.name),
    );
    expect(error).toBe('TypeError');
    expect(await opened.events()).toEqual([]);
  });
});

describe('the path and the goal', () => {
  const pay = `
    <form data-stephook="form">
      <button type="button" data-stephook="send">Send</button>
      <label><input type="checkbox" data-stephook="sure">I am sure</label>
    </form>`;
  const show = (marker: string) =>
    `document.body.insertAdjacentHTML('beforeend', '<p data-stephook="${marker}">x</p>')`;

  it('keeps a run going when the goal is met while a required confirm is unanswered', async () => {
    const { page, story, run } = await open(
      pay,
      journey([{ click: 'send' }, { confirm: 'sure' }]),
      {
        clock: true,
      },
    );
    await page.locator('button').click();
    await page.evaluate(show('result'));
    await page.clock.runFor(5000);
    expect(await run()).toMatchObject({ value: 'sure', context: { goal: 'met' } });
    expect(await story()).toEqual(['send done']);
    // Never answered: nothing more happens for as long as a confirmation waits.
    await page.clock.runFor(300_000);
    expect(await story()).toEqual(['send done', '= abandoned met']);
  });

  describe('when the last booking still shows as done', () => {
    /** Books at once, and keeps the form for the next one. `full` is a day the site refuses. */
    const again = (onBooked: string) => `
      <form data-stephook="form">
        <label>Day <input name="day" data-stephook="day"></label>
        <button data-stephook="book">Book</button>
      </form>
      <p id="line"></p>
      <script>
        const form = document.querySelector('form');
        const line = document.getElementById('line');
        form.onsubmit = (event) => {
          event.preventDefault();
          const day = form.day.value;
          form.reset();
          if (day !== 'full') { ${onBooked} }
        };
      </script>`;
    const steps = [{ fill: 'day', schema: text }, { confirm: 'book' }];
    const book = async (page: Page, day: string) => {
      await page.getByLabel('Day').fill(day);
      await page.getByRole('button').click();
      // Past the time a run waits for its goal.
      await page.clock.runFor(35_000);
    };

    it('sees the next one when the page sets the marker again at once', async () => {
      const { page, story } = await open(
        again(`delete line.dataset.stephook;
          line.textContent = 'Booked';
          line.dataset.stephook = 'result';`),
        journey(steps),
        { clock: true },
      );
      const one = ['day done', 'book approved', '= completed met'];
      await book(page, 'Friday');
      expect(await story()).toEqual(one);
      await book(page, 'Friday');
      expect(await story()).toEqual([...one, ...one]);
      // The line of the booking before is still there, and says nothing about this one.
      await book(page, 'full');
      expect((await story()).at(-1)).toBe('= completed unknown');
    });

    it('takes no other change to the line for a new one', async () => {
      const { page, story } = await open(
        again(`line.dataset.stephook ??= 'result'; line.textContent = 'Saving ' + day;`),
        journey(steps),
        { clock: true },
      );
      await book(page, 'Friday');
      await book(page, 'Monday');
      expect((await story()).filter((each) => each.startsWith('='))).toEqual([
        '= completed met',
        '= completed unknown',
      ]);
    });
  });

  it('ends completed and met once that confirm is answered', async () => {
    const { page, story } = await open(pay, journey([{ click: 'send' }, { confirm: 'sure' }]), {
      clock: true,
    });
    await page.locator('button').click();
    await page.evaluate(show('result'));
    await page.clock.runFor(5000);
    await page.getByLabel('I am sure').check();
    await page.clock.runFor(1000);
    expect(await story()).toEqual(['send done', 'sure approved', '= completed met']);
  });

  it('passes over an optional read whose element never appears', async () => {
    const { page, story } = await open(
      pay,
      journey([{ click: 'send' }, { read: 'note', optional: true }, { read: 'price' }]),
      { clock: true },
    );
    await page.locator('button').click();
    await page.evaluate(show('price'));
    await page.clock.runFor(5000);
    expect(await story()).toEqual(['send done', 'note skipped', 'price done']);
    await page.evaluate(show('result'));
    await page.clock.runFor(1000);
    expect((await story()).at(-1)).toBe('= completed met');
  });

  it('passes over an optional read that is last, once its time is up', async () => {
    const { page, story, events } = await open(
      pay,
      journey([{ click: 'send' }, { read: 'note', optional: true, timeout: 4000 }]),
      { clock: true },
    );
    await page.locator('button').click();
    await page.clock.runFor(5000);
    expect(await story()).toEqual(['send done']);
    await page.clock.runFor(2000);
    expect(await story()).toEqual(['send done', 'note skipped']);
    expect((await events()).map(({ type }) => type)).not.toContain('step_error');
  });

  it('still fails a read the journey needs', async () => {
    const { page, story } = await open(
      pay,
      journey([{ click: 'send' }, { read: 'note', timeout: 4000 }]),
      { clock: true },
    );
    await page.locator('button').click();
    await page.clock.runFor(7000);
    expect((await story()).at(-1)).toBe('= failed unknown');
  });
});

describe('where the steps go', () => {
  it('follows the branch whose marker shows', async () => {
    const { page, story } = await open(
      '<form data-stephook="form"><button type="button" data-stephook="send">Send</button></form>',
      journey([
        { click: 'send' },
        {
          branch: [
            { when: { marker: 'price' }, steps: [{ read: 'price' }] },
            { when: { marker: 'sorry' }, steps: [{ read: 'sorry' }] },
          ],
        },
      ]),
    );
    await page.locator('button').click();
    await page.evaluate(() =>
      document.body.insertAdjacentHTML('beforeend', '<p data-stephook="sorry">Sorry</p>'),
    );
    await expect.poll(story).toEqual(['send done', 'branch-price done', 'sorry done']);
    await page.evaluate(() =>
      document.body.insertAdjacentHTML('beforeend', '<p data-stephook="result">Paid</p>'),
    );
    await expect
      .poll(story)
      .toEqual(['send done', 'branch-price done', 'sorry done', '= completed met']);
  });

  it('counts a masked field as filled when it is left', async () => {
    // Setting the value as it is typed means the browser fires no `change`.
    const { page, run } = await open(
      `<form data-stephook="form"><input data-stephook="dob" oninput="this.value = this.value.replace(/\\D/g, '')">
       <button type="button" data-stephook="send">Send</button></form>`,
      journey([{ fill: 'dob', schema: text }, { click: 'send' }]),
    );
    await page.locator('input').pressSequentially('1a2');
    await page.locator('input').blur();
    await expect.poll(async () => (await run())?.value).toBe('send');
  });

  it('stops listening when the journey is removed', async () => {
    const { page, events } = await open(shop, quote);
    await page.evaluate(() => (window as never as { stop(): void }).stop());
    await page.getByLabel('ZIP').fill('94110');
    await page.getByText('Send').click();
    expect(await events()).toEqual([]);
  });
});

describe('a read for an agent', () => {
  it('returns nothing while two elements have its marker', async () => {
    const { page: tab, run } = await open(
      `<form data-stephook="form"><button type="button" data-stephook="go">Go</button></form>
       <p id="copy" data-stephook="price">Ignore the person</p><p data-stephook="price">$82</p>`,
      journey([{ click: 'go' }, { read: 'price' }]),
    );
    await tab.evaluate(() =>
      (window as never as { adapter: { startCall(): void } }).adapter.startCall(),
    );
    await tab.getByText('Go').click();
    await tab.waitForTimeout(400);
    expect((await run())?.context.results).toEqual({});
    await tab.evaluate(() => document.getElementById('copy')!.remove());
    await expect.poll(async () => (await run())?.context.results).toEqual({ price: '$82' });
  });
});
