import { execFileSync } from 'node:child_process';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keysInText, scanMarkers, variablesInText } from '../src/markers/scan';
import { FakeStepHook, harness, ORIGIN } from './fake';

const FIXTURES = new URL('./fixtures/frameworks/', import.meta.url).pathname;

function withSite() {
  const api = new FakeStepHook();
  api.sites.push({
    id: 'site_1',
    name: 'Demo',
    environments: [{ name: 'production', siteKey: 'us1_abc' }],
  });
  api.elements.set('site_1', [{ key: 'old-button', inLastReport: true }]);
  return api;
}

async function project(api: FakeStepHook) {
  const h = await harness(api);
  await cp(FIXTURES, join(h.cwd, 'src'), { recursive: true });
  await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
  return h;
}

describe('the marker search', () => {
  it('finds literal keys in every framework with the same code', async () => {
    const h = await harness(new FakeStepHook());
    await cp(FIXTURES, h.cwd, { recursive: true });
    const { keys } = await scanMarkers(h.cwd);
    expect(Object.fromEntries(keys.map((k) => [k.key, k.sources]))).toEqual({
      'book-now': ['Book.vue'],
      checkout: ['Cart.svelte'],
      continue: ['Quote.tsx'],
      'party-size': ['Book.vue'],
      plan: ['Quote.tsx'],
      'plan-link': ['index.html'],
      'quote-form': ['Quote.tsx'],
      'search-box': ['Hero.astro'],
      'submit-booking': ['show.html.erb'],
      'zip-code': ['Quote.tsx'],
    });
  });

  it('finds the same keys in the plain HTML, Vite and React, and Next.js examples', async () => {
    const examples = new URL('../../../examples/', import.meta.url).pathname;
    const keysOf = async (name: string) =>
      (await scanMarkers(join(examples, name))).keys.map(({ key }) => key);
    const html = await keysOf('html');
    expect(html).toContain('visit-form');
    expect(html).toContain('visit-confirm-decline');
    expect(await keysOf('vite')).toEqual(html);
    expect(await keysOf('next')).toEqual(html);
  });

  it('marks a key whose element carries a value as a row', () => {
    expect(keysInText('<li data-stephook="plan" data-stephook-id={p.slug}>')).toMatchObject([
      { key: 'plan', repeats: true },
    ]);
    expect(
      keysInText('<li data-stephook="a"></li>\n<li data-stephook="b" data-stephook-id="x">'),
    ).toMatchObject([
      { key: 'a', repeats: false },
      { key: 'b', repeats: true },
    ]);
  });

  it("finds keys a script sets with the DOM's dataset or setAttribute", () => {
    const script = "el.dataset.stephook = 'booked';\nrow.setAttribute('data-stephook', \"plan\");";
    expect(keysInText(script).map(({ key, line }) => [key, line])).toEqual([
      ['booked', 1],
      ['plan', 2],
    ]);
  });

  it('finds only the exact attribute names', () => {
    expect(keysInText('<li data-stephook-id="basic" data-stephook-key="plan">')).toEqual([]);
    expect(keysInText("el.dataset.stephookKey = 'booked';")).toEqual([]);
  });

  it('ignores keys built at run time', () => {
    expect(keysInText('<a data-stephook={key} /><a data-stephook={`row-${id}`} />')).toEqual([]);
  });

  it('finds the variables a page gives init, by a name written out', () => {
    const template = '`${a}, b: ${b}`';
    const source = `
      stephook.init({
        siteKey: 'us1_abc', // it's "here": { no: 1 }
        identify: () => ({ personId: ids.person, variables: { not: 1 } }),
        variables: {
          customerName: async () => (await getUser({ fresh: true }))?.fullName,
          'phone': () => { const { phone, fax } = session.user ?? {}; return phone; },
          /* the garage, they said */
          async usualGarage() { return ${template}.replace(/[,}]/g, ''); },
          visits,
          [computed]: () => 1,
          ...others,
          "Bad-Name": () => 1,
        },
        debug: true,
      });
      rive.init({ variables: { colour: () => 'red' } });`;
    expect(variablesInText(source)).toEqual([
      { name: 'customerName', line: 6 },
      { name: 'phone', line: 7 },
      { name: 'usualGarage', line: 9 },
      { name: 'visits', line: 10 },
      { name: 'Bad-Name', line: 13 },
    ]);
  });

  it('follows a constant of the same file, and gives up on anything else', () => {
    const names = (source: string) => variablesInText(source).map(({ name }) => name);
    const known = 'const known: Record<string, Variable> = { phone: () => user()?.phone };';
    expect(names(`${known} stephook.init({ siteKey, variables: known });`)).toEqual(['phone']);
    expect(
      names(`const variables = { phone: ask };\nwindow.stephook?.init({ variables });`),
    ).toEqual(['phone']);
    expect(names('const o = { variables: { phone: ask } }; stephook.init(o)')).toEqual(['phone']);
    for (const other of [
      "import { known } from './known'; stephook.init({ variables: known });",
      'stephook.init();',
      'stephook.init({ siteKey',
      'stephook.init({ variables: make() });',
    ]) {
      expect(names(other)).toEqual([]);
    }
  });

  it('respects .gitignore and skips dependencies and build output', async () => {
    const h = await harness(new FakeStepHook());
    const git = (...args: string[]) => execFileSync('git', args, { cwd: h.cwd, stdio: 'ignore' });
    git('init', '-q');
    await mkdir(join(h.cwd, 'src'));
    await mkdir(join(h.cwd, 'generated'));
    await mkdir(join(h.cwd, 'node_modules/lib'), { recursive: true });
    await mkdir(join(h.cwd, 'dist'));
    await writeFile(join(h.cwd, '.gitignore'), 'generated/\n');
    await writeFile(join(h.cwd, 'src/a.html'), '<b data-stephook="kept"></b>');
    await writeFile(join(h.cwd, 'generated/b.html'), '<b data-stephook="ignored"></b>');
    await writeFile(join(h.cwd, 'node_modules/lib/c.js'), '"data-stephook": "dep"');
    await writeFile(join(h.cwd, 'dist/d.html'), '<b data-stephook="built"></b>');
    const { keys } = await scanMarkers(h.cwd);
    expect(keys).toMatchObject([{ key: 'kept', repeats: false, sources: ['src/a.html'] }]);
    expect(keys).toHaveLength(1);
  });
});

