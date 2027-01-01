import { existsSync } from 'node:fs';
import { chmod, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_JOURNEY } from '../src/agent-context';
import { checkDraft } from '../src/drafts';
import { FakeStepHook, harness, ORIGIN } from './fake';

const JOURNEY = {
  id: 'book-visit',
  intent: 'create.appointment',
  title: 'Book a visit',
  tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
  start: '/',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [{ choose: 'plan', schema: { type: 'string' } }, { confirm: 'visit-confirm' }],
};
const OTHER = {
  ...JOURNEY,
  id: 'ask-price',
  title: 'Ask for a price',
  tool: { name: 'ask_price', description: 'Ask the shop for a price.' },
};
const PAGE = ['visit-form', 'plan', 'visit-confirm', 'booked']
  .map((key) => `<div data-stephook="${key}"></div>`)
  .join('\n');

const linkTo = (cwd: string, key = 'us1_abc') =>
  writeFile(join(cwd, 'stephook.config.ts'), `export default { siteKey: '${key}' };\n`);

async function project(options: { interactive?: boolean } = {}) {
  const api = new FakeStepHook();
  api.sites.push({
    id: 'site_1',
    name: 'Demo',
    environments: [{ name: 'production', siteKey: 'us1_abc' }],
  });
  const h = await harness(api, options);
  await writeFile(join(h.cwd, 'index.html'), PAGE);
  const save = async (document: unknown) => {
    h.type(JSON.stringify(document));
    return h.run('drafts', 'save', '-');
  };
  return { api, h, save };
}

