// @vitest-environment jsdom
import { defineJourney, type JourneyData } from '@stephook/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PERFORM, type Performs } from '../src/dev-hook';
import { createAdapter } from '../src/adapters/adapter';
import { createMachine, type JourneyEngine, type Run } from '../src/engine';
import type { SentEvent } from '../src/events';
import { createPerformer } from '../src/perform';
import type { Parts } from '../src/seams';
import { createStephook } from '../src/shell';
import { fakeConnection, pageObserver } from './adapters.fakes';
import { fakeBundle, file, killed, settle, register } from './fakes';

// jsdom lays nothing out, so everything on the page counts as shown.
Element.prototype.checkVisibility = () => true;

const journey = defineJourney({
  id: 'get-quote',
  intent: 'check.quote',
  title: 'Get a quote',
  tool: { name: 'get_quote', description: 'Get a car insurance quote' },
  expose: ['webmcp'],
  goal: { start: { marker: 'form' }, done: { marker: 'price' } },
  steps: [
    { fill: 'zip', schema: { type: 'string', pattern: '^\\d{5}$', description: 'ZIP code' } },
    { fill: 'dob', schema: { type: 'string', format: 'date', description: 'Date of birth' } },
    { choose: 'cover', schema: { type: 'string', title: 'Cover' } },
    { choose: 'history-claims', schema: { type: 'string', enum: ['none', 'some'] } },
    { fill: 'roadside', schema: { type: 'boolean' }, optional: true },
    { click: 'next' },
    { read: 'price', schema: { type: 'number', description: 'Dollars a month' } },
  ],
});

const page = `
  <form data-stephook="form">
    <input data-stephook="zip" maxlength="5">
    <input data-stephook="dob" type="date" aria-errormessage="dob-error">
    <p id="dob-error"></p>
    <select data-stephook="cover">
      <option value="">Choose one</option>
      <option value="std">Standard</option>
      <option value="full">Full cover</option>
    </select>
    <fieldset data-stephook="history-claims">
      <label><input type="radio" name="claims" value="none">None</label>
      <label><input type="radio" name="claims" value="some">Some</label>
    </fieldset>
    <input data-stephook="roadside" type="checkbox">
    <button data-stephook="next">Next</button>
  </form>`;

const args = { zip: '94103', dob: '1990-04-12', cover: 'std', 'history-claims': 'none' };

const element = <T extends HTMLElement = HTMLInputElement>(marker: string) =>
  document.querySelector<T>(`[data-stephook="${marker}"]`)!;

/** The site: it refuses a date of birth in the future, and shows a price once the form is right. */
function openSite(meetGoal: () => void) {
  document.body.innerHTML = page;
  element('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const dob = element('dob');
    const isFuture = dob.value > '2020';
    dob.setAttribute('aria-invalid', String(isFuture));
    document.getElementById('dob-error')!.textContent = isFuture ? 'Enter a past date.' : '';
    if (isFuture) return;
    document.body.innerHTML = '<output data-stephook="price">89</output>';
    setTimeout(meetGoal, 40);
  });
}

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
});

async function setup(
  the: JourneyData = journey,
  { saved, observed = true }: { saved?: ReturnType<typeof file>; observed?: boolean } = {},
) {
  const { connection, tools, call } = fakeConnection();
  const { observer, log, meetGoal } = pageObserver();
  const { client, publish } = fakeBundle(saved);
  const runs: Run[] = [];
  const engine: JourneyEngine = {
    createMachine(...given) {
      const run = createMachine(...given);
      runs.push(run);
      return run;
    },
  };
  const adapter = createAdapter('webmcp', connection);
  const performer = createPerformer({ ready: 300, react: 300, start: 100 });
  const parts: Parts = {
    engine,
    ...(observed && { observer }),
    adapters: { webmcp: () => Promise.resolve(adapter) },
    performer: () => Promise.resolve(performer),
    createBundle: () => client,
  };
  openSite(meetGoal);
  const stephook = createStephook(parts);
  const events: SentEvent[] = [];
  stephook.on('event', (event) => events.push(event as never));
  stephook.init({ siteKey: 'sk_test' });
  const remove = register(stephook, the);
  stops.push(remove);
  await settle();
  return { tools, call, log, events, runs, publish, remove, meetGoal, stephook };
}

