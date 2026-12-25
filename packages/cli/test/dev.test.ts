import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  asLocalBundle,
  dev,
  isLocalHost,
  isLoopbackOrigin,
  startDevServer,
} from '../src/commands/dev';
import { FakeStepHook, harness } from './fake';

const DRAFT = {
  site: 'us1_abc',
  environment: 'production',
  version: 0,
  configHash: 'h',
  draft: true,
  killed: { site: false, journeys: [] },
  journeys: [{ id: 'a', steps: [] }],
  catalogs: [],
  briefs: [],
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
    const server = await startDevServer({ file, port: 0 });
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
    const server = await startDevServer({ file, port: 0 });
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
    const server = await startDevServer({ file, port: 0 });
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
      await expect(startDevServer({ file, port: Number(port) })).rejects.toThrow(/is in use/);
    } finally {
      await server.close();
    }
  });

  it('says to pull first, and refuses a bad port', async () => {
    const h = await harness(new FakeStepHook());
    expect((await h.run('dev')).err).toContain('stephook pull');
    expect((await h.run('dev', '--port', 'x')).code).toBe(2);
  });
});