describe('stephook register', () => {
  it('sends only keys, the row flag and relative paths, and prints what changed', async () => {
    const api = withSite();
    const h = await project(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('register');

    expect(result.code).toBe(0);
    const put = api.requests.find((r) => r.method === 'PUT');
    expect(put?.path).toBe('/api/v1/sites/site_1/elements');
    const body = JSON.parse(put!.body!) as { elements: Record<string, unknown>[] };
    expect(Object.keys(body)).toEqual(['elements']);
    for (const element of body.elements) {
      expect(Object.keys(element).sort()).toEqual(['key', 'repeats', 'sources']);
      for (const source of element.sources as string[]) {
        expect(source).toMatch(/^src\/[\w.]+$/);
      }
    }
    expect(body.elements.find((e) => e.key === 'plan')).toEqual({
      key: 'plan',
      repeats: true,
      sources: ['src/Quote.tsx'],
    });
    // No marker value, file content or absolute path leaves the machine.
    expect(put!.body).not.toContain('basic');
    expect(put!.body).not.toContain('Continue');
    expect(put!.body).not.toContain(h.cwd);

    expect(result.out).toContain('marker keys');
    expect(result.out).toContain('+ book-now, checkout');
    expect(result.out).toContain('0 unchanged, 1 gone');
    expect(result.out).toContain('- old-button');

    const again = await h.run('register');
    expect(again.out).toContain(': 0 new, 10 unchanged');
  });

  it('reports the names of variables, never their values', async () => {
    const api = withSite();
    api.variables = ['fax'];
    const h = await project(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(
      join(h.cwd, 'src/account.ts'),
      "stephook.init({ variables: { phone: () => '+15550142', 'Bad-Name': () => 1 } });\n",
    );
    const result = await h.run('register');
    expect(result.code).toBe(0);
    const put = api.requests.find(({ path }) => path.endsWith('/variables'))!;
    expect(JSON.parse(put.body!)).toEqual({
      variables: [{ name: 'phone', sources: ['src/account.ts'] }],
    });
    expect(result.out).toContain('Found 1 variable the page gives');
    expect(result.out).toContain('Variables: 1 new, 0 unchanged, 1 gone');
    expect(result.out).toContain('+ phone');

    const dry = await h.run('register', '--dry-run');
    expect(dry.out).toMatch(/phone +src\/account.ts/);
  });

  it('still reports the keys to a StepHook that keeps no variables', async () => {
    const api = withSite();
    api.variables = undefined;
    const h = await project(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    expect((await h.run('register')).out).not.toContain('ariable');
    await writeFile(
      join(h.cwd, 'src/account.ts'),
      'stephook.init({ variables: { phone: () => 1 } });\n',
    );
    const result = await h.run('register');
    expect(result.code).toBe(0);
    expect(result.out).toContain("StepHook doesn't keep variables yet");
  });

  it('prints the keys and sends nothing with --dry-run, even signed out', async () => {
    const api = withSite();
    const h = await project(api);
    const result = await h.run('register', '--dry-run');
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/plan \(row\) +src\/Quote.tsx/);
    expect(result.out).toContain('Nothing was sent');
    expect(api.requests).toEqual([]);
  });

  it('works with a site token in CI', async () => {
    const api = withSite();
    const h = await project(api);
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    expect((await h.run('register')).code).toBe(0);
    expect(api.requests.some((r) => r.method === 'PUT')).toBe(true);
  });

  it('sends no empty report', async () => {
    const api = withSite();
    const h = await harness(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const result = await h.run('register');
    expect(result.code).toBe(1);
    expect(result.err).toContain('nothing was sent');
    expect(api.requests).toEqual([]);
  });
});