describe('the tool', () => {
  it('has a name, and describes itself and every argument and result', async () => {
    const { tools, events } = await setup();
    const { tool } = tools.get('get_quote')!;
    expect(tool).toMatchObject({
      title: 'Get a quote',
      description: 'Get a car insurance quote',
      consequential: false,
      inputSchema: {
        type: 'object',
        required: ['zip', 'dob', 'cover', 'history-claims'],
        properties: {
          zip: { description: 'ZIP code' },
          cover: { title: 'Cover', description: 'Cover' },
          'history-claims': { description: 'history claims', enum: ['none', 'some'] },
        },
      },
      outputSchema: {
        properties: {
          results: { properties: { price: { type: 'number', description: 'Dollars a month' } } },
        },
      },
    });
    expect(events).toMatchObject([{ type: 'connection', ok: true, toolName: 'get_quote' }]);
  });

  it('is offered again, with no second tool, when settings change its description', async () => {
    const { tools, publish, events } = await setup();
    publish(file({ 'get-quote': { tool: { description: 'Price your car' } } }));
    await settle();
    expect([...tools.keys()]).toEqual(['get_quote']);
    expect(tools.get('get_quote')!.tool.description).toBe('Price your car');
    publish(file({ 'get-quote': { tool: { description: 'Price your car' } } }));
    await settle();
    expect(events.filter(({ type }) => type === 'connection')).toHaveLength(2);
  });

  it('goes when the journey is turned off or removed', async () => {
    const { tools, publish, remove } = await setup();
    publish(file({ 'get-quote': { enabled: false } }));
    expect(tools.size).toBe(0);
    publish(file());
    await settle();
    expect(tools.size).toBe(1);
    remove();
    expect(tools.size).toBe(0);
  });

  it('says why it could not be offered', async () => {
    const { connection } = fakeConnection();
    const refusing = {
      ...connection,
      register: async () => ({ ok: false as const, reason: 'insecure_context' as const }),
    };
    const events: unknown[] = [];
    createAdapter('webmcp', refusing).attach(journey as never, {
      confirmRequired: () => ({ value: true, source: 'default' }),
      emit: (event) => events.push(event),
      subscribe: () => () => {},
      run: () => undefined,
      keep: () => ({ channel: 'page', settings: null, confirm: {} }),
      toolName: 'get_quote',
      toolDescription: () => 'Get a quote',
      perform: async () => ({ status: 'not_run' }),
      check: async () => ({ status: 'not_run' }),
    });
    await settle();
    expect(events).toMatchObject([{ type: 'connection', ok: false, reason: 'insecure_context' }]);
  });
});

