import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findConfig } from '../src/config';
import { FakeStepHook, harness, ORIGIN } from './fake';

const BUNDLE = {
  site: 'us1_abc',
  environment: 'production',
  version: 3,
  configHash: 'h1',
  killed: { site: false, journeys: [] },
  draft: false,
  journeys: [{ id: 'get-quote' }],
  settings: {},
};

function withSite(api = new FakeStepHook()) {
  api.sites.push({
    id: 'site_1',
    name: 'Demo',
    environments: [{ name: 'production', siteKey: 'us1_abc' }],
    bundle: BUNDLE,
    draft: {
      ...BUNDLE,
      version: 0,
      draft: true,
      journeys: [{ id: 'a' }, { id: 'b' }],
      killed: { site: true, journeys: ['a'] },
      settings: { journeys: { b: { enabled: false, expose: ['webmcp'] } } },
    },
  });
  return api;
}

describe('stephook login', () => {
  it('signs in with the device flow, saves the token, and adds the first site', async () => {
    const api = new FakeStepHook();
    const h = await harness(api, { interactive: true });
    h.answers.push('My shop', 'shop.example');
    const result = await h.run('login');

    expect(result.code).toBe(0);
    expect(result.out).toContain('Your one-time code:  BCDF-GHJK');
    expect(h.opened).toEqual([`${ORIGIN}/auth/device?user_code=BCDF-GHJK`]);
    expect(api.deviceName).toBe('stephook on test-host');
    expect(h.credentials.tokens.get(ORIGIN)).toBe('shu_user');
    expect(result.out).toContain('Signed in to Acme as admin.');
    expect(result.out).toContain('Its site key is us1_new1');
    const created = api.requests.find((r) => r.method === 'POST' && r.path === '/api/v1/sites');
    expect(JSON.parse(created!.body!)).toEqual({ name: 'My shop', allowedHosts: ['shop.example'] });
    // The token is never printed.
    expect(result.out + result.err).not.toContain('shu_user');
    expect(result.out + result.err).not.toContain('device-secret');
  });

  it('gives a coding agent the address with the code in it, and the code to compare', async () => {
    const h = await harness(new FakeStepHook());
    const { out } = await h.run('login');
    expect(out).toContain('Your one-time code:  BCDF-GHJK');
    expect(out).toContain(`Open ${ORIGIN}/auth/device?user_code=BCDF-GHJK to sign in or sign up`);
    expect(h.opened).toEqual([]);
  });

  it('waits longer when told to slow down, and stops when denied', async () => {
    const api = new FakeStepHook();
    api.pending = ['slow_down', 'authorization_pending', 'access_denied'];
    const h = await harness(api);
    const result = await h.run('login');
    expect(result.code).toBe(1);
    expect(result.err).toContain('denied');
    expect(h.credentials.tokens.size).toBe(0);
    expect(h.opened).toEqual([]);
  });

  it('refuses a sign-in address on another site, and opens nothing', async () => {
    const api = new FakeStepHook();
    api.verificationOrigin = 'https://evil.example';
    const h = await harness(api, { interactive: true });
    const result = await h.run('login');
    expect(result.code).toBe(1);
    expect(result.err).toContain('sign-in address on another site');
    expect(h.opened).toEqual([]);
  });

  it('waits for the terms of a new account, then adds the site', async () => {
    const api = new FakeStepHook();
    api.termsFor = 4;
    const h = await harness(api);
    const result = await h.run('login', '--name', 'My shop');
    expect(result.code).toBe(0);
    expect(result.out).toContain(`accept StepHook's terms in your browser, at ${api.acceptUrl}`);
    expect(result.out).toContain('Added My shop');
    // Nothing but `/me` was asked before they were accepted, so nothing was refused.
    const asked = api.requests.filter(({ path }) => path.startsWith('/api/')).map((r) => r.path);
    expect(asked.slice(0, 5)).toEqual(Array(5).fill('/api/v1/me'));
    expect(asked.slice(5)).not.toContain('/api/v1/me');
  });

  it('gives up on the terms after a while, signed in, and says where they are', async () => {
    const api = new FakeStepHook();
    api.termsFor = Infinity;
    // Only StepHook's own page is ever shown.
    api.acceptUrl = 'https://evil.example/accept-terms';
    const h = await harness(api);
    const result = await h.run('login', '--name', 'My shop');
    expect(result.code).toBe(1);
    expect(result.err).toContain(`Accept them at ${ORIGIN}/accept-terms`);
    expect(result.out + result.err).not.toContain('evil.example');
    expect(h.credentials.tokens.get(ORIGIN)).toBe('shu_user');
  });

  it('tells someone who is not an admin to ask one, and does not wait', async () => {
    const api = new FakeStepHook();
    api.termsFor = Infinity;
    api.role = 'editor';
    const h = await harness(api);
    const { out, code } = await h.run('login');
    expect(code).toBe(0);
    expect(out).toContain('An admin of Acme has to accept');
    expect(out).toContain(api.acceptUrl);
    expect(api.requests.filter(({ path }) => path === '/api/v1/me')).toHaveLength(1);
    // Any other command says the same, with the address.
    const refused = await h.run('sites', 'add', '--name', 'Shop');
    expect(refused.code).toBe(1);
    expect(refused.err).toContain(api.acceptUrl);
  });

  it('adds no site when the organization has one', async () => {
    const api = withSite();
    const h = await harness(api, { interactive: true });
    const result = await h.run('login');
    expect(result.code).toBe(0);
    expect(result.out).toContain('Run stephook link');
    expect(api.requests.some((r) => r.method === 'POST' && r.path === '/api/v1/sites')).toBe(false);
  });
});