describe('stephook drafts, with no account', () => {
  it('keeps drafts outside the repository, and lists and reads them', async () => {
    const { api, h, save } = await project();
    const before = await readdir(h.cwd);
    expect((await save(OTHER)).out).toContain('Saved the journey "ask-price" on this machine.');
    const saved = await save(JOURNEY);
    expect(saved.code).toBe(0);
    expect(saved.out).toContain('stephook try book-visit');
    expect(await readdir(h.cwd)).toEqual(before);
    expect(api.requests).toEqual([]);

    const list = await h.run('drafts');
    expect(list.out).toContain('book-visit  Book a visit');
    expect(list.out).toContain(h.place().dir);
    const shown = await h.run('drafts', 'show', 'book-visit');
    expect(shown.out).toContain('1. Chooses plan');
    expect(shown.out).toContain('2. Stops at visit-confirm. The visitor confirms there.');
    // What `show --json` prints can be changed and saved again as it is.
    const { out } = await h.run('drafts', 'show', 'book-visit', '--json');
    expect(JSON.parse(out)).toEqual(JOURNEY);
    h.type(`\uFEFF${out}`);
    expect((await h.run('drafts', 'save', '-')).code).toBe(0);

    expect((await h.run('check')).code).toBe(0);
  });

  it('is private to the user', async () => {
    const { h, save } = await project();
    await save(OTHER);
    const { stat } = await import('node:fs/promises');
    const { bundle, dir } = h.place();
    expect((await stat(bundle)).mode & 0o077).toBe(0);
    expect((await stat(dir)).mode & 0o077).toBe(0);
  });

  it('says what is wrong with a document, and saves nothing', async () => {
    const { h, save } = await project();
    const broken = { ...JOURNEY, steps: [{ click: 'Not A Key' }] };
    const refused = await save(broken);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('$.steps[0].click');
    h.type(JSON.stringify(broken));
    const asJson = await h.run('drafts', 'save', '-', '--json');
    expect(asJson.code).toBe(1);
    expect(JSON.parse(asJson.out)).toMatchObject({ saved: false, reason: 'invalid' });
    expect((await save({ hello: 1 })).err).toContain('Not saved');
    expect((await h.run('drafts', 'save', 'none.json')).err).toContain('No file at none.json');
    expect(existsSync(h.place().dir)).toBe(false);
  });

  it('warns about keys the source lacks', async () => {
    const { h } = await project();
    await writeFile(join(h.cwd, 'index.html'), PAGE.replace('"booked"', '"other"'));
    h.type(JSON.stringify(JOURNEY));
    const { warnings } = JSON.parse((await h.run('drafts', 'save', '-', '--json')).out);
    expect(warnings).toEqual([
      { code: 'draft-marker-missing', key: 'booked', message: expect.stringContaining('booked') },
    ]);
  });

  it('removes one, or all after asking', async () => {
    const { h, save } = await project({ interactive: true });
    await save(OTHER);
    await save(JOURNEY);
    expect((await h.run('drafts', 'remove', 'nothing')).code).toBe(1);
    expect((await h.run('drafts', 'remove', 'book-visit')).code).toBe(0);
    h.answers.push('n');
    expect((await h.run('drafts', 'clear')).out).toContain('Nothing was removed.');
    expect(JSON.parse((await h.run('drafts', 'clear', '--json')).out).error.code).toBe('needs_yes');
    h.answers.push('y');
    expect((await h.run('drafts', 'clear')).out).toContain('Removed 1 draft');
    expect(existsSync(h.place().bundle)).toBe(false);
  });

  it('takes over the drafts of a folder that was moved, and overwrites nothing', async () => {
    const { h, save } = await project();
    const app = join(h.cwd, 'app');
    const moved = join(h.cwd, 'moved');
    const { cwd } = h.ctx;
    await mkdir(app);
    h.ctx.cwd = app;
    await save(OTHER);
    await rename(app, moved);
    h.ctx.cwd = moved;
    const { out } = await h.run('drafts');
    const name = /drafts adopt (\S+)/.exec(out)![1]!;
    expect((await h.run('drafts', 'adopt', name)).out).toContain(
      'Took over the journey "ask-price"',
    );
    expect((await h.run('drafts')).out).toContain('ask-price');
    // Again, with a draft of the same id here.
    h.ctx.cwd = cwd;
    await save(OTHER);
    await rm(moved, { recursive: true });
    const left = /drafts adopt (\S+)/.exec((await h.run('drafts')).out)![1]!;
    const refused = await h.run('drafts', 'adopt', left);
    expect(refused.err).toContain('already has the journey "ask-price"');
  });

  it.skipIf(process.getuid?.() === 0)(
    'says how to get round a folder it may not write',
    async () => {
      const { h, save } = await project();
      await chmod(h.env.STEPHOOK_DATA_DIR!, 0o500);
      const refused = await save(OTHER);
      expect(refused.err).toContain('STEPHOOK_DATA_DIR');
    },
  );

  it('answers a wrong command line in JSON when asked for it', async () => {
    const { h } = await project();
    const wrong = await h.run('drafts', 'save', '--json', '--nope');
    expect(wrong.code).toBe(2);
    expect(JSON.parse(wrong.out)).toMatchObject({ ok: false, error: { code: 'usage' } });
    expect(JSON.parse((await h.run('sites', '--json')).out).error.code).toBe('not_signed_in');
  });
});

