import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { app, JOURNEY, PAGE, project } from './app';

/** The questions with a page behind them: what it shows, and trying the journey on it. */
describe('the guided questions, on a page', { timeout: 30_000 }, () => {
  it('make a whole journey from what is marked there, and try it', async () => {
    const { h } = await project();
    h.ctx.interactive = true;
    await h.run('drafts', 'remove', 'book-visit');
    h.answers.push(
      // No scheme is needed, and one that does not answer is asked for again.
      ...['localhost:1/visit', 'Try an address again', `${app.origin.slice(7)}/visit`],
      ...['Book a visit', 'Create appointment'],
      'Yes, go on',
      // The label on the page is offered.
      '',
      ...['Books a visit to the shop.', 'n'],
      // Tried at once: the day has no example, so it is asked for.
      ...['y', 'Monday'],
    );
    const { code, out, err } = await h.run('drafts', 'new');
    expect(err).toBe('');
    expect(out).toContain('Read 4 marked elements on it.');
    expect(out).toContain('  1. Fills in day: text.\n  2. Stops at send.');
    expect(out).toContain('  Done when booked shows.');
    expect(out).toContain('Saved "Book a visit" as book-a-visit.');
    expect(out).toContain('✔ Fills in day');
    expect(out).toContain('● Stops at send.');
    expect(code).toBe(0);
    expect(h.answers).toEqual([]);
    expect(JSON.parse((await h.run('drafts', 'show', 'book-a-visit', '--json')).out)).toEqual({
      id: 'book-a-visit',
      intent: 'create.appointment',
      title: 'Book a visit',
      start: '/visit',
      goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
      steps: [{ fill: 'day', schema: { type: 'string', description: 'Day' } }, { confirm: 'send' }],
      tool: { name: 'book_a_visit', description: 'Books a visit to the shop.' },
    });
  });

  it('change the step a run stopped at, and try again', async () => {
    const { h } = await project({
      ...JOURNEY,
      steps: [JOURNEY.steps[0], { confirm: 'sent', timeout: 500 }],
    });
    await writeFile(join(h.cwd, 'more.html'), '<button data-stephook="sent"></button>');
    app.page = `${PAGE}<button hidden data-stephook="sent"></button>`;
    h.ctx.interactive = true;
    h.answers.push(
      '', // Monday, the example
      'Change this step',
      ...['Which element it uses', 'send', 'Save it', 'y'],
      'Friday',
    );
    const { code, out } = await h.run('try', '--url', app.origin);
    expect(h.answers).toEqual([]);
    expect(out).toContain('was on the page then, but hidden');
    expect(out).toContain('● Stops at send.');
    expect(code).toBe(0);
  });

  it('gives a coding agent the command to run, and stops with the run', async () => {
    const { h } = await project({ ...JOURNEY, steps: [{ click: 'booked', timeout: 300 }] });
    h.ctx.interactive = true;
    h.answers.push('Give it to your coding agent');
    const { code, out } = await h.run('try', '--url', app.origin);
    expect(out).toContain('Run `stephook try book-visit --json`, and fix what it says');
    expect(code).toBe(1);
  });
});
