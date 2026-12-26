import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { JourneyData } from '@stephook/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exampleFor, valuesFor } from '../src/commands/try';
import { FakeStepHook, harness } from './fake';

const JOURNEY = {
  id: 'book-visit',
  intent: 'create.appointment',
  title: 'Book a visit',
  tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
  expose: ['url'],
  start: '/visit',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string', examples: ['Monday'] } },
    { confirm: 'send' },
    { waitFor: 'booked' },
  ],
};

const PAGE = `<!doctype html>
<script src="/sdk.js"></script>
<form data-stephook="visit-form">
  <input aria-label="Day" data-stephook="day" />
  <button type="button" data-stephook="send">Send</button>
</form>
<p hidden data-stephook="booked">Booked</p>
<script>
  document.querySelector('button').onclick = () => {
    if (document.querySelector('input').value === 'never') return console.error('No such day');
    document.querySelector('p').hidden = false;
  };
</script>`;

let server: Server;
let origin: string;
let page = PAGE;

beforeAll(async () => {
  const sdk = await readFile(join(import.meta.dirname, '../../sdk/dist/browser.global.js'));
  server = createServer((req, res) => {
    if (req.url === '/sdk.js') res.setHeader('content-type', 'text/javascript').end(sdk);
    else if (req.url === '/visit') res.setHeader('content-type', 'text/html').end(page);
    else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

async function project(journey: object = JOURNEY, options: { playwright?: boolean } = {}) {
  page = PAGE;
  const h = await harness(new FakeStepHook());
  await writeFile(join(h.cwd, 'index.html'), PAGE);
  if (options.playwright !== false) {
    await mkdir(join(h.cwd, 'node_modules/@playwright'), { recursive: true });
    await symlink(
      join(import.meta.dirname, '../node_modules/@playwright/test'),
      join(h.cwd, 'node_modules/@playwright/test'),
      'junction',
    );
  }
  h.type(JSON.stringify(journey));
  expect((await h.run('drafts', 'save', '-')).code).toBe(0);
  const attempt = async (...argv: string[]) => {
    const { code, out } = await h.run('try', ...argv, '--json');
    return { code, data: JSON.parse(out) };
  };
  return { h, attempt };
}

describe('stephook try', () => {
  it('runs a draft on the page with no account, and stops at the confirmation', async () => {
    const { h, attempt } = await project();
    const { code, data } = await attempt('--url', origin);
    expect(data).toEqual({
      ok: true,
      journey: 'book-visit',
      path: 'waiting_for_confirmation',
      stoppedAt: 'send',
      done: ['day'],
      values: { day: 'Monday' },
      link: `${origin}/visit#sh.journey=book-visit&sh.day=Monday`,
      next: expect.stringContaining('It stopped at the confirmation "send"'),
    });
    expect(code).toBe(0);
    // The address is remembered, and a person reads the steps.
    const shown = await h.run('try', 'book-visit', '--value', 'day=Friday');
    expect(shown.out).toContain('✔ Fills in day');
    expect(shown.out).toContain('sh.day=Friday');
    expect(shown.code).toBe(0);
  });

  it('goes on to the goal when it is told to confirm', async () => {
    const { attempt } = await project();
    const { data } = await attempt('--url', origin, '--confirm', 'accept');
    expect(data).toMatchObject({ ok: true, path: 'completed', goal: 'met' });
    expect(data.done).toEqual(['day', 'send', 'booked']);
  });

  it('says which step stopped it, which marker it needed and what the page said', async () => {
    const { attempt } = await project({
      ...JOURNEY,
      steps: [...JOURNEY.steps.slice(0, 2), { waitFor: 'booked', timeout: 500 }],
    });
    const { code, data } = await attempt(
      ...['--url', origin, '--confirm', 'accept', '--value', 'day=never'],
    );
    expect(code).toBe(1);
    expect(data).toMatchObject({ ok: false, stoppedAt: 'booked', pageErrors: ['No such day'] });
    expect(data.next).toContain('booked');
  });

  it('says so when the element for the end of the journey always shows', async () => {
    const { attempt } = await project();
    // As an app's message line often is: always there, and with no text yet, so it has no height.
    page = PAGE.replace('<p hidden', '<p').replace('>Booked</p>', '></p>');
    const { code, data } = await attempt('--url', origin);
    expect(code).toBe(0);
    expect(data.warning).toContain('data-stephook="booked" already showed');
    page = page.replaceAll('data-stephook=', 'data-stephook-key=');
    expect((await attempt('--url', origin)).data.warning).toContain('already showed');
  });

  it('gives a step inside a branch its example, and asks for one that has none', async () => {
    const size = (schema: object) => ({
      ...JOURNEY,
      steps: [
        JOURNEY.steps[0],
        {
          id: 'kind',
          branch: [
            { when: { marker: 'visit-form' }, steps: [{ fill: 'size', schema }] },
            // Never taken: its example must do no harm.
            { when: { marker: 'far' }, steps: [{ fill: 'far', schema: { type: 'integer' } }] },
          ],
        },
        ...JOURNEY.steps.slice(1),
      ],
    });
    const field = PAGE.replace(
      '<button',
      '<input aria-label="Size" data-stephook="size" /><input hidden data-stephook="far" /><button',
    );
    for (const [schema, expected] of [
      [
        { type: 'string', examples: ['205/55'] },
        { ok: true, values: { size: '205/55', far: 1 } },
      ],
      [{ type: 'string' }, { ok: false, next: expect.stringContaining('--value size=…') }],
    ] as const) {
      const { h, attempt } = await project(size(schema));
      await writeFile(join(h.cwd, 'index.html'), field);
      page = field;
      expect((await attempt('--url', origin)).data).toMatchObject(expected);
    }
  });

  it('says so when the SDK is too old to read the markers', async () => {
    const { h, attempt } = await project();
    const sdk = join(h.cwd, 'node_modules/@stephook/sdk');
    await mkdir(sdk, { recursive: true });
    await writeFile(join(sdk, 'package.json'), '{"version":"0.8.0"}');
    const { data } = await attempt('--url', origin);
    expect(data.error.code).toBe('sdk_too_old');
    expect(data.error.message).toContain('@stephook/sdk@latest');
    // The old names are what it reads.
    page = PAGE.replaceAll('data-stephook=', 'data-stephook-key=');
    await writeFile(join(h.cwd, 'index.html'), page);
    expect((await attempt('--url', origin)).data.ok).toBe(true);
  });

  it('looks for the markers in the source before it opens a browser', async () => {
    const { h, attempt } = await project();
    await writeFile(join(h.cwd, 'index.html'), PAGE.replace('"booked"', '"done"'));
    const { data } = await attempt('--url', origin);
    expect(data.error).toMatchObject({ code: 'markers_missing' });
    expect(data.error.message).toContain('data-stephook="booked"');
  });

  it('says when the page has no SDK, or can not be opened', async () => {
    const { attempt } = await project();
    page = PAGE.replace('<script src="/sdk.js"></script>', '');
    expect((await attempt('--url', origin)).data.error.code).toBe('sdk_missing');
    expect((await attempt('--url', `${origin}/nothing`)).data.error.code).toBe('page_unreachable');
    expect((await attempt('--url', 'http://localhost:1')).data.error.code).toBe('page_unreachable');
  }, 20_000);

  it('needs an address on this machine, Playwright, and a journey it knows', async () => {
    const { attempt } = await project(JOURNEY, { playwright: false });
    expect((await attempt()).data.error.code).toBe('url_needed');
    expect((await attempt('--url', 'https://shop.example')).data.error.code).toBe('not_local');
    // A machine that sets NODE_PATH may have a Playwright for every project.
    if (!process.env.NODE_PATH) {
      expect((await attempt('--url', origin)).data.error.code).toBe('playwright_missing');
    }
    expect((await attempt('other')).data.error.code).toBe('no_journey');
    expect((await attempt('--confirm', 'maybe')).code).toBe(2);
  });
});

describe('the values a try runs with', () => {
  const journey = (schema: Record<string, unknown>) =>
    ({ ...JOURNEY, steps: [{ fill: 'x', schema }] }) as unknown as JourneyData;

  it('come from the schema where it says enough', () => {
    expect(exampleFor({ type: 'string', enum: ['b', 'a'] })).toBe('b');
    expect(exampleFor({ type: 'integer', minimum: 18 })).toBe(18);
    expect(exampleFor({ type: 'string', format: 'date' })).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(exampleFor({ type: 'string' })).toBeUndefined();
    expect(exampleFor({ type: 'string', format: 'date', pattern: '^2' })).toBeUndefined();
  });

  it('are read as the type the schema names', () => {
    expect(valuesFor(journey({ type: 'integer' }), ['x=3'])).toEqual({ x: 3 });
    expect(valuesFor(journey({ type: 'boolean' }), ['x=false'])).toEqual({ x: false });
    expect(valuesFor(journey({ type: 'string' }), ['x=a=b'])).toEqual({ x: 'a=b' });
    expect(() => valuesFor(journey({ type: 'integer' }), ['x=many'])).toThrow('is a number');
    expect(() => valuesFor(journey({ type: 'string' }))).toThrow('Give a value for x');
    expect(() => valuesFor(journey({ type: 'string' }), ['y=1'])).toThrow('no value named "y"');
    expect(() => valuesFor(journey({ type: 'string' }), ['x'])).toThrow('name=value');
  });
});