describe('stephook whoami and logout', () => {
  it('shows the credential with its token masked', async () => {
    const h = await harness(withSite());
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    const result = await h.run('whoami');
    expect(result.code).toBe(0);
    expect(result.out).toContain('site token, scope register');
    expect(result.out).toContain('shs_…te_1 from STEPHOOK_TOKEN');
    expect(result.out).not.toContain('shs_site_1');
  });

  it('says how to sign in when there is no token', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('whoami');
    expect(result.code).toBe(1);
    expect(result.err).toContain('stephook login');
  });

  it('cancels the saved token, then removes it', async () => {
    const api = new FakeStepHook();
    const h = await harness(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('logout');
    expect(result.code).toBe(0);
    expect(result.out).toContain('Signed out: the token is cancelled');
    expect(h.credentials.tokens.size).toBe(0);
    expect(api.revoked).toEqual(new Set(['shu_user']));
    // The token goes in the body, where no address or log shows it, and is never printed.
    expect(api.requests).toMatchObject([
      { method: 'POST', path: '/auth/token/revoke', body: 'token=shu_user' },
    ]);
    expect(result.out + result.err).not.toContain('shu_user');
    // A copy of it no longer works.
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    expect((await h.run('whoami')).err).toContain('expired or was revoked');
  });

  it('removes the token and says it was not cancelled when StepHook does not confirm', async () => {
    const refusing = new FakeStepHook();
    refusing.revokeStatus = 500;
    const offline = new FakeStepHook();
    offline.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    for (const api of [refusing, offline]) {
      const h = await harness(api);
      h.credentials.tokens.set(ORIGIN, 'shu_user');
      const result = await h.run('logout');
      expect(result.code).toBe(1);
      expect(result.err).toContain('did not confirm that it is cancelled');
      expect(result.out).not.toContain('Signed out');
      expect(h.credentials.tokens.size).toBe(0);
    }
  });

  it('never sends STEPHOOK_TOKEN to be cancelled', async () => {
    const api = new FakeStepHook();
    const h = await harness(api);
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    const result = await h.run('logout');
    expect(result.out).toContain('Not signed in here.');
    expect(result.out).toContain('STEPHOOK_TOKEN is still set');
    expect(api.requests).toEqual([]);
  });

  it('keeps tokens for another StepHook address apart', async () => {
    const h = await harness(new FakeStepHook());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.env.STEPHOOK_API_URL = 'https://app.staging.stephook.com';
    expect((await h.run('logout')).out).toContain('Not signed in here.');
    expect(h.credentials.tokens.get(ORIGIN)).toBe('shu_user');
  });

  it('refuses a StepHook address without https', async () => {
    const h = await harness(new FakeStepHook());
    h.env.STEPHOOK_API_URL = 'http://example.com';
    expect((await h.run('whoami')).err).toContain('must use https');
  });
});

