import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeStepHook, harness, ORIGIN } from './fake';

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const config = (cwd: string) => readFile(join(cwd, 'stephook.config.ts'), 'utf8');

/** A project whose site was made without an account. */
async function unclaimed(options: { interactive?: boolean } = {}) {
  const api = new FakeStepHook();
  const h = await harness(api, options);
  if (options.interactive) h.answers.push('1');
  const linked = await h.run('link', ...(options.interactive ? [] : ['--yes']));
  return { api, h, linked };
}

describe('stephook link with no account', () => {
  it('makes a site, links it, and keeps the setup token out of the project', async () => {
    const { api, h, linked } = await unclaimed();
    expect(linked.code).toBe(0);
    expect(linked.out).toContain('without an account');
    expect(linked.out).toContain('stephook.config.ts has us1_free1');
    expect(linked.out).toMatch(/deleted on \d{4}-\d\d-\d\d \d\d:\d\d UTC, in 7[12] hours/);
    expect(await config(h.cwd)).toBe("export default {\n  siteKey: 'us1_free1',\n};\n");
    expect(await readdir(h.cwd)).toEqual(['stephook.config.ts']);
    expect(linked.out + linked.err + (await config(h.cwd))).not.toContain('shp_');

    const [made] = api.requests;
    expect(made).toMatchObject({ path: '/api/v1/unclaimed-sites', authorization: null });
    expect(JSON.parse(made!.body!)).toEqual({
      name: h.cwd.split('/').at(-1),
      machineName: 'test-host',
    });
    // The value fits every keychain, which takes no other characters.
    expect([...h.credentials.tokens]).toEqual([
      [`${ORIGIN}#us1_free1`, expect.stringMatching(/^shp_site_1\.\d+$/)],
    ]);
    // Again changes nothing.
    expect((await h.run('link', '--yes')).out).toContain('Already linked');
    expect(api.sites).toHaveLength(1);
  });

  it('offers it at a terminal, beside signing in', async () => {
    const { linked } = await unclaimed({ interactive: true });
    expect(linked.out).toContain('How do you want to start? Start without an account');
    expect(linked.code).toBe(0);

    const api = new FakeStepHook();
    const h = await harness(api, { interactive: true });
    h.answers.push('2', 'My shop', '', 'y');
    expect((await h.run('link')).code).toBe(0);
    expect(h.credentials.tokens.get(ORIGIN)).toBe('shu_user');
    expect(await config(h.cwd)).toContain('us1_new1');
    expect(api.requests.some((r) => r.path.endsWith('/unclaimed-sites'))).toBe(false);
  });

  it('makes no site unless asked: not without --yes, in CI, or where a site is linked', async () => {
    const cases: [args: string[], set: (h: Awaited<ReturnType<typeof harness>>) => unknown][] = [
      [[], () => {}],
      [['--yes'], (h) => (h.env.CI = 'true')],
      [
        ['--yes'],
        (h) => writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_x' };"),
      ],
      [['us1_x', '--yes'], () => {}],
    ];
    for (const [args, set] of cases) {
      const api = new FakeStepHook();
      const h = await harness(api);
      await set(h);
      const result = await h.run('link', ...args);
      expect(result.code).not.toBe(0);
      expect(result.err).toContain('Not signed in.');
      if (args.length === 0) expect(result.err).toContain("this machine's name");
      expect(api.requests).toEqual([]);
    }
  });

  it('signs in instead, and reports no failure, when it is off, full or refused', async () => {
    for (const status of [404, 429, 403]) {
      const api = new FakeStepHook();
      api.unclaimedStatus = status;
      api.sites.push({
        id: 'site_1',
        name: 'Demo',
        environments: [{ name: 'production', siteKey: 'us1_abc' }],
      });
      const h = await harness(api);
      const result = await h.run('link', '--yes');
      expect(result.code).toBe(0);
      expect(result.err).toBe('');
      expect(result.out).toContain('Your one-time code:');
      expect([...h.credentials.tokens.keys()]).toEqual([ORIGIN]);
      expect(await config(h.cwd)).toContain('us1_abc');
    }
  });

  it('uses the setup token over a sign-in, for its own project only', async () => {
    const { api, h } = await unclaimed();
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await h.run('whoami');
    expect(api.requests.at(-1)!.authorization).toBe('Bearer shp_site_1');
    // Another project on the same machine, with the same credential store.
    const other = await harness(api);
    for (const [key, value] of h.credentials.tokens) other.credentials.tokens.set(key, value);
    await writeFile(join(other.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_x' };");
    await other.run('whoami');
    expect(api.requests.at(-1)!.authorization).toBe('Bearer shu_user');
    // And never sends it to another StepHook address.
    h.env.STEPHOOK_API_URL = 'https://app.staging.stephook.com';
    expect((await h.run('whoami')).err).toContain('Not signed in');
  });

  it('registers markers and pulls the draft with the setup token', async () => {
    const { api, h } = await unclaimed();
    execFileSync('git', ['init', '-q'], { cwd: h.cwd });
    await writeFile(join(h.cwd, 'index.html'), '<input data-stephook-key="day" />\n');
    expect((await h.run('register')).code).toBe(0);
    expect(api.elements.get('site_1')).toEqual([{ key: 'day', inLastReport: true }]);
    api.sites[0]!.draft = { version: 0, journeys: [], catalogs: [], briefs: [], draft: true };
    expect((await h.run('pull', '--drafts')).code).toBe(0);
  });
});

describe('stephook claim', () => {
  it('prints the link and when it stops working', async () => {
    const { h } = await unclaimed();
    const result = await h.run('claim');
    expect(result.code).toBe(0);
    expect(result.out).toContain(`\n  ${ORIGIN}/claim/one-time-code\n`);
    expect(result.out).toMatch(/It works once, until .* UTC, in /);
    expect(result.out).not.toContain('shp_');
  });

  it('refuses a claim link on another site', async () => {
    const { api, h } = await unclaimed();
    api.claimOrigin = 'https://evil.example';
    const result = await h.run('claim');
    expect(result.code).toBe(1);
    expect(result.err).toContain('claim link on another site');
  });

  it('refuses a claim link with no readable end', async () => {
    const { api, h } = await unclaimed();
    api.claimExpiresAt = 'soon';
    const result = await h.run('claim');
    expect(result.code).toBe(1);
    expect(result.err).toContain('does not understand');
  });

  it('says there is nothing to claim in any other project', async () => {
    const h = await harness(new FakeStepHook());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('claim');
    expect(result.code).toBe(1);
    expect(result.err).toContain('no unclaimed site here');
  });
});

describe('the end of an unclaimed site', () => {
  it('says the site was claimed and to sign in, then uses the sign-in', async () => {
    const { api, h } = await unclaimed();
    api.revoked.add('shp_site_1');
    const next = await h.run('register', '--dry-run');
    expect(next.code).toBe(0); // Sends nothing, so it can't know.
    const claimed = await h.run('whoami');
    expect(claimed.code).toBe(1);
    expect(claimed.err).toContain('us1_free1 was claimed');
    expect(claimed.err).toContain('run `stephook login`');
    expect(h.credentials.tokens.size).toBe(0);

    await h.run('login');
    expect((await h.run('whoami')).out).toContain('user token, role admin');
  });

  it('says to run the command again when already signed in', async () => {
    const { api, h } = await unclaimed();
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    api.revoked.add('shp_site_1');
    expect((await h.run('whoami')).err).toContain('run the command again');
    expect((await h.run('whoami')).code).toBe(0);
  });

  it('says it may have been deleted once its time is up', async () => {
    const api = new FakeStepHook();
    api.setupExpiresAt = inHours(-1);
    const h = await harness(api);
    await h.run('link', '--yes');
    expect((await h.run('doctor')).out).toContain('was to be claimed by');
    api.revoked.add('shp_site_1');
    const result = await h.run('whoami');
    expect(result.err).toContain('If someone claimed the site, run `stephook login`');
    expect(result.err).toContain('StepHook has deleted it');
  });

  it('keeps the token when StepHook refuses it once and then takes it', async () => {
    const { api, h } = await unclaimed();
    execFileSync('git', ['init', '-q'], { cwd: h.cwd });
    await writeFile(join(h.cwd, 'index.html'), '<input data-stephook-key="day" />\n');
    for (const command of ['register', 'whoami', 'claim']) {
      api.refuseSetup = 1;
      const result = await h.run(command);
      expect(result.code, result.err).toBe(0);
      expect(h.credentials.tokens.has(`${ORIGIN}#us1_free1`)).toBe(true);
    }
    expect(api.elements.get('site_1')).toEqual([{ key: 'day', inLastReport: true }]);
  });

  it('keeps the token when the second answer does not settle it', async () => {
    const { api, h } = await unclaimed();
    const real = api.fetch;
    let calls = 0;
    api.refuseSetup = 1;
    h.ctx.fetch = async (...args) =>
      ++calls === 2 ? new Response('Bad gateway', { status: 502 }) : real(...args);
    const result = await h.run('whoami');
    expect(result.code).toBe(1);
    expect(result.err).toContain('The token is kept');
    expect((await h.run('whoami')).code).toBe(0);
  });

  it("drops the token only on the API's own answer, not a proxy's", async () => {
    const { api, h } = await unclaimed();
    const real = api.fetch;
    api.fetch = async () => new Response('<h1>Sign in to the network</h1>', { status: 401 });
    h.ctx.fetch = api.fetch;
    expect((await h.run('whoami')).err).not.toContain('claimed');
    h.ctx.fetch = real;
    expect((await h.run('whoami')).code).toBe(0);
  });

  it('settles it at the next sign-in, or says that it is still to claim', async () => {
    const { api, h } = await unclaimed();
    api.pending = [];
    const still = await h.run('login');
    expect(still.out).toContain('not claimed yet');
    api.revoked.add('shp_site_1');
    api.pending = [];
    const settled = await h.run('login');
    expect(settled.out).not.toContain('not claimed yet');
    expect((await h.run('whoami')).out).toContain('user token');
  });
});

describe('status', () => {
  it('shows when an unclaimed site ends', async () => {
    const { h } = await unclaimed();
    const who = await h.run('whoami');
    expect(who.out).toContain('(unclaimed)');
    expect(who.out).toMatch(/Claim by\s+.* UTC, in 7[12] hours/);
    expect((await h.run('doctor')).out).toMatch(/not claimed: run `stephook claim` by .* UTC/);
  });

  it('keeps the setup token at logout, and says so', async () => {
    const { api, h } = await unclaimed();
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('logout');
    expect(result.out).toContain('keeps its setup token');
    expect([...api.revoked]).toEqual(['shu_user']);
    expect((await h.run('claim')).code).toBe(0);
  });
});