describe('stephook link, with drafts on this machine', () => {
  async function ready(options: { interactive?: boolean } = {}) {
    const all = await project(options);
    await all.save(OTHER);
    await all.save(JOURNEY);
    all.h.credentials.tokens.set(ORIGIN, 'shu_user');
    all.api.sites[0]!.draft = {
      site: 'us1_abc',
      environment: 'production',
      version: 0,
      configHash: 'h',
      draft: true,
      killed: { site: false, journeys: [] },
      journeys: [OTHER, JOURNEY],
      settings: { journeys: {} },
    };
    return all;
  }
  const puts = (api: FakeStepHook) =>
    api.requests
      .filter(({ method }) => method === 'PUT')
      .map(({ path }) => path.split('site_1/')[1]);

  it('asks once, uploads them switched off, and goes on testing from the pulled copy', async () => {
    const { api, h } = await ready({ interactive: true });
    h.answers.push('y');
    const result = await h.run('link');
    expect(result.code).toBe(0);
    expect(result.out).toContain(
      '? Write us1_abc to stephook.config.ts and upload the journey "ask-price", the journey "book-visit" to Demo, switched off, with your marker keys? y',
    );
    expect(result.out).toContain(`${ORIGIN}/sites/site_1/journeys/book-visit`);
    // The keys go before the journeys that use them.
    expect(puts(api)).toEqual([
      'elements',
      'variables',
      'draft/journey/ask-price',
      'draft/journey/book-visit',
    ]);
    expect(api.requests.filter(({ path }) => path.includes('/draft/')).at(-1)!.origin).toBe(
      'agent',
    );
    expect(await readdir(h.place().drafts)).toEqual([]);
    expect(JSON.parse(await readFile(h.place().bundle, 'utf8')).site).toBe('us1_abc');
    expect((await h.run('check')).code).toBe(0);
  });

  it('says where a variable goes when it is inside the marker', () => {
    const steps = [{ fill: { key: 'visit-phone', variable: 'phone' }, schema: { type: 'string' } }];
    const [found] = checkDraft({ ...EXAMPLE_JOURNEY, steps });
    expect(found!.message).toContain('Unknown field: "variable"');
    expect(found!.message).toContain('{ "fill": "visit-phone", "variable": "phone",');
  });

  it('says when the page would not use the key it wrote', async () => {
    const { h } = await ready();
    await writeFile(join(h.cwd, 'main.js'), 'stephook.init({ debug: true });\n');
    const result = JSON.parse((await h.run('link', '--yes', '--json')).out);
    expect(result.linked).toBe(true);
    expect(result.warnings).toEqual([
      expect.stringMatching(/^main\.js:1 starts StepHook without a site key/),
    ]);
  });

  it('writes and uploads nothing without a yes', async () => {
    const { api, h } = await ready();
    const refused = JSON.parse((await h.run('link', '--json')).out);
    expect(refused.error.code).toBe('needs_yes');
    expect(puts(api)).toEqual([]);
    expect(existsSync(join(h.cwd, 'stephook.config.ts'))).toBe(false);
  });

  it('stops before it changes anything when the site has something else under an id', async () => {
    const { api, h } = await ready();
    api.drafts.set('site_1/journey/book-visit', {
      body: { ...JOURNEY, title: 'Another' },
      revision: 4,
      origin: 'dashboard',
    });
    const refused = JSON.parse((await h.run('link', '--yes', '--json')).out);
    expect(refused.error).toMatchObject({ code: 'draft_exists' });
    expect(puts(api)).toEqual([]);
    expect(existsSync(join(h.cwd, 'stephook.config.ts'))).toBe(false);
    expect((await readdir(h.place().drafts)).length).toBe(2);
  });

  it('goes on from where it stopped', async () => {
    const { api, h } = await ready();
    const { fetch } = api;
    let lost = false;
    // The last upload arrives, and its answer is lost.
    h.ctx.fetch = async (input, init) => {
      const answer = await fetch(input, init);
      if (init?.method === 'PUT' && String(input).endsWith('book-visit') && !lost) {
        lost = true;
        throw new TypeError('fetch failed');
      }
      return answer;
    };
    const failed = await h.run('link', '--yes');
    expect(failed.code).toBe(1);
    expect((await readdir(h.place().drafts)).length).toBe(2);
    const again = await h.run('link', '--yes');
    expect(again.code).toBe(0);
    expect(puts(api).filter((path) => path?.startsWith('draft/'))).toEqual([
      'draft/journey/ask-price',
      'draft/journey/book-visit',
    ]);
    expect(await readdir(h.place().drafts)).toEqual([]);
  });

  it('uploads drafts left behind in a project that is linked already', async () => {
    const { api, h } = await ready();
    await linkTo(h.cwd);
    expect((await h.run('drafts')).out).toContain('2 drafts are still on this machine only');
    const result = JSON.parse((await h.run('link', '--yes', '--json')).out);
    expect(result).toMatchObject({ linked: true, pulled: true });
    expect(result.uploaded).toHaveLength(2);
    expect(puts(api)).toContain('draft/journey/book-visit');
  });

  it('refuses to pull over local drafts before the project is linked', async () => {
    const { h } = await ready();
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    expect((await h.run('pull')).err).toContain('Run `stephook link` first');
    expect((await h.run('pull', '--drafts', '--out', 'x.json')).code).toBe(0);
    // StepHook leaves the words of page tools out for a command line that doesn't ask.
    expect(api.requests.filter(({ path }) => path.includes('/bundle')).at(-1)!.path).toMatch(
      /\?draft=1&tools=1$/,
    );
  });
});