describe('a call', () => {
  it('performs each step on the page and returns what it read', async () => {
    const { call, log, events, runs } = await setup();
    const result = await call('get_quote', args);
    expect(result).toEqual({
      status: 'completed',
      goal: 'met',
      results: { price: 89 },
      report: { plan: 'standard' },
    });
    expect(log).toEqual([
      'webmcp change zip',
      'webmcp change dob',
      'webmcp change cover',
      'webmcp change history-claims',
      'webmcp click next',
    ]);
    expect(runs).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: 'tool_call', status: 'completed', goal: 'met' });
  });

  it("returns the site's message for a refused value, and completes when called with a better one", async () => {
    const { call, runs, log, events } = await setup();
    const refused = await call('get_quote', { ...args, dob: '2031-01-01' });
    expect(refused).toMatchObject({
      status: 'rejected',
      error: { kind: 'rejected', step: 'next', argument: 'dob', message: 'Enter a past date.' },
    });
    expect(JSON.stringify(events)).not.toContain('Enter a past date.');
    expect(await call('get_quote', args)).toMatchObject({ status: 'completed', goal: 'met' });
    expect(runs).toHaveLength(1);
    // The second call touched only what it had to.
    expect(log.slice(5)).toEqual(['webmcp click next']);
  });

  it('checks the arguments before it touches the page', async () => {
    const { call, log } = await setup();
    const kinds = [
      { ...args, zip: 'abc' },
      { ...args, zip: undefined },
      { ...args, colour: 'red' },
      { ...args, 'history-claims': 'lots' },
      { ...args, roadside: 'perhaps' },
      undefined,
    ];
    for (const input of kinds) {
      expect(await call('get_quote', input)).toMatchObject({
        status: 'not_run',
        error: { kind: 'invalid_arguments' },
      });
    }
    expect(log).toEqual([]);
  });

  it('says what the page offers when a value is not among it', async () => {
    const { call } = await setup();
    expect(await call('get_quote', { ...args, cover: 'gold' })).toMatchObject({
      status: 'rejected',
      error: {
        argument: 'cover',
        message: 'The page doesn\'t offer "gold". It offers: std, full.',
      },
    });
    expect(await call('get_quote', { ...args, cover: 'full cover' })).toMatchObject({
      status: 'completed',
      goal: 'met',
    });
  });

  it('waits for an element the page is still getting ready', async () => {
    const { call } = await setup();
    element('cover').toggleAttribute('disabled', true);
    setTimeout(() => element('cover').toggleAttribute('disabled', false), 100);
    expect(await call('get_quote', args)).toMatchObject({ status: 'completed', goal: 'met' });
  });

  it.each([
    ['not_operable', 'is disabled', () => element('cover').toggleAttribute('disabled', true)],
    ['not_found', 'No element on the page has data-stephook=', () => element('cover').remove()],
  ])('ends with %s when an element stays out of reach', async (kind, why, spoil) => {
    const { call } = await setup();
    spoil();
    const { status, error } = await call('get_quote', args);
    expect(status).toBe('failed');
    expect(error).toMatchObject({ kind, step: 'cover' });
    expect(error!.message).toContain(why);
  });

  it('uses neither of two elements with the same marker', async () => {
    const { call, log } = await setup();
    document.body.insertAdjacentHTML('afterbegin', '<p><input data-stephook="zip" id="copy"></p>');
    const { status, error } = await call('get_quote', args);
    expect(status).toBe('failed');
    expect(error).toMatchObject({ kind: 'not_operable', step: 'zip' });
    expect(error!.message).toContain('2 elements on the page have data-stephook=');
    expect(log).toEqual([]);
    expect(
      [...document.querySelectorAll<HTMLInputElement>('[data-stephook=zip]')].map((e) => e.value),
    ).toEqual(['', '']);
  });

  it('takes a marker on a wrapper and on its field as one', async () => {
    const { call } = await setup();
    const zip = element('zip');
    const wrapper = document.createElement('label');
    zip.replaceWith(wrapper);
    wrapper.append(zip);
    const button = element('next');
    button.innerHTML = '<span data-stephook="next">Next</span>';
    expect(await call('get_quote', args)).toMatchObject({ status: 'completed', goal: 'met' });
  });

  it('runs one at a time, and stops when the agent cancels or the journey is turned off', async () => {
    const { call, publish } = await setup();
    element('cover').toggleAttribute('disabled', true);
    const agent = new AbortController();
    const first = call('get_quote', args, agent.signal);
    expect(await call('get_quote', args)).toMatchObject({ error: { kind: 'busy' } });
    agent.abort();
    expect(await first).toMatchObject({ status: 'not_run', error: { kind: 'cancelled' } });
    const second = call('get_quote', args);
    publish(file({}, killed));
    expect(await second).toMatchObject({ error: { kind: 'turned_off' } });
  });

  it('says so on a page where the journey does not start', async () => {
    const { call } = await setup();
    document.body.innerHTML = '<h1>About us</h1>';
    expect(await call('get_quote', args)).toMatchObject({ error: { kind: 'not_started' } });
  });

  it('goes on from where a person got to, and refuses to change a page that is gone', async () => {
    const { call, log } = await setup();
    const zip = element('zip');
    zip.value = '10001';
    zip.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    zip.remove();
    expect(await call('get_quote', args)).toMatchObject({
      status: 'not_run',
      error: { kind: 'invalid_arguments', argument: 'zip' },
    });
    expect(await call('get_quote', { ...args, zip: undefined })).toMatchObject({
      status: 'completed',
      goal: 'met',
    });
    expect(log[0]).toBe('someone change zip');
    expect(log[1]).toBe('webmcp change dob');
  });

  it('never writes the run: without an observer nothing moves', async () => {
    const { call, runs } = await setup(journey, { observed: false });
    expect(await call('get_quote', args)).toMatchObject({
      status: 'failed',
      error: { kind: 'unexpected', step: 'zip' },
    });
    expect(runs).toHaveLength(0);
  });
});

