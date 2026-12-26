/** Markers in a real browser: the observer uses an element only if it is the one the step names. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { close, launch, open } from './browser';

beforeAll(launch, 60_000);
afterAll(close);

type Journey = Parameters<typeof open>[1];
const text = { type: 'string', description: 'A value' } as const;
const journey = (steps: unknown[]): Journey =>
  ({
    id: 'book',
    intent: 'check.quote',
    // The test reads the run as an adapter would.
    tool: { name: 'book', description: 'Book' },
    expose: ['webmcp'],
    goal: { start: { marker: 'form' }, done: { marker: 'result' } },
    steps: [{ click: 'begin' }, ...steps],
  }) as Journey;

const body = (html: string) => `
  <form data-stephook="form" onsubmit="return false">
    <button type="button" data-stephook="begin" onclick="this.remove()">Begin</button>
    ${html}
  </form>`;

/** Starts a run, which is then at the step under test, and lets the page settle. */
async function begin(html: string, step: unknown) {
  const opened = await open(body(html), journey([step]), { clock: true });
  await opened.page.getByText('Begin').click();
  await opened.page.clock.runFor(2500);
  return opened;
}

/** The marker error and the end of a run that was left alone at the step. */
async function left(html: string, step: unknown) {
  const { page, events, run } = await begin(html, step);
  expect((await run())?.value).toBe('k');
  await page.clock.runFor(12_000);
  const all = await events();
  return [all.find(({ type }) => type === 'step_error'), all.at(-1)];
}

const failed = (errorKind: string) => ({
  type: 'run_ended',
  channel: 'page',
  path: 'failed',
  goal: 'unknown',
  stepId: 'k',
  marker: 'k',
  errorKind,
  ms: expect.any(Number) as number,
});

describe('a step whose element is of the wrong kind', () => {
  it.each([
    ['fill', { fill: 'k', schema: text }, '<div data-stephook="k"><input></div>', '<div>'],
    ['choose', { choose: 'k', schema: text }, '<input data-stephook="k">', '<input>'],
    ['click', { click: 'k' }, '<div data-stephook="k">Go</div>', '<div>'],
    ['confirm', { confirm: 'k' }, '<p data-stephook="k">Sure?</p>', '<p>'],
  ])('fails a %s, and says what was found', async (stepKind, step, html, found) => {
    expect(await left(html, step)).toEqual([
      {
        type: 'step_error',
        channel: 'page',
        stepId: 'k',
        stepKind,
        errorKind: 'not_operable',
        marker: 'k',
        problem: 'wrong_kind',
        found,
      },
      failed('not_operable'),
    ]);
  });
});

describe('a step whose element is of the right kind', () => {
  it.each([
    ['fill', { fill: 'k', schema: text }, '<input data-stephook="k">'],
    ['fill', { fill: 'k', schema: text }, '<div contenteditable="true" data-stephook="k">x</div>'],
    ['choose', { choose: 'k', schema: text }, '<select data-stephook="k"><option>a</select>'],
    ['click', { click: 'k' }, '<button type="button" data-stephook="k">Go</button>'],
    ['confirm', { confirm: 'k' }, '<input type="checkbox" data-stephook="k">'],
  ])('lets a %s wait for the person', async (_, step, html) => {
    const { page, events, run } = await begin(html, step);
    await page.clock.runFor(12_000);
    expect((await run())?.value).toBe('k');
    expect((await events()).map(({ type }) => type)).not.toContain('step_error');
  });

  it.each([
    ['read', { read: 'k' }],
    ['waitFor', { waitFor: 'k' }],
  ])('lets a %s use any element', async (_, step) => {
    const { story } = await begin('<p data-stephook="k">$82</p>', step);
    expect(await story()).toEqual(['begin done', 'k done']);
  });
});

describe('a key that is not on the page', () => {
  it('fails the step as not found, and names the key', async () => {
    expect(await left('', { click: 'k' })).toEqual([
      {
        type: 'step_error',
        channel: 'page',
        stepId: 'k',
        stepKind: 'click',
        errorKind: 'not_found',
        marker: 'k',
        problem: 'missing',
        found: 'no element',
      },
      failed('not_found'),
    ]);
  });

  it('names the value too, when the key is there with other values', async () => {
    const rows = '<button type="button" data-stephook="row" data-stephook-id="a">A</button>';
    const [error, end] = await left(rows, { id: 'k', click: { key: 'row', value: 'b' } });
    expect(error).toMatchObject({ marker: 'row', value: 'b', problem: 'missing' });
    expect(end).toMatchObject({ path: 'failed', errorKind: 'not_found', marker: 'row' });
  });
});

describe('a key that repeats', () => {
  const rows = ['haircut', 'shave', 'colour']
    .map(
      (value) =>
        `<button type="button" data-stephook="row" data-stephook-id="${value}" onclick="this.remove()">${value}</button>`,
    )
    .join('');

  it('is narrowed by value: only that element does the step', async () => {
    const step = { id: 'k', click: { key: 'row', value: 'shave' } };
    const { page, story, run } = await begin(rows, step);
    await page.getByText('haircut').click();
    await page.clock.runFor(2500);
    expect((await run())?.value).toBe('k');
    await page.getByText('shave').click();
    await page.clock.runFor(2500);
    expect(await story()).toEqual(['begin done', 'k done']);
  });

  it('fails a step that needs one element and gives no value', async () => {
    const [error, end] = await left(rows, { id: 'k', click: 'row' });
    expect(error).toEqual({
      type: 'step_error',
      channel: 'page',
      stepId: 'k',
      stepKind: 'click',
      errorKind: 'not_operable',
      marker: 'row',
      problem: 'repeated',
      found: '3 elements',
    });
    expect(end).toMatchObject({ path: 'failed', errorKind: 'not_operable' });
  });

  it('is one field when radio buttons share it', async () => {
    const radios = ['basic', 'full']
      .map(
        (value) =>
          `<label><input type="radio" name="plan" value="${value}" data-stephook="k">${value}</label>`,
      )
      .join('');
    const { page, story, events } = await begin(radios, { choose: 'k', schema: text });
    await page.getByLabel('full').check();
    await page.clock.runFor(2500);
    expect(await story()).toEqual(['begin done', 'k done']);
    expect((await events()).map(({ type }) => type)).not.toContain('step_error');
  });
});

describe('a page with the old attribute names', () => {
  it('runs a step as before, and beside the new ones', async () => {
    const show = `this.insertAdjacentHTML('afterend', '<p data-stephook-key=result>Done</p>')`;
    const rows = `<button type="button" data-stephook-key="row" data-stephook-value="a" onclick="${show}">A</button>
      <button type="button" data-stephook="row" data-stephook-id="b">B</button>`;
    const { page, story } = await begin(rows, { id: 'k', click: { key: 'row', value: 'a' } });
    await page.getByText('B', { exact: true }).click();
    await page.clock.runFor(100);
    expect(await story()).not.toContain('k done');
    await page.getByText('A', { exact: true }).click();
    await page.clock.runFor(100);
    expect(await story()).toContain('k done');
  });
});
