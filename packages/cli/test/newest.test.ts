import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dev } from '../src/commands/dev';
import { newestCheck } from '../src/newest';
import { FakeStepHook, harness, ORIGIN } from './fake';

const DRAFT = {
  site: 'us1_abc',
  environment: 'production',
  version: 0,
  configHash: 'one',
  draft: true,
  killed: { site: false, journeys: [] },
  journeys: [{ id: 'a', steps: [] }],
  settings: { journeys: {} },
};
const RELEASE = { ...DRAFT, version: 7, draft: false };

async function linked() {
  const api = new FakeStepHook();
  const site = {
    id: 'site_1',
    name: 'Garage',
    environments: [{ name: 'production', siteKey: 'us1_abc' }],
    bundle: RELEASE as Record<string, unknown>,
    draft: DRAFT as Record<string, unknown>,
  };
  api.sites.push(site);
  const h = await harness(api);
  await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
  h.credentials.tokens.set(ORIGIN, 'shu_user');
  let bundles = 0;
  let requests = 0;
  const real = h.ctx.fetch;
  h.ctx.fetch = (input, init) => {
    requests++;
    if (String(input).includes('/bundle')) bundles++;
    return real(input, init);
  };
  return { h, site, asked: () => bundles, requests: () => requests };
}

describe('whether StepHook has something newer than what was pulled', () => {
  it('compares a draft by its content, at most once a minute', async () => {
    const { h, site, asked } = await linked();
    let now = 1_000_000;
    const newest = newestCheck(h.ctx, () => now);
    expect(await newest(DRAFT, 0)).toEqual({ newer: false, checkedAt: '1970-01-01T00:16:40.000Z' });

    site.draft = { ...DRAFT, configHash: 'two' };
    now += 59_000;
    expect(await newest(DRAFT, 0)).toMatchObject({ newer: false });
    expect(asked()).toBe(1);
    now += 1_000;
    // Two pages at once ask once.
    const both = await Promise.all([newest(DRAFT, 0), newest(DRAFT, 0)]);
    expect(both).toMatchObject([{ newer: true }, { newer: true }]);
    expect(asked()).toBe(2);

    // Pulled again: the same answer now says it is the newest.
    expect(await newest(site.draft, now + 1)).toMatchObject({ newer: false });
    // Pulled since, with a change StepHook had not told of: not known until the next question.
    expect(await newest({ ...DRAFT, configHash: 'three' }, now + 1)).toEqual({});
    expect(asked()).toBe(2);
  });

  it('compares a release by its number', async () => {
    const { h, site } = await linked();
    let now = 0;
    const newest = newestCheck(h.ctx, () => now);
    expect(await newest(RELEASE, 0)).toMatchObject({ newer: false });
    site.bundle = { ...RELEASE, version: 8 };
    now = 60_000;
    expect(await newest(RELEASE, 0)).toMatchObject({ newer: true });
  });

  it('knows nothing signed out, offline, or for another site, and does not ask again at once', async () => {
    const { h, requests } = await linked();
    expect(await newestCheck(h.ctx)({ ...DRAFT, site: 'us1_other' }, 0)).toEqual({});
    h.credentials.tokens.clear();
    expect(await newestCheck(h.ctx)(DRAFT, 0)).toEqual({});
    expect(requests()).toBe(0);

    h.credentials.tokens.set(ORIGIN, 'shu_user');
    let tried = 0;
    h.ctx.fetch = async () => {
      tried++;
      throw new TypeError('fetch failed');
    };
    const newest = newestCheck(h.ctx);
    expect(await newest(DRAFT, 0)).toEqual({});
    expect(await newest(DRAFT, 0)).toEqual({});
    expect(tried).toBe(1);
  });

  it('is answered by the dev server apart from the bundle, for a pulled copy only', async () => {
    const { h, site, requests } = await linked();
    let stop!: () => void;
    const until = new Promise<void>((resolve) => (stop = resolve));
    await h.run('pull', '--drafts');
    const lines: string[] = [];
    h.ctx.out = (line = '') => void lines.push(line);
    const done = dev(h.ctx, { port: '0', until });
    let url: string | undefined;
    while (!(url = /http:\/\/localhost:\d+\/bundle\.json/.exec(lines.join('\n'))?.[0])) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const json = async (at: string) => (await (await fetch(at)).json()) as Record<string, unknown>;
    const before = requests();
    const { newest } = (await json(url)).servedFrom as { newest: string };
    // The page's journeys never wait for StepHook.
    expect(requests()).toBe(before);
    expect(newest).toBe(url.replace('bundle.json', 'newest.json'));
    site.draft = { ...DRAFT, configHash: 'two' };
    expect(await json(newest)).toMatchObject({ newer: true });
    expect(Object.keys(await json(newest)).sort()).toEqual(['checkedAt', 'newer']);
    stop();
    await done;
  });
});
