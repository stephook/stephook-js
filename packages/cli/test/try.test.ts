import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { JourneyData } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import { exampleFor, valuesFor } from '../src/commands/try';
import { app, JOURNEY, PAGE, project } from './app';

describe('stephook try', () => {
  it('runs a draft on the page with no account, and stops at the confirmation', async () => {
    const { h, attempt } = await project();
    const { code, data } = await attempt('--url', app.origin);
    expect(data).toEqual({
      ok: true,
      journey: 'book-visit',
      path: 'waiting_for_confirmation',
      stoppedAt: 'send',
      done: ['day'],
      values: { day: 'Monday' },
      next: expect.stringContaining('It stopped at the confirmation "send"'),
    });
    expect(code).toBe(0);
    // The address is remembered, and a person reads the steps.
    const shown = await h.run('try', 'book-visit', '--value', 'day=Friday');
    expect(shown.out).toContain('✔ Fills in day');
    expect(shown.code).toBe(0);
  });

  it('opens the start page inside the hash on a site that routes with #', async () => {
    const { h, attempt } = await project();
    await writeFile(join(h.cwd, 'router.js'), 'createRouter({ history: createWebHashHistory() })');
    const { data } = await attempt('--url', app.origin);
    expect(data).toMatchObject({ ok: true, path: 'waiting_for_confirmation' });
    expect((await h.run('look', '/visit')).out).toContain(`On ${app.origin}/#/visit now`);
  });

  it('goes on to the goal when it is told to confirm', async () => {
    const { attempt } = await project();
    const { data } = await attempt('--url', app.origin, '--confirm', 'accept');
    expect(data).toMatchObject({ ok: true, path: 'completed', goal: 'met' });
    expect(data.done).toEqual(['day', 'send', 'booked']);
  });

  it('says which step stopped it, which marker it needed and what the page said', async () => {
    const { attempt } = await project({
      ...JOURNEY,
      steps: [...JOURNEY.steps.slice(0, 2), { waitFor: 'booked', timeout: 500 }],
    });
    const { code, data } = await attempt(
      ...['--url', app.origin, '--confirm', 'accept', '--value', 'day=never'],
    );
    expect(code).toBe(1);
    expect(data).toMatchObject({ ok: false, stoppedAt: 'booked', pageErrors: ['No such day'] });
    expect(data.next).toContain('booked');
  });

  it('says so when the element for the end of the journey always shows', async () => {
    const { attempt } = await project();
    // As an app's message line often is: always there, and with no text yet, so it has no height.
    app.page = PAGE.replace('<p hidden', '<p').replace('>Booked</p>', '></p>');
    const { code, data } = await attempt('--url', app.origin);
    expect(code).toBe(0);
    expect(data.warning).toContain('data-stephook="booked" already showed');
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
      app.page = field;
      expect((await attempt('--url', app.origin)).data).toMatchObject(expected);
    }
  });

  it('says so when the SDK is too old to read the markers', async () => {
    const { h, attempt } = await project();
    const sdk = join(h.cwd, 'node_modules/@stephook/sdk');
    await mkdir(sdk, { recursive: true });
    await writeFile(join(sdk, 'package.json'), '{"version":"0.8.0"}');
    const { data } = await attempt('--url', app.origin);
    expect(data.error.code).toBe('sdk_too_old');
    expect(data.error.message).toContain('@stephook/sdk@latest');
  });

  it('says what was on the page when a step finds no element to use', async () => {
    const short = (step: object) => ({
      ...JOURNEY,
      steps: [JOURNEY.steps[0], { ...step, timeout: 300 }, ...JOURNEY.steps.slice(1)],
    });
    const { h, attempt } = await project(short({ click: 'pick' }));
    const at = async (button: string) => {
      // The source has the key, so only the page itself can say what is wrong.
      await writeFile(join(h.cwd, 'index.html'), `${PAGE}<i data-stephook="pick"></i>`);
      app.page = PAGE.replace('<button', `${button}<button`);
      const { code, data } = await attempt('--url', `${app.origin}/visit?email=ada@example.com`);
      expect(code).toBe(1);
      expect(data).toMatchObject({
        ok: false,
        stoppedAt: 'pick',
        page: { address: `${app.origin}/visit` },
      });
      // Never what a field holds, nor what is in the address.
      expect(JSON.stringify(data.page)).not.toMatch(/Monday|ada@/);
      return data;
    };
    const missing = await at('<button type="button" data-stephook="picks">Pick</button>');
    expect(missing.next).toContain(
      `data-stephook="pick" was not on ${app.origin}/visit then. "picks" was`,
    );
    expect(missing.page.markers.map(({ key }: { key: string }) => key)).toEqual([
      'visit-form',
      'day',
      'picks',
      'send',
      'booked',
    ]);
    expect(
      (await at('<button type="button" hidden data-stephook="pick">Pick</button>')).next,
    ).toContain('was on the page then, but hidden');
    expect(
      (await at('<button type="button" disabled data-stephook="pick">Pick</button>')).next,
    ).toContain('was on the page then, but disabled');
    const shown = await h.run('try');
    expect(shown.out).toContain(`On ${app.origin}/visit then`);
    expect(shown.out).toMatch(/pick +<button type="button"> +disabled/);
  });

  it('runs every journey with --all, and says how each one went', async () => {
    const { h, attempt } = await project();
    for (const other of [
      {
        id: 'needs-a-value',
        steps: [{ fill: 'day', schema: { type: 'string' } }, { confirm: 'send' }],
      },
      { id: 'one-booking', start: '/bookings/*' },
      { id: 'stuck', steps: [{ click: 'booked', timeout: 300 }, { confirm: 'send' }] },
    ]) {
      h.type(
        JSON.stringify({
          ...JOURNEY,
          tool: { ...JOURNEY.tool, name: other.id.replaceAll('-', '_') },
          ...other,
        }),
      );
      expect((await h.run('drafts', 'save', '-')).code).toBe(0);
    }
    const { code, data } = await attempt('--all', '--url', app.origin);
    expect(code).toBe(1);
    expect(data).toMatchObject({
      ok: false,
      journeys: [
        { journey: 'book-visit', ok: true, path: 'waiting_for_confirmation' },
        { journey: 'needs-a-value', ok: false, error: { code: 'values_needed' } },
        { journey: 'one-booking', ok: false, skipped: true, error: { code: 'url_needed' } },
        {
          journey: 'stuck',
          ok: false,
          stoppedAt: 'booked',
          page: { address: `${app.origin}/visit` },
        },
      ],
      next: expect.stringContaining('1 of 4 journeys worked.'),
    });
    expect((await h.run('try', '--all')).out).toContain('1 of 4 journeys worked.');

    // One that only needs an address fails nothing.
    for (const id of ['needs-a-value', 'stuck']) await h.run('drafts', 'remove', id);
    expect((await attempt('--all', '--confirm', 'accept')).data).toMatchObject({
      ok: true,
      journeys: [{ path: 'completed', goal: 'met' }, { skipped: true }],
    });
    expect((await attempt('--all', '--value', 'day=Friday')).code).toBe(2);
    expect((await attempt('--all', '--url', `${app.origin}/visit`)).code).toBe(2);
  });

  it('looks for the markers in the source before it opens a browser', async () => {
    const { h, attempt } = await project();
    await writeFile(join(h.cwd, 'index.html'), PAGE.replace('"booked"', '"done"'));
    const { data } = await attempt('--url', app.origin);
    expect(data.error).toMatchObject({ code: 'markers_missing' });
    expect(data.error.message).toContain('data-stephook="booked"');
    // The way out that the message gives, for a key the code builds.
    await writeFile(
      join(h.cwd, 'stephook.config.ts'),
      "export default { checks: { 'draft-marker-missing': 'off' } };",
    );
    expect((await attempt('--url', app.origin)).data).toMatchObject({ ok: true });
  });

  it('says when the page has no SDK, or can not be opened', async () => {
    const { attempt } = await project();
    app.page = PAGE.replace('<script src="/sdk.js"></script>', '');
    expect((await attempt('--url', app.origin)).data.error.code).toBe('sdk_missing');
    expect((await attempt('--url', `${app.origin}/nothing`)).data.error.code).toBe(
      'page_unreachable',
    );
    expect((await attempt('--url', 'http://localhost:1')).data.error.code).toBe('page_unreachable');
    const { error } = (await attempt('--url', 'http://127.0.0.1:1')).data;
    expect(error.message).toContain('try --url http://localhost:1.');
  });

  it('needs an address on this machine, Playwright, and a journey it knows', async () => {
    const { attempt } = await project(JOURNEY, { playwright: false });
    expect((await attempt()).data.error.code).toBe('url_needed');
    expect((await attempt('--url', 'https://shop.example')).data.error.code).toBe('not_local');
    // A machine that sets NODE_PATH may have a Playwright for every project.
    if (!process.env.NODE_PATH) {
      expect((await attempt('--url', app.origin)).data.error.code).toBe('playwright_missing');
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
