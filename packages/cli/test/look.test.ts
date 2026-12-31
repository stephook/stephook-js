import { describe, expect, it } from 'vitest';
import { app, JOURNEY, PAGE, project } from './app';

describe('stephook look', () => {
  const look = async (h: Awaited<ReturnType<typeof project>>['h'], ...argv: string[]) => {
    const { code, out } = await h.run('look', ...argv, '--json');
    return { code, data: JSON.parse(out) };
  };

  it('lists the markers on the page and which journeys can start there', async () => {
    const { h } = await project();
    h.type(
      JSON.stringify({
        ...JOURNEY,
        id: 'cancel-visit',
        tool: { ...JOURNEY.tool, name: 'cancel_visit' },
        goal: { start: { marker: 'booking' }, done: { marker: 'booked' } },
        steps: [{ waitFor: 'booking' }, { confirm: 'cancel' }],
      }),
    );
    expect((await h.run('drafts', 'save', '-')).code).toBe(0);
    // An app often draws its page after it has loaded.
    app.page = PAGE.replace('<form', '<form hidden').replace(
      '</script>\n<form',
      `</script>\n<script>setTimeout(() => (document.forms[0].hidden = false), 200)</script>\n<form`,
    );
    const { code, data } = await look(h, `${app.origin}/visit`);
    expect(code).toBe(0);
    expect(data).toEqual({
      address: `${app.origin}/visit`,
      sdk: true,
      markers: [
        { key: 'visit-form', element: '<form>', state: 'visible', steps: [] },
        { key: 'day', element: '<input>', label: 'Day', state: 'visible', steps: ['fill'] },
        {
          key: 'send',
          element: '<button type="button">',
          label: 'Send',
          state: 'visible',
          steps: ['click', 'confirm'],
        },
        { key: 'booked', element: '<p>', state: 'hidden', steps: [] },
      ],
      journeys: [
        {
          id: 'book-visit',
          canStart: true,
          notReady: [{ step: 'booked', key: 'booked', problem: 'hidden' }],
        },
        {
          id: 'cancel-visit',
          canStart: false,
          why: 'data-stephook="booking" does not show',
          notReady: [
            { step: 'booking', key: 'booking', problem: 'missing' },
            { step: 'cancel', key: 'cancel', problem: 'missing' },
          ],
        },
      ],
      next: expect.stringContaining('stephook try book-visit'),
    });
    // The app's address is remembered, so a path is enough, for `try` too.
    const shown = await h.run('look', '/visit');
    expect(shown.out).toMatch(/booked +<p> +hidden/);
    expect(shown.out).toContain('✔ book-visit  can start here. Not ready yet: booked (hidden)');
    expect((await h.run('try', 'book-visit')).code).toBe(0);
  });

  it('works before there is an SDK, a journey or a marker', async () => {
    const { h } = await project();
    await h.run('drafts', 'remove', 'book-visit');
    app.page = PAGE.replace('<script src="/sdk.js"></script>', '');
    const { data } = await look(h, `${app.origin}/visit`);
    expect(data).toMatchObject({ sdk: false, journeys: [] });
    expect(data.markers).toHaveLength(4);
    expect(data.next).toContain('Write a journey on these markers');
    app.page = '<!doctype html><h1>Hello</h1>';
    expect((await look(h, '/visit')).data).toMatchObject({
      markers: [],
      next: expect.stringContaining('Nothing on this page has data-stephook'),
    });
  });

  it('needs an address on this machine that answers', async () => {
    const { h } = await project();
    expect((await look(h)).data.error.code).toBe('url_needed');
    expect((await look(h, 'https://shop.example')).data.error.code).toBe('not_local');
    expect((await look(h, `${app.origin}/nothing`)).data.error.code).toBe('page_unreachable');
  });
});
