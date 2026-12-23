import { describe, expect, it } from 'vitest';
import { FakeStepHook, harness, ORIGIN } from './fake';

const NONE = { added: [], removed: [], changed: [] };
const OUTCOME = {
  released: true,
  environment: 'production',
  version: 4,
  serial: 7,
  configHash: 'h4',
  killed: { site: false, journeys: [] as string[] },
  changes: {
    journeys: { added: ['get-quote'], removed: ['old'], changed: ['book'] },
    catalogs: NONE,
    briefs: NONE,
    settings: true,
  },
  warnings: [] as unknown[],
};

/** A folder with a site linked and a `publish` token in the environment. */
async function setUp(outcome: object = OUTCOME, interactive = false) {
  const api = new FakeStepHook();
  api.sites.push({
    id: 'site_1',
    name: 'Demo',
    environments: [{ name: 'production', siteKey: 'us1_abc' }],
  });
  api.scope = 'publish';
  api.released = { status: 200, body: outcome };
  const h = await harness(api, { interactive });
  h.env.STEPHOOK_TOKEN = 'shs_site_1';
  const sent = () =>
    api.requests
      .filter((r) => r.method === 'POST')
      .map((r) => ({ path: r.path, body: JSON.parse(r.body!) as unknown }));
  return { api, sent, ...h };
}

const at = (action: string) => `/api/v1/sites/site_1/environments/production/${action}`;

describe('who may release', () => {
  it.each([[['publish', '--yes']], [['rollback', '3', '--yes']], [['kill', 'get-quote', '--yes']]])(
    'refuses a saved sign-in without a request: %j',
    async (argv) => {
      const h = await setUp();
      delete h.env.STEPHOOK_TOKEN;
      await h.credentials.set(ORIGIN, 'shu_user');
      const result = await h.run(...argv);
      expect(result.code).toBe(1);
      expect(result.err).toContain('A sign-in can’t');
      expect(result.err).toContain('scope `publish` in STEPHOOK_TOKEN');
      expect(h.api.requests).toEqual([]);
    },
  );

  it('refuses a user token in STEPHOOK_TOKEN', async () => {
    const h = await setUp();
    h.env.STEPHOOK_TOKEN = 'shu_user';
    const result = await h.run('publish', '--yes');
    expect(result.code).toBe(1);
    expect(result.err).toContain('A sign-in can’t publish');
    expect(h.sent()).toEqual([]);
  });

  it('names the scope of a token that may not', async () => {
    const h = await setUp();
    h.api.scope = 'read';
    const result = await h.run('kill', '--site', '--yes');
    expect(result.code).toBe(1);
    expect(result.err).toContain('has the scope `read`');
    expect(h.sent()).toEqual([]);
  });
});