describe('stephook link', () => {
  it('creates stephook.config.ts with the only site after asking', async () => {
    const h = await harness(withSite(), { interactive: true });
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.answers.push('y');
    const result = await h.run('link');
    expect(result.code).toBe(0);
    expect(result.out).toContain('? Write us1_abc to stephook.config.ts? y');
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toBe(
      "export default {\n  siteKey: 'us1_abc',\n};\n",
    );
  });

  it('writes nothing when the answer is no', async () => {
    const h = await harness(withSite(), { interactive: true });
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.answers.push('n');
    expect((await h.run('link')).out).toContain('Nothing was written.');
    await expect(readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).rejects.toThrow();
  });

  it('needs --yes when nobody can answer, as in CI with a site token', async () => {
    const h = await harness(withSite());
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    const refused = await h.run('link');
    expect(refused.code).toBe(2);
    expect(refused.err).toContain('--yes');
    const linked = await h.run('link', '--yes');
    expect(linked.code).toBe(0);
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_abc');
  });

  it('changes the key in a config file that has one, and keeps the rest', async () => {
    const api = withSite();
    api.sites[0]!.environments.push({ name: 'staging', siteKey: 'us1_stg' });
    const h = await harness(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const path = join(h.cwd, 'stephook.config.ts');
    await writeFile(path, "export default {\n  siteKey: 'us1_old',\n  sources: ['src/**'],\n};\n");
    expect((await h.run('link', 'us1_stg', '--yes')).code).toBe(0);
    expect(await readFile(path, 'utf8')).toBe(
      "export default {\n  siteKey: 'us1_stg',\n  sources: ['src/**'],\n};\n",
    );
  });

  it('leaves a commented-out key alone', async () => {
    const h = await harness(withSite());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const path = join(h.cwd, 'stephook.config.ts');
    await writeFile(
      path,
      "export default {\n  // siteKey: 'us1_old',\n  siteKey: 'us1_now',\n};\n",
    );
    expect((await h.run('link', '--yes')).code).toBe(0);
    expect(await readFile(path, 'utf8')).toBe(
      "export default {\n  // siteKey: 'us1_old',\n  siteKey: 'us1_abc',\n};\n",
    );
    await writeFile(path, "export default {\n  /* siteKey: 'us1_old', */\n};\n");
    expect((await h.run('link', '--yes')).code).toBe(0);
    expect(await readFile(path, 'utf8')).toBe(
      "export default {\n  siteKey: 'us1_abc',\n  /* siteKey: 'us1_old', */\n};\n",
    );
  });

  it('says it could not reach StepHook when the connection drops during the answer', async () => {
    const h = await harness(withSite());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.ctx.fetch = async () =>
      new Response(new ReadableStream({ start: (body) => body.error(new Error('terminated')) }));
    const result = await h.run('whoami');
    expect(result.code).toBe(1);
    expect(result.err).toContain(`Could not reach ${ORIGIN}: terminated`);
  });

  it('knows no command by the name of something every object has', async () => {
    const h = await harness(withSite());
    const result = await h.run('constructor');
    expect(result.code).toBe(2);
    expect(result.err).toContain('constructor');
  });

  it('adds the key to a config file without one', async () => {
    const h = await harness(withSite());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const path = join(h.cwd, 'stephook.config.ts');
    await writeFile(path, "export default {\n  sources: ['src/**'],\n};\n");
    expect((await h.run('link', '--yes')).code).toBe(0);
    expect(await readFile(path, 'utf8')).toBe(
      "export default {\n  siteKey: 'us1_abc',\n  sources: ['src/**'],\n};\n",
    );
  });

  it('asks which site when there are several, and refuses an unknown key', async () => {
    const api = withSite();
    api.sites.push({
      id: 'site_2',
      name: 'Other',
      environments: [{ name: 'production', siteKey: 'us1_xyz' }],
    });
    const h = await harness(api, { interactive: true });
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.answers.push('2', 'y');
    const result = await h.run('link');
    expect(result.out).toContain('? Which site and environment? Other  production');
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_xyz');
    expect((await h.run('link', 'us1_nope', '--yes')).err).toContain('None of your sites');
  });
});

describe('stephook link, one site with two environments', () => {
  const staged = () => {
    const api = withSite();
    api.sites[0]!.environments.push({ name: 'staging', siteKey: 'us1_stg' });
    return api;
  };

  it("links the site's production key without a terminal", async () => {
    const h = await harness(staged());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('link', '--yes');
    expect(result.code).toBe(0);
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_abc');
  });

  it('asks which environment at a terminal', async () => {
    const h = await harness(staged(), { interactive: true });
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    h.answers.push('2', 'y');
    const result = await h.run('link');
    expect(result.out).toContain('? Which environment do you want to link?');
    expect(await readFile(join(h.cwd, 'stephook.config.ts'), 'utf8')).toContain('us1_stg');
  });

  it('lists every key to copy when there are several sites', async () => {
    const api = staged();
    api.sites.push({
      id: 'site_2',
      name: 'Other',
      environments: [{ name: 'production', siteKey: 'us1_xyz' }],
    });
    const h = await harness(api);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const result = await h.run('link', '--yes');
    expect(result.code).toBe(2);
    expect(result.err).toContain('more than one site');
    expect(result.err).toMatch(/Demo\s+staging\s+us1_stg/);
    expect(result.err).toMatch(/Other\s+production\s+us1_xyz/);
  });
});

describe('stephook pull', () => {
  it('writes the live bundle outside the repository, and leaves the repository alone', async () => {
    const h = await harness(withSite());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const before = await readdir(h.cwd);
    const result = await h.run('pull');

    expect(result.code).toBe(0);
    expect(result.out).toContain('Pulled version 3 of Demo (production): 1 journey.');
    expect(JSON.parse(await readFile(h.place().bundle, 'utf8'))).toEqual(BUNDLE);
    expect(await readdir(h.cwd)).toEqual(before);
  });

  it('writes the file it is told to with --out', async () => {
    const h = await harness(withSite());
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    expect((await h.run('pull', '--out', 'fixtures/site.json')).code).toBe(0);
    expect(JSON.parse(await readFile(join(h.cwd, 'fixtures/site.json'), 'utf8')).version).toBe(3);
    expect(existsSync(h.place().bundle)).toBe(false);
  });

  it('ignores what was pulled for another site', async () => {
    const h = await harness(withSite());
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    await h.run('pull');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_xyz' };\n");
    expect((await h.run('check')).err).toContain('Nothing is pulled yet');
  });

  it('pulls the draft with --drafts', async () => {
    const fake = withSite();
    const h = await harness(fake);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const result = await h.run('pull', '--drafts');
    expect(result.out).toContain('Pulled the draft of Demo (production): 2 journeys');
    expect(fake.requests.at(-1)?.path).toBe(
      '/api/v1/sites/site_1/environments/production/bundle?draft=1&tools=1&apiTools=1',
    );
    // The file exists to test the draft: every journey in it is on.
    const file = JSON.parse(await readFile(h.place().bundle, 'utf8'));
    expect(file).toMatchObject({
      draft: true,
      killed: { site: false, journeys: [] },
      settings: { journeys: { b: { expose: ['webmcp'] } } },
    });
    expect(file.settings.journeys.b.enabled).toBeUndefined();
  });

  it('pulls with a site token and no config, as in CI', async () => {
    const h = await harness(withSite());
    h.env.STEPHOOK_TOKEN = 'shs_site_1';
    expect((await h.run('pull')).code).toBe(0);
    expect(JSON.parse(await readFile(h.place().bundle, 'utf8')).version).toBe(3);
  });

  it('says when nothing is published', async () => {
    const fake = withSite();
    delete fake.sites[0]!.bundle;
    const h = await harness(fake);
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const result = await h.run('pull');
    expect(result.code).toBe(1);
    expect(result.err).toContain('--drafts');
  });

  it('needs a linked site with a user token', async () => {
    const h = await harness(withSite());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    expect((await h.run('pull')).err).toContain('stephook link');
  });
});

describe('the command line', () => {
  it('lists commands, and has no command that uploads a journey', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('--help');
    expect(result.out).toContain('pull');
    expect(result.out).not.toMatch(/^\s+push\b/m);
    expect((await h.run('push')).code).toBe(2);
  });

  it('rejects unknown options', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('pull', '--force');
    expect(result.code).toBe(2);
    expect(result.err).toContain('Usage: stephook pull');
  });
});

describe('finding the config', () => {
  it('stops at the home folder, and never reads one from a folder above it', async () => {
    const top = await mkdtemp(join(tmpdir(), 'stephook-config-'));
    const home = join(top, 'home');
    const project = join(home, 'project');
    await mkdir(project, { recursive: true });
    await writeFile(join(top, 'stephook.config.ts'), 'export default {};\n');
    expect(findConfig(project, home)).toBeUndefined();
    await writeFile(join(home, 'stephook.config.ts'), 'export default {};\n');
    expect(findConfig(project, home)).toBe(join(home, 'stephook.config.ts'));
  });
});