describe('the user', () => {
  // The second confirmation stands for the site's own Pay button.
  const buying = defineJourney({
    ...journey,
    steps: [
      { fill: 'zip', schema: { type: 'string', description: 'ZIP code' } },
      { confirm: 'roadside' },
      { confirm: 'next', id: 'pay' },
    ],
  });

  it('confirms on the page: the tool stops there and never touches the control', async () => {
    const { call, tools, runs } = await setup(buying);
    expect(tools.get('get_quote')!.tool.consequential).toBe(true);
    const asked = await call('get_quote', { zip: '94103' });
    expect(asked.status).toBe('waiting_for_confirmation');
    expect(asked.message).toContain('at "roadside"');
    expect(element('roadside').checked).toBe(false);
    expect(await call('get_quote', { zip: '94103' })).toMatchObject({
      status: 'waiting_for_confirmation',
    });
    runs[0]!.send({ type: 'approve', step: 'roadside' });
    const paying = await call('get_quote', { zip: '94103' });
    expect(paying.status).toBe('waiting_for_confirmation');
    expect(paying.message).toContain('at "pay"');
  });

  it('is not asked when settings turn the confirmation off', async () => {
    const saved = file({ 'get-quote': { confirm: { roadside: { required: false } } } });
    const { call, tools } = await setup(buying, { saved });
    // The site's Pay button still asks.
    expect(tools.get('get_quote')!.tool.consequential).toBe(true);
    expect(await call('get_quote', { zip: '94103' })).toMatchObject({
      status: 'waiting_for_confirmation',
      message: expect.stringContaining('at "pay"'),
    });
    expect(element('roadside').checked).toBe(false);
  });
});

describe('perform, by id', () => {
  it('does the same steps for a journey that no adapter offers, and tags its actions bot', async () => {
    const { stephook, tools, log } = await setup(defineJourney({ ...journey, expose: [] }));
    expect(tools.size).toBe(0);
    expect(await (stephook as never as Performs)[PERFORM]!('get-quote', args)).toEqual({
      status: 'completed',
      goal: 'met',
      results: { price: 89 },
      report: { plan: 'standard' },
    });
    expect(log[0]).toBe('bot change zip');
  });

  it('tags a test as a test, and anything else as bot', async () => {
    const { stephook, log } = await setup();
    await (stephook as never as Performs)[PERFORM]!('get-quote', args, { channel: 'test' });
    expect(log[0]).toBe('test change zip');
    openSite(() => {});
    log.length = 0;
    void (stephook as never as Performs)[PERFORM]!('get-quote', args, {
      channel: 'webmcp' as never,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(log[0]).toBe('bot change zip');
  });

  it('says why when the journey is turned off, was removed, or init was never called', async () => {
    const { stephook, publish, remove } = await setup();
    publish(file({}, killed));
    expect(await (stephook as never as Performs)[PERFORM]!('get-quote', args)).toMatchObject({
      status: 'not_run',
      error: { kind: 'turned_off' },
    });
    remove();
    expect(await (stephook as never as Performs)[PERFORM]!('get-quote', args)).toMatchObject({
      status: 'not_run',
      error: { kind: 'not_registered' },
    });
    expect(element('zip').value).toBe('');

    const idle = createStephook({
      engine: { createMachine },
      adapters: {},
      createBundle: () => fakeBundle().client,
    });
    register(idle, journey);
    expect(await (idle as never as Performs)[PERFORM]!('get-quote', args)).toMatchObject({
      error: { kind: 'not_registered', message: expect.stringContaining('init') },
    });
  });

  it('answers for a build that can not perform, and reports it', async () => {
    const events: SentEvent[] = [];
    const bare = createStephook({
      engine: { createMachine },
      adapters: {},
      createBundle: () => fakeBundle().client,
    });
    bare.on('sdk_error', (event) => events.push(event as never));
    bare.init({ journeys: [journey] });
    expect(await (bare as never as Performs)[PERFORM]!('get-quote', args)).toMatchObject({
      status: 'failed',
      error: { kind: 'unexpected' },
    });
    expect(events).toMatchObject([{ during: 'bot.perform' }]);
  });
});
