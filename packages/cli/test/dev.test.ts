import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asLocalBundle, dev, isLocalHost, isLoopbackOrigin } from '../src/commands/dev';
import { FakeStepHook, harness, ORIGIN, serve } from './fake';

const DRAFT = {
  site: 'us1_abc',
  environment: 'production',
  version: 0,
  configHash: 'h',
  draft: true,
  killed: { site: false, journeys: [] },
  journeys: [{ id: 'a', steps: [] }],
  settings: { journeys: {} },
};

describe('stephook dev', () => {
  it('answers only a request for this machine by its own name, against DNS rebinding', async () => {
    expect(
      ['localhost:4319', '127.0.0.1:4319', '[::1]:4319', 'LOCALHOST'].map(isLocalHost),
    ).toEqual([true, true, true, true]);
    expect(
      ['attacker.example:4319', 'localhost.attacker.example', undefined].map(isLocalHost),
    ).toEqual([false, false, false]);
    const h = await harness(new FakeStepHook());
    const file = join(h.cwd, 'bundle.json');
    await writeFile(file, JSON.stringify(DRAFT));
    const server = await serve(file);
    try {
      const { request } = await import('node:http');
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const url = new URL(server.url);
        request(
          {
            host: '127.0.0.1',
            port: url.port,
            path: url.pathname,
            headers: { host: 'attacker.example' },
          },
          (response) => resolve(response.statusCode),
        )
          .on('error', reject)
          .end();
      });
      expect(status).toBe(421);
    } finally {
      await server.close();
    }
  });

  it('serves the pulled file, read again on each request, to pages on this machine only', async () => {
    const h = await harness(new FakeStepHook());
    const file = join(h.cwd, 'bundle.json');
    await writeFile(file, JSON.stringify(DRAFT));
    const server = await serve(file);
    try {
      const local = await fetch(server.url, { headers: { origin: 'http://localhost:5173' } });
      expect(local.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
      expect(local.headers.get('cache-control')).toBe('no-store');
      const body = (await local.json()) as Record<string, unknown>;
      expect(body.version).toBe(1);
      expect(body.draft).toBeUndefined();
      expect(typeof body.publishedAt).toBe('string');

      const other = await fetch(server.url, { headers: { origin: 'https://evil.example' } });
      expect(other.headers.get('access-control-allow-origin')).toBeNull();

      await writeFile(file, JSON.stringify({ ...DRAFT, journeys: [] }));
      expect(
        ((await (await fetch(server.url)).json()) as { journeys: unknown[] }).journeys,
      ).toEqual([]);
      expect((await fetch(server.url.replace('bundle.json', 'other'))).status).toBe(404);
    } finally {
      await server.close();
    }
  });

  it('counts the origins the SDK counts as this machine', () => {
    for (const origin of [
      'http://localhost:3000',
      'http://app.localhost',
      'http://127.0.0.1:8080',
      'http://[::1]:4000',
    ]) {
      expect(isLoopbackOrigin(origin)).toBe(true);
    }
    for (const origin of ['https://example.com', 'http://localhost.example.com', 'null']) {
      expect(isLoopbackOrigin(origin)).toBe(false);
    }
  });

  it('keeps a published version as it is', () => {
    expect(asLocalBundle({ ...DRAFT, version: 7, draft: false, publishedAt: 'x' })).toMatchObject({
      version: 7,
      publishedAt: 'x',
    });
  });

  it('prints how to point the SDK at it, and stops when told', async () => {
    const h = await harness(new FakeStepHook());
    await mkdir(join(h.cwd, '.stephook'));
    await writeFile(join(h.cwd, '.stephook/bundle.json'), JSON.stringify(DRAFT));
    let stop!: () => void;
    const until = new Promise<void>((resolve) => (stop = resolve));
    const lines: string[] = [];
    h.ctx.out = (line = '') => void lines.push(line);
    const running = dev(h.ctx, { port: '0', until });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(lines.join('\n')).toMatch(
      /stephook\.init\(\{ bundleUrl: 'http:\/\/localhost:\d+\/bundle\.json', debug: true \}\)/,
    );
    stop();
    await running;
  });

  it('answers a request whose path is no address, and says why it can not listen', async () => {
    const h = await harness(new FakeStepHook());
    const file = join(h.cwd, 'bundle.json');
    await writeFile(file, JSON.stringify(DRAFT));
    const server = await serve(file);
    try {
      const { request } = await import('node:http');
      const { port } = new URL(server.url);
      const status = await new Promise<number | undefined>((resolve, reject) => {
        request({ host: 'localhost', port, path: '//' }, (response) =>
          resolve(response.resume().statusCode),
        )
          .on('error', reject)
          .end();
      });
      expect(status).toBe(404);
      await expect(serve(file, { port: Number(port) })).rejects.toThrow(
        /already running for this project/,
      );
    } finally {
      await server.close();
    }
  });

  /** What the page is served, and what the terminal says, while `dev` runs. */
  async function running(h: Awaited<ReturnType<typeof harness>>) {
    let stop!: () => void;
    const until = new Promise<void>((resolve) => (stop = resolve));
    const lines: string[] = [];
    h.ctx.out = (line = '') => void lines.push(line);
    const done = dev(h.ctx, { port: '0', until });
    let url: string | undefined;
    while (!(url = /http:\/\/localhost:\d+\/bundle\.json/.exec(lines.join('\n'))?.[0])) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return { url, lines, stop: () => (stop(), done) };
  }

  it('starts with nothing saved, and serves a draft as soon as there is one', async () => {
    const h = await harness(new FakeStepHook());
    const { url, lines, stop } = await running(h);
    expect(lines[0]).toContain('No drafts are saved yet');
    const read = async () =>
      (await (await fetch(url)).json()) as { site: string; journeys: { id: string }[] };
    expect(await read()).toMatchObject({ site: 'local_drafts', journeys: [] });
    const { saveLocalDraft } = await import('../src/local');
    const document = { id: 'visit' };
    await saveLocalDraft(h.ctx, { root: h.cwd, config: {} }, { id: 'visit', document });
    expect((await read()).journeys).toEqual([{ id: 'visit' }]);
    await stop();
  });

  it('says where what it serves comes from, for the dev overlay', async () => {
    const api = new FakeStepHook();
    api.sites.push({
      id: 'site_1',
      name: 'Garage',
      environments: [
        { name: 'production', siteKey: 'us1_abc' },
        { name: 'staging', siteKey: 'us1_stg' },
      ],
      bundle: { ...DRAFT, version: 7, draft: false },
      draft: DRAFT,
    });
    const h = await harness(api);
    const from = async (url: string) =>
      ((await (await fetch(url)).json()) as { servedFrom?: Record<string, unknown> }).servedFrom;
    const { url, stop } = await running(h);
    // Nothing is saved yet, but a page of another project can say whose server this is.
    const name = basename(h.cwd);
    expect(await from(url)).toEqual({ project: name });

    const { saveLocalDraft } = await import('../src/local');
    const project = { root: h.cwd, config: {} };
    await saveLocalDraft(h.ctx, project, { id: 'visit', document: { id: 'visit' } });
    expect(await from(url)).toMatchObject({ from: 'drafts', project: name });

    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    const before = Date.now() - 1000;
    const out = h.ctx.out;
    await h.run('pull', '--drafts');
    const draft = await from(url);
    expect(draft).toMatchObject({
      from: 'pulled',
      draft: true,
      site: 'Garage',
      project: name,
      keys: ['us1_abc', 'us1_stg'],
    });
    expect(draft).not.toHaveProperty('release');
    expect(Date.parse(String(draft!.at))).toBeGreaterThan(before);
    await h.run('pull');
    expect(await from(url)).toMatchObject({ from: 'pulled', draft: false, release: 7 });
    h.ctx.out = out;
    await stop();
  });

  it('serves nothing for a linked site until it is pulled', async () => {
    const h = await harness(new FakeStepHook());
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    const { url, lines, stop } = await running(h);
    expect(lines[0]).toContain('Nothing is pulled yet. Run `stephook pull`');
    expect((await fetch(url)).status).toBe(404);
    await stop();
  });

  it('names the other project that has the port, and refuses a bad port', async () => {
    const h = await harness(new FakeStepHook());
    const server = await serve('nothing.json', { project: 'shop' });
    const { port } = new URL(server.url);
    const result = await h.run('dev', '--port', port);
    expect(result.err).toContain('already running for the project "shop"');
    expect(result.code).toBe(1);
    await server.close();
    expect((await h.run('dev', '--port', 'x')).code).toBe(2);
  });
});