describe('stephook publish', () => {
  it('publishes with a note and prints the version, the release and what changed', async () => {
    const h = await setUp();
    const result = await h.run('publish', '--note', 'New quotes', '--yes');
    expect(result.code).toBe(0);
    expect(h.sent()).toEqual([{ path: at('publish'), body: { note: 'New quotes' } }]);
    expect(result.out).toContain('Version 4 is live in production (us1_abc), as release 7.');
    expect(result.out).toContain('journeys  + get-quote, ~ book, - old');
    expect(result.out).toContain('settings  changed');
  });

  it('says when the draft is already live', async () => {
    const h = await setUp({ ...OUTCOME, released: false });
    const result = await h.run('publish', '--yes');
    expect(result.out).toContain('Nothing to publish: the draft is live, as version 4.');
  });

  it('prints warnings and what stays switched off', async () => {
    const h = await setUp({
      ...OUTCOME,
      killed: { site: false, journeys: ['book'] },
      warnings: [{ path: ['catalog', 'cars'], code: 'catalog.empty', message: 'No entries' }],
    });
    const result = await h.run('publish', '--yes');
    expect(result.out).toContain('catalog cars: No entries (catalog.empty)');
    expect(result.out).toContain('Still switched off: book.');
  });

  it('names the journey and step of each issue, and publishes nothing', async () => {
    const h = await setUp();
    h.api.released = {
      status: 422,
      body: {
        code: 'not_publishable',
        message: 'This can’t go live until its issues are fixed',
        issues: [
          {
            path: ['journey', 'get-quote', 'steps', 2, 'branch', 0, 'steps', 1],
            code: 'marker.unknown',
            message: 'No such element',
          },
          { path: ['allowedHosts'], code: 'required', message: 'Add a host' },
        ],
      },
    };
    const result = await h.run('publish', '--yes');
    expect(result.code).toBe(1);
    expect(result.err).toContain('Nothing changed.');
    expect(result.err).toContain('journey get-quote, step 3.1.2: No such element (marker.unknown)');
    expect(result.err).toContain('allowedHosts: Add a host (required)');
  });

  it('asks first at a terminal, and changes nothing on no', async () => {
    const h = await setUp(OUTCOME, true);
    h.answers.push('n');
    const result = await h.run('publish');
    expect(result.code).toBe(0);
    expect(result.out).toContain('? Publish the draft to production (us1_abc)?');
    expect(result.out).toContain('Nothing was changed.');
    expect(h.sent()).toEqual([]);
  });

  it('needs --yes without a terminal', async () => {
    const h = await setUp();
    const result = await h.run('publish');
    expect(result.code).toBe(2);
    expect(result.err).toContain('Pass --yes');
    expect(h.sent()).toEqual([]);
  });

  it('gives the code of a release that failed', async () => {
    const h = await setUp();
    h.api.released = {
      status: 502,
      body: {
        code: 'release_failed',
        message:
          'The release failed while signing the bundle. What was live is still live. Try again.',
        issues: [{ path: [], code: 'release.sign', message: 'The same words' }],
      },
    };
    const result = await h.run('publish', '--yes');
    expect(result.code).toBe(1);
    expect(result.err).toContain('Try again. (release.sign)');
    expect(result.err).not.toContain('The same words');
  });

  it('says it may have happened when no answer comes back', async () => {
    const h = await setUp();
    h.ctx.fetch = async (input, init) => {
      if (init?.method === 'POST') throw new Error('socket hang up');
      return h.api.fetch(input, init);
    };
    const result = await h.run('publish', '--yes');
    expect(result.code).toBe(1);
    expect(result.err).toContain('socket hang up');
    expect(result.err).toContain('may still have happened');
  });
});

describe('stephook rollback', () => {
  it('makes the version live again', async () => {
    const h = await setUp({ ...OUTCOME, version: 3 });
    const result = await h.run('rollback', '3', '--yes');
    expect(h.sent()).toEqual([{ path: at('rollback'), body: { version: 3 } }]);
    expect(result.out).toContain('Version 3 is live again in production (us1_abc), as release 7.');
  });

  it.each([[[]], [['three']], [['0']]])('exits 2 without a version number: %j', async (args) => {
    const h = await setUp();
    const result = await h.run('rollback', ...args, '--yes');
    expect(result.code).toBe(2);
    expect(h.api.requests).toEqual([]);
  });
});

describe('stephook kill', () => {
  it.each([
    [['get-quote'], { journey: 'get-quote', on: true }, 'get-quote is switched off'],
    [['get-quote', '--undo'], { journey: 'get-quote', on: false }, 'get-quote is switched back on'],
    [['--site'], { site: true, on: true }, 'The whole site is switched off'],
    [['--site', '--undo'], { site: true, on: false }, 'The whole site is switched back on'],
  ])('%j', async (args, body, says) => {
    const h = await setUp();
    const result = await h.run('kill', ...args, '--yes');
    expect(result.code).toBe(0);
    expect(h.sent()).toEqual([{ path: at('kill'), body }]);
    expect(result.out).toContain(`${says} in production (us1_abc), as release 7.`);
  });

  it('says when the switch is already so', async () => {
    const h = await setUp({ ...OUTCOME, released: false });
    const result = await h.run('kill', 'get-quote', '--yes');
    expect(result.out).toContain('get-quote is already switched off');
  });

  it.each([[[]], [['get-quote', '--site']]])('takes a journey or --site: %j', async (args) => {
    const h = await setUp();
    const result = await h.run('kill', ...args, '--yes');
    expect(result.code).toBe(2);
    expect(h.api.requests).toEqual([]);
  });
});
